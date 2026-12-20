-- Player Tracker Basketball: initial schema, tenant isolation, entitlements, audit.
-- Target: PostgreSQL 15 (Supabase). All money is integer piasters. No floating point.

create extension if not exists pgcrypto;

-- ---------- plans ----------
create table if not exists public.plans (
  code                  text primary key,
  price_piasters        integer not null check (price_piasters >= 0),
  launch_price_piasters integer check (launch_price_piasters >= 0),
  max_teams             integer,          -- null = no business limit
  max_active_players    integer,
  max_users             integer,
  features              text[] not null default '{}'
);

insert into public.plans(code, price_piasters, launch_price_piasters, max_teams, max_active_players, max_users, features)
values
 ('free', 0,     null,  1,    25,   1,
  array['teams','players','attendance','evaluations','trainings','matches','reports']),
 ('pro',  39900, 27900, null, null, null,
  array['teams','players','attendance','evaluations','trainings','matches','reports',
        'courts','match_stats','invoices','payments','multi_user','cloud_sync','parent_portal','automated_backup'])
on conflict (code) do nothing;

-- ---------- tenants ----------
create table if not exists public.academies (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  plan              text not null default 'free' references public.plans(code),
  status            text not null default 'active' check (status in ('active','suspended','closed')),
  data_region       text not null default 'eu-west-1',
  plan_started_at   date not null default current_date,
  launch_offer_until date,                -- set only when the launch rule is confirmed
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists public.members (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null check (role in ('owner','coach','accountant','parent')),
  display_name text,
  created_at   timestamptz not null default now(),
  unique (academy_id, user_id)
);
create index if not exists ix_members_user on public.members(user_id);
create index if not exists ix_members_academy on public.members(academy_id);

create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- people ----------
create table if not exists public.teams (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  name       text not null,
  age_group  text not null default '',
  legacy_id  text,
  created_at timestamptz not null default now(),
  unique (academy_id, name)
);
create index if not exists ix_teams_academy on public.teams(academy_id);

create table if not exists public.team_coaches (
  team_id    uuid not null references public.teams(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  academy_id uuid not null references public.academies(id) on delete cascade,
  primary key (team_id, user_id)
);

create table if not exists public.players (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies(id) on delete cascade,
  team_id       uuid references public.teams(id) on delete set null,
  name          text not null,
  birth_date    date,
  position      text not null default 'غير محدد' check (position in ('PG','SG','SF','PF','C','غير محدد')),
  jersey        integer check (jersey between 0 and 99),
  guardian_name  text,
  guardian_phone text,
  active        boolean not null default true,
  legacy_id     text,
  created_at    timestamptz not null default now()
);
create index if not exists ix_players_team on public.players(academy_id, team_id);

create table if not exists public.player_guardians (
  player_id  uuid not null references public.players(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  academy_id uuid not null references public.academies(id) on delete cascade,
  relationship text default '',
  primary key (player_id, user_id)
);

-- consent record for processing a child's data (PDPL: children's data is sensitive)
create table if not exists public.guardian_consents (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies(id) on delete cascade,
  player_id     uuid not null references public.players(id) on delete cascade,
  guardian_name text not null,
  guardian_phone text,
  scope         text not null default 'core' check (scope in ('core','media','health')),
  granted_at    timestamptz not null default now(),
  evidence      text not null default '',   -- how consent was given (signed form, in-app, whatsapp)
  policy_version text not null default 'v1',
  revoked_at    timestamptz
);
create index if not exists ix_consents_player on public.guardian_consents(player_id);

-- ---------- schedule ----------
create table if not exists public.courts (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (academy_id, name)
);

create table if not exists public.sessions (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  team_id    uuid not null references public.teams(id) on delete cascade,
  court_id   uuid references public.courts(id) on delete set null,
  coach_id   uuid references auth.users(id) on delete set null,
  date       date not null,
  start_at   time,
  end_at     time,
  title      text not null default '',
  kind       text not null default 'training' check (kind in ('training','match','other')),
  legacy_id  text,
  created_at timestamptz not null default now(),
  check (end_at is null or start_at is null or end_at > start_at)
);
create index if not exists ix_sessions_academy_date on public.sessions(academy_id, date);

create table if not exists public.session_parts (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  name       text not null,
  minutes    integer not null check (minutes > 0),
  position   integer not null default 0
);
create index if not exists ix_parts_session on public.session_parts(session_id);

create table if not exists public.attendance (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  player_id  uuid not null references public.players(id) on delete cascade,
  status     text not null check (status in ('present','absent','late','excused')),
  note       text not null default '',
  created_at timestamptz not null default now(),
  unique (session_id, player_id)
);
create index if not exists ix_attendance_session on public.attendance(session_id);

create table if not exists public.coach_attendance (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  coach_id   uuid not null references auth.users(id) on delete cascade,
  date       date not null,
  status     text not null check (status in ('present','absent','late','excused')),
  unique (coach_id, date)
);

-- ---------- evaluations ----------
create table if not exists public.evaluations (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  player_id       uuid not null references public.players(id) on delete cascade,
  team_id         uuid references public.teams(id) on delete set null,
  coach_id        uuid references auth.users(id) on delete set null,
  date            date not null,
  shooting        integer check (shooting between 1 and 5),
  dribbling       integer check (dribbling between 1 and 5),
  passing         integer check (passing between 1 and 5),
  defense         integer check (defense between 1 and 5),
  rebounding      integer check (rebounding between 1 and 5),
  fitness         integer check (fitness between 1 and 5),
  decision_making integer check (decision_making between 1 and 5),
  discipline      integer check (discipline between 1 and 5),
  behaviour       integer check (behaviour between 1 and 5),   -- legacy "behaviour" kept separate from discipline
  note            text not null default '',
  created_at      timestamptz not null default now()
);
create index if not exists ix_evals_player on public.evaluations(player_id, date);

-- ---------- games ----------
create table if not exists public.games (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  team_id     uuid not null references public.teams(id) on delete cascade,
  date        date not null,
  opponent    text not null,
  our_score   integer not null default 0 check (our_score >= 0),
  their_score integer not null default 0 check (their_score >= 0),
  status      text not null default 'final' check (status in ('scheduled','final','cancelled')),
  created_at  timestamptz not null default now()
);
create index if not exists ix_games_team on public.games(academy_id, team_id, date);

create table if not exists public.game_stats (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  game_id     uuid not null references public.games(id) on delete cascade,
  player_id   uuid not null references public.players(id) on delete cascade,
  minutes     integer not null default 0 check (minutes >= 0),
  fgm         integer not null default 0,
  fga         integer not null default 0,
  three_pm    integer not null default 0,
  three_pa    integer not null default 0,
  ftm         integer not null default 0,
  fta         integer not null default 0,
  off_reb     integer not null default 0,
  def_reb     integer not null default 0,
  assists     integer not null default 0,
  steals      integer not null default 0,
  blocks      integer not null default 0,
  turnovers   integer not null default 0,
  fouls       integer not null default 0,
  unique (game_id, player_id),
  check (fgm >= 0 and fga >= 0 and three_pm >= 0 and three_pa >= 0 and ftm >= 0 and fta >= 0
         and off_reb >= 0 and def_reb >= 0 and assists >= 0 and steals >= 0 and blocks >= 0
         and turnovers >= 0 and fouls >= 0),
  check (fgm <= fga and three_pm <= three_pa and three_pm <= fgm and three_pa <= fga
         and (fgm - three_pm) <= (fga - three_pa) and ftm <= fta)
);
create index if not exists ix_stats_game on public.game_stats(game_id);

-- ---------- money (piasters only) ----------
create table if not exists public.invoices (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  player_id       uuid not null references public.players(id) on delete cascade,
  month           text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  amount_piasters integer not null check (amount_piasters >= 0),
  created_at      timestamptz not null default now(),
  unique (player_id, month)
);

create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  invoice_id      uuid not null references public.invoices(id) on delete cascade,
  date            date not null,
  amount_piasters integer not null check (amount_piasters > 0),
  method          text not null check (method in ('cash','transfer','card')),
  reference       text not null default '',
  created_at      timestamptz not null default now()
);
create index if not exists ix_payments_invoice on public.payments(invoice_id);

create table if not exists public.audit_log (
  id         bigserial primary key,
  academy_id uuid,
  user_id    uuid,
  action     text not null,
  entity     text not null,
  entity_id  text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ix_audit_academy on public.audit_log(academy_id, created_at desc);

-- ---------- helper functions ----------
create or replace function public.academy_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select m.academy_id from public.members m where m.user_id = auth.uid();
$$;

create or replace function public.member_role(aid uuid) returns text
language sql stable security definer set search_path = public as $$
  select m.role from public.members m where m.academy_id = aid and m.user_id = auth.uid() limit 1;
$$;

create or replace function public.is_member(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.academy_id = aid and m.user_id = auth.uid());
$$;

create or replace function public.has_role(aid uuid, roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m
                 where m.academy_id = aid and m.user_id = auth.uid() and m.role = any(roles));
$$;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins p where p.user_id = auth.uid());
$$;

create or replace function public.coaches_team(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_coaches tc where tc.team_id = tid and tc.user_id = auth.uid());
$$;

create or replace function public.guards_player(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.player_guardians g where g.player_id = pid and g.user_id = auth.uid());
$$;

-- ---------- entitlement enforcement (server side, cannot be bypassed from the browser) ----------
create or replace function public.check_team_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim integer; cnt integer;
begin
  select p.max_teams into lim from public.academies a join public.plans p on p.code = a.plan where a.id = new.academy_id;
  if lim is null then return new; end if;
  select count(*) into cnt from public.teams where academy_id = new.academy_id;
  if cnt >= lim then
    raise exception 'plan_limit_teams' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.check_player_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim integer; cnt integer;
begin
  select p.max_active_players into lim from public.academies a join public.plans p on p.code = a.plan where a.id = new.academy_id;
  if lim is null then return new; end if;
  select count(*) into cnt from public.players where academy_id = new.academy_id and active;
  if new.active and cnt >= lim then
    raise exception 'plan_limit_players' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.check_user_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim integer; cnt integer;
begin
  select p.max_users into lim from public.academies a join public.plans p on p.code = a.plan where a.id = new.academy_id;
  if lim is null then return new; end if;
  select count(*) into cnt from public.members where academy_id = new.academy_id;
  if cnt >= lim then
    raise exception 'plan_limit_users' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_team_limit on public.teams;
create trigger trg_team_limit before insert on public.teams
for each row execute function public.check_team_limit();

drop trigger if exists trg_player_limit on public.players;
create trigger trg_player_limit before insert on public.players
for each row execute function public.check_player_limit();

drop trigger if exists trg_user_limit on public.members;
create trigger trg_user_limit before insert on public.members
for each row execute function public.check_user_limit();

-- ---------- money rules ----------
create or replace function public.check_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare total integer; paid integer; inv_academy uuid;
begin
  select amount_piasters, academy_id into total, inv_academy from public.invoices where id = new.invoice_id;
  if total is null then raise exception 'invoice_not_found' using errcode = 'P0001'; end if;
  if inv_academy <> new.academy_id then raise exception 'invoice_academy_mismatch' using errcode = 'P0001'; end if;
  select coalesce(sum(amount_piasters), 0) into paid from public.payments where invoice_id = new.invoice_id;
  if paid + new.amount_piasters > total then
    raise exception 'payment_exceeds_invoice' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_payment_check on public.payments;
create trigger trg_payment_check before insert on public.payments
for each row execute function public.check_payment();

-- ---------- schedule conflict ----------
create or replace function public.check_session_conflict() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.start_at is null or new.end_at is null then return new; end if;
  if exists (
    select 1 from public.sessions s
    where s.academy_id = new.academy_id
      and s.id <> new.id
      and s.date = new.date
      and s.start_at is not null and s.end_at is not null
      and s.start_at < new.end_at and s.end_at > new.start_at
      and ((new.court_id is not null and s.court_id = new.court_id)
           or (new.coach_id is not null and s.coach_id = new.coach_id))
  ) then
    raise exception 'session_conflict' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_session_conflict on public.sessions;
create trigger trg_session_conflict before insert or update on public.sessions
for each row execute function public.check_session_conflict();

-- ---------- audit ----------
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare aid uuid; rec jsonb;
begin
  rec := coalesce(to_jsonb(new), to_jsonb(old));
  aid := (rec->>'academy_id')::uuid;
  insert into public.audit_log(academy_id, user_id, action, entity, entity_id, details)
  values (aid, auth.uid(), tg_op, tg_table_name, rec->>'id',
          case when tg_op = 'DELETE' then '{}'::jsonb else jsonb_build_object('changed_at', now()) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['teams','players','sessions','attendance','evaluations','games','game_stats','invoices','payments','members','guardian_consents','courts']
  loop
    execute format('drop trigger if exists trg_audit_%1$s on public.%1$s', t);
    execute format('create trigger trg_audit_%1$s after insert or update or delete on public.%1$s
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- ---------- export (data portability: an academy can take everything away at any time) ----------
create or replace function public.export_academy(aid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  if not (public.has_role(aid, array['owner']) or public.is_platform_admin()) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select jsonb_build_object(
    'format', 'player-tracker-export-v1',
    'exported_at', now(),
    'academy', (select to_jsonb(a) from public.academies a where a.id = aid),
    'members', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public.members m where m.academy_id = aid),
    'teams', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.teams t where t.academy_id = aid),
    'team_coaches', (select coalesce(jsonb_agg(to_jsonb(tc)), '[]'::jsonb) from public.team_coaches tc where tc.academy_id = aid),
    'players', (select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) from public.players p where p.academy_id = aid),
    'guardian_consents', (select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) from public.guardian_consents g where g.academy_id = aid),
    'courts', (select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.courts c where c.academy_id = aid),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.sessions s where s.academy_id = aid),
    'session_parts', (select coalesce(jsonb_agg(to_jsonb(sp)), '[]'::jsonb) from public.session_parts sp where sp.academy_id = aid),
    'attendance', (select coalesce(jsonb_agg(to_jsonb(a2)), '[]'::jsonb) from public.attendance a2 where a2.academy_id = aid),
    'evaluations', (select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) from public.evaluations e where e.academy_id = aid),
    'games', (select coalesce(jsonb_agg(to_jsonb(g2)), '[]'::jsonb) from public.games g2 where g2.academy_id = aid),
    'game_stats', (select coalesce(jsonb_agg(to_jsonb(gs)), '[]'::jsonb) from public.game_stats gs where gs.academy_id = aid),
    'invoices', (select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) from public.invoices i where i.academy_id = aid),
    'payments', (select coalesce(jsonb_agg(to_jsonb(p2)), '[]'::jsonb) from public.payments p2 where p2.academy_id = aid)
  ) into out;
  return out;
end $$;

-- ---------- views ----------
create or replace view public.invoice_balances as
  select i.id, i.academy_id, i.player_id, i.month, i.amount_piasters,
         coalesce(sum(p.amount_piasters), 0)::integer as paid_piasters,
         (i.amount_piasters - coalesce(sum(p.amount_piasters), 0))::integer as balance_piasters
  from public.invoices i
  left join public.payments p on p.invoice_id = i.id
  group by i.id;

-- ---------- grants (RLS still applies to every table below) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.plans to anon, authenticated;
grant usage, select on all sequences in schema public to authenticated;
