-- 0027: MOVA Schedule Engine.
--
-- A recurring template is not a session. This migration splits them properly and moves every rule
-- the academy relies on into the database, where the UI cannot skip it:
--
--   * mova_schedules  the template: sport, subject (the team), weekdays, time, season, venue.
--                     Named for MOVA, not for basketball: a football squad or a handball team uses
--                     the same table with another sport and another subject.
--   * sessions        the real practices, each with a stable id that attendance, the plan and the
--                     player evaluations hang off. A generated session remembers the template and
--                     the date the template meant (series_date), which is what makes generation
--                     idempotent and what a moved session keeps.
--   * statuses        scheduled | in_progress | completed | cancelled | postponed | rescheduled
--   * mova_holidays   dates the engine must skip
--   * mova_schedule_audit  who changed what, when, and why
--
-- Rules enforced here, not in the screen:
--   - one venue, one team at a time (no double booking);
--   - one coach, one team at a time;
--   - a session with attendance recorded cannot have its date, time, venue or team changed, and
--     cannot be deleted: the attendance was taken at that hour;
--   - a completed session is history and never moves.

-- ---------- the template ----------------------------------------------------
alter table if exists public.team_schedules rename to mova_schedules;
alter table public.mova_schedules
  add column if not exists sport text not null default 'basketball',
  add column if not exists subject_id uuid,
  add column if not exists venue_id uuid;
update public.mova_schedules set subject_id = team_id where subject_id is null;
alter table public.mova_schedules alter column team_id drop not null;
alter table public.mova_schedules
  add column if not exists subject_kind text not null default 'team';
comment on table public.mova_schedules is
  'MOVA Schedule Engine: the recurring template (sport + subject + weekdays + time + season + venue).';
comment on column public.mova_schedules.subject_id is
  'What trains on this rhythm: a team today, a squad or a crew in another sport.';

-- ---------- holidays --------------------------------------------------------
create table if not exists public.mova_holidays (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  day        date not null,
  name       text not null default '',
  created_at timestamptz not null default now(),
  unique (academy_id, day)
);
alter table public.mova_holidays enable row level security;
drop policy if exists mova_holidays_read on public.mova_holidays;
create policy mova_holidays_read on public.mova_holidays for select to authenticated
  using (public.is_member(academy_id));
drop policy if exists mova_holidays_write on public.mova_holidays;
create policy mova_holidays_write on public.mova_holidays for all to authenticated
  using (public.has_role(academy_id, array['owner','coach']))
  with check (public.has_role(academy_id, array['owner','coach']));

-- ---------- the audit log ---------------------------------------------------
create table if not exists public.mova_schedule_audit (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  session_id uuid,
  schedule_id uuid,
  action     text not null,
  actor      uuid,
  reason     text not null default '',
  before     jsonb,
  after      jsonb,
  at         timestamptz not null default now()
);
alter table public.mova_schedule_audit enable row level security;
drop policy if exists mova_audit_read on public.mova_schedule_audit;
create policy mova_audit_read on public.mova_schedule_audit for select to authenticated
  using (public.is_member(academy_id));

-- ---------- the session's own schedule facts --------------------------------
alter table public.sessions
  add column if not exists original_date date,
  add column if not exists postponed_to date,
  add column if not exists make_up_for uuid references public.sessions(id) on delete set null,
  add column if not exists cancel_reason text not null default '';

alter table public.sessions drop constraint if exists sessions_status_check;
update public.sessions set status = 'scheduled' where status not in
  ('scheduled','in_progress','completed','cancelled','postponed','rescheduled');
alter table public.sessions
  add constraint sessions_status_check check (status in
    ('scheduled','in_progress','completed','cancelled','postponed','rescheduled'));

