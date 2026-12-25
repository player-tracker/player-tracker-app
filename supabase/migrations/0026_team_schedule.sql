-- 0026: a team's fixed weekly schedule, and the sessions it produces for a whole season.
--
-- The academy runs on a rhythm: 2014 boys train Saturday and Tuesday at 5. A coach should say that
-- once, not add forty sessions by hand. This migration adds the rhythm (team_schedules) and marks
-- the sessions it generates so that regenerating is safe:
--
--   * every generated session carries the schedule it came from and the DATE THE SCHEDULE MEANT
--     (series_date). A unique index on (schedule_id, series_date) is what makes generation
--     idempotent: run it again and it adds only the dates that are missing;
--   * nothing is ever deleted by a schedule change. A moved session keeps its series_date, so the
--     date it moved away from is not recreated; a cancelled one keeps its row and its attendance;
--   * editing the time or the days changes what FUTURE generations produce. Sessions already on the
--     calendar keep the time they were actually played at, because attendance hangs off them.
--
-- Clashes are not forbidden here. Two teams on one court at one time is a real thing that happens
-- (a shared hall, a mistake, a tournament), so the app shows it and the people decide.

create table if not exists public.team_schedules (
  id               uuid primary key default gen_random_uuid(),
  academy_id       uuid not null references public.academies(id) on delete cascade,
  team_id          uuid not null references public.teams(id) on delete cascade,
  weekdays         smallint[] not null check (array_length(weekdays, 1) between 1 and 7),
  start_time       time not null,
  duration_minutes integer not null default 90 check (duration_minutes between 15 and 300),
  season_start     date not null,
  season_end       date not null,
  court_id         uuid references public.courts(id) on delete set null,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (season_end >= season_start),
  -- 0 = Sunday .. 6 = Saturday, the same numbering the browser's getDay() uses
  check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[])
);
create index if not exists ix_team_schedules_team on public.team_schedules(team_id);

alter table public.team_schedules enable row level security;
drop policy if exists team_schedules_select on public.team_schedules;
create policy team_schedules_select on public.team_schedules for select to authenticated
  using (public.is_member(academy_id));
drop policy if exists team_schedules_write on public.team_schedules;
create policy team_schedules_write on public.team_schedules for all to authenticated
  using (public.has_role(academy_id, array['owner','coach']))
  with check (public.has_role(academy_id, array['owner','coach']));

alter table public.sessions
  add column if not exists schedule_id uuid references public.team_schedules(id) on delete set null,
  add column if not exists series_date date,
  add column if not exists status text not null default 'scheduled'
    check (status in ('scheduled','cancelled'));

-- one session per schedule per intended date: this is what stops a second generation duplicating
create unique index if not exists ux_sessions_schedule_series
  on public.sessions(schedule_id, series_date) where schedule_id is not null;

comment on column public.sessions.series_date is
  'The date the recurring schedule meant. A moved session keeps it, so the old date is never regenerated.';
comment on column public.sessions.status is
  'scheduled | cancelled. A cancelled session keeps its row and its attendance.';

create or replace function public.generate_schedule_sessions(p_schedule_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.team_schedules;
  d date;
  made integer := 0;
  skipped integer := 0;
begin
  select * into s from public.team_schedules where id = p_schedule_id;
  if not found then raise exception 'schedule_not_found' using errcode = 'P0002'; end if;
  if not public.has_role(s.academy_id, array['owner','coach']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  d := s.season_start;
  while d <= s.season_end loop
    if extract(dow from d)::smallint = any(s.weekdays) then
      insert into public.sessions (academy_id, team_id, court_id, date, start_at, end_at, title, kind,
                                   schedule_id, series_date)
      values (s.academy_id, s.team_id, s.court_id, d, s.start_time,
              (s.start_time + make_interval(mins => s.duration_minutes))::time,
              '', 'training', s.id, d)
      on conflict (schedule_id, series_date) do nothing;
      if found then made := made + 1; else skipped := skipped + 1; end if;
    end if;
    d := d + 1;
  end loop;

  update public.team_schedules set updated_at = now() where id = s.id;
  return jsonb_build_object('created', made, 'kept', skipped,
                            'season_start', s.season_start, 'season_end', s.season_end);
end $$;

grant execute on function public.generate_schedule_sessions(uuid) to authenticated;

-- Two teams, one court, overlapping time. Shown, never blocked.
create or replace function public.court_clashes(p_from date, p_to date)
returns table (day date, court_id uuid, court_name text, team_a uuid, team_a_name text,
               team_b uuid, team_b_name text, start_a time, start_b time)
language sql stable security definer set search_path = public as $$
  select a.date, a.court_id, c.name, a.team_id, ta.name, b.team_id, tb.name, a.start_at, b.start_at
  from public.sessions a
  join public.sessions b
    on b.academy_id = a.academy_id and b.date = a.date and b.court_id = a.court_id
   and b.team_id <> a.team_id and b.id > a.id
   and b.status = 'scheduled'
   and a.status = 'scheduled'
   and a.court_id is not null
   and a.start_at is not null and a.end_at is not null
   and b.start_at is not null and b.end_at is not null
   and a.start_at < b.end_at and b.start_at < a.end_at
  join public.courts c on c.id = a.court_id
  join public.teams ta on ta.id = a.team_id
  join public.teams tb on tb.id = b.team_id
  where a.academy_id = (select m.academy_id from public.members m where m.user_id = auth.uid() limit 1)
    and a.date between p_from and p_to;
$$;

grant execute on function public.court_clashes(date, date) to authenticated;