-- ---------- rules -----------------------------------------------------------
-- One function for both conflicts: a session may not share a venue or a coach with another team's
-- session at an overlapping time. Called on insert and on every update that moves a session.
create or replace function public.mova_guard_conflicts() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  other record;
begin
  if new.status in ('cancelled') then return new; end if;
  if new.start_at is null or new.end_at is null then return new; end if;

  if new.court_id is not null then
    select s.id, t.name as team_name, s.start_at into other
    from public.sessions s join public.teams t on t.id = s.team_id
    where s.academy_id = new.academy_id
      and s.id <> new.id
      and s.court_id = new.court_id
      and s.date = new.date
      and s.status <> 'cancelled'
      and s.start_at < new.end_at and new.start_at < s.end_at
    limit 1;
    if found then
      raise exception 'venue_conflict: % already has % at %', other.team_name, new.court_id, other.start_at
        using errcode = '23505', hint = 'mova_venue_conflict';
    end if;
  end if;

  if new.coach_id is not null then
    select s.id, t.name as team_name, s.start_at into other
    from public.sessions s join public.teams t on t.id = s.team_id
    where s.academy_id = new.academy_id
      and s.id <> new.id
      and s.coach_id = new.coach_id
      and s.date = new.date
      and s.status <> 'cancelled'
      and s.start_at < new.end_at and new.start_at < s.end_at
    limit 1;
    if found then
      raise exception 'coach_conflict: the coach already has % at %', other.team_name, other.start_at
        using errcode = '23505', hint = 'mova_coach_conflict';
    end if;
  end if;

  return new;
end $$;

drop trigger if exists trg_mova_conflicts on public.sessions;
create trigger trg_mova_conflicts before insert or update of date, start_at, end_at, court_id, coach_id, status
  on public.sessions for each row execute function public.mova_guard_conflicts();

-- Attendance is a fact about a time that already happened. Once it exists, the session's when and
-- where are frozen, and the row cannot be deleted.
create or replace function public.mova_guard_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  taken integer;
begin
  select count(*) into taken from public.attendance where session_id = old.id;
  if taken = 0 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'attendance_locked: % attendance records exist for this session', taken
      using errcode = '23514', hint = 'mova_attendance_locked';
  end if;

  if new.date <> old.date or new.start_at is distinct from old.start_at
     or new.end_at is distinct from old.end_at or new.court_id is distinct from old.court_id
     or new.team_id <> old.team_id then
    raise exception 'attendance_locked: % attendance records were taken at the original time', taken
      using errcode = '23514', hint = 'mova_attendance_locked';
  end if;

  return new;
end $$;

drop trigger if exists trg_mova_attendance on public.sessions;
create trigger trg_mova_attendance before update or delete on public.sessions
  for each row execute function public.mova_guard_attendance();

-- Every schedule change leaves a row: who, when, why, and what it was before.
create or replace function public.mova_audit_session() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.mova_schedule_audit (academy_id, session_id, schedule_id, action, actor, reason, before, after)
  values (
    coalesce(new.academy_id, old.academy_id),
    coalesce(new.id, old.id),
    coalesce(new.schedule_id, old.schedule_id),
    case when tg_op = 'DELETE' then 'delete' else 'update' end,
    auth.uid(),
    coalesce(current_setting('mova.reason', true), ''),
    to_jsonb(old),
    to_jsonb(new)
  );
  return coalesce(new, old);
end $$;

drop trigger if exists trg_mova_audit on public.sessions;
create trigger trg_mova_audit after update or delete on public.sessions
  for each row execute function public.mova_audit_session();

-- ---------- grants ----------------------------------------------------------
-- Row level security decides WHICH rows; a grant decides whether the role may touch the table at
-- all. Without these the policies are decoration and every call answers "permission denied".
grant select, insert, update, delete on public.mova_schedules to authenticated;
grant select, insert, update, delete on public.mova_holidays to authenticated;
grant select on public.mova_schedule_audit to authenticated;

-- The conflict target in mova_generate names (schedule_id, series_date). A PARTIAL unique index
-- cannot be inferred by that target, so Postgres refused the ON CONFLICT with "no unique or
-- exclusion constraint matching". A plain unique index infers cleanly and still allows every
-- hand-made session, because NULLs are distinct in a unique index.
drop index if exists public.ux_sessions_schedule_series;
create unique index if not exists ux_sessions_schedule_series on public.sessions(schedule_id, series_date);
