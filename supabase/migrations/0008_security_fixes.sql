-- 0008: security review fixes.
-- 1. Tenant integrity by composite foreign keys: a child row's academy_id must equal its parent's.
-- 2. Pro-only tables are plan-gated in the database.
-- 3. A client can never choose its own plan.
-- 4. export_academy is owner-only.
-- 5. Player limit counted under a lock, and checked when a player is reactivated.
-- Plus: games.status default, box-score team check, session team rule, audit snapshots, bigint money.

-- ---------- 1. composite keys ----------
alter table public.teams     drop constraint if exists teams_id_academy_key;
alter table public.teams     add  constraint teams_id_academy_key unique (id, academy_id);
alter table public.players   drop constraint if exists players_id_academy_key;
alter table public.players   add  constraint players_id_academy_key unique (id, academy_id);
alter table public.courts    drop constraint if exists courts_id_academy_key;
alter table public.courts    add  constraint courts_id_academy_key unique (id, academy_id);
alter table public.sessions  drop constraint if exists sessions_id_academy_key;
alter table public.sessions  add  constraint sessions_id_academy_key unique (id, academy_id);
alter table public.games     drop constraint if exists games_id_academy_key;
alter table public.games     add  constraint games_id_academy_key unique (id, academy_id);
alter table public.invoices  drop constraint if exists invoices_id_academy_key;
alter table public.invoices  add  constraint invoices_id_academy_key unique (id, academy_id);

do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('players',           'team_id',   'teams'),
      ('team_coaches',      'team_id',   'teams'),
      ('sessions',          'team_id',   'teams'),
      ('sessions',          'court_id',  'courts'),
      ('session_parts',     'session_id','sessions'),
      ('attendance',        'session_id','sessions'),
      ('attendance',        'player_id', 'players'),
      ('evaluations',       'player_id', 'players'),
      ('evaluations',       'team_id',   'teams'),
      ('games',             'team_id',   'teams'),
      ('game_stats',        'game_id',   'games'),
      ('game_stats',        'player_id', 'players'),
      ('invoices',          'player_id', 'players'),
      ('payments',          'invoice_id','invoices'),
      ('player_guardians',  'player_id', 'players'),
      ('guardian_consents', 'player_id', 'players')
    ) as t(child, col, parent)
  loop
    -- drop any single-column foreign key on that column
    execute (
      select string_agg(format('alter table public.%I drop constraint %I;', c.conrelid::regclass::text, c.conname), ' ')
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.contype = 'f'
        and c.conrelid = format('public.%I', pair.child)::regclass
        and a.attname = pair.col
    );
    -- add the composite one, allowing nulls for optional links
    execute format(
      'alter table public.%I add constraint %I foreign key (%I, academy_id) references public.%I(id, academy_id);',
      pair.child, pair.child || '_' || pair.col || '_academy_fk', pair.col, pair.parent
    );
  end loop;
end $$;

-- ---------- 2. Pro-only tables ----------
create or replace function public.require_pro() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text;
begin
  select plan into p from public.academies where id = new.academy_id;
  if p is null then raise exception 'academy_not_found' using errcode = 'P0001'; end if;
  if p <> 'pro' then raise exception 'pro_required' using errcode = 'P0001'; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['courts','game_stats','invoices','payments']
  loop
    execute format('drop trigger if exists trg_require_pro_%1$s on public.%1$s', t);
    execute format('create trigger trg_require_pro_%1$s before insert or update on public.%1$s
                    for each row execute function public.require_pro()', t);
  end loop;
end $$;

-- ---------- 3. the server decides the plan, never the client ----------
create or replace function public.force_plan_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.plan := 'free';
    new.status := 'active';
    new.plan_started_at := current_date;
  end if;
  return new;
end $$;

drop trigger if exists trg_force_plan on public.academies;
create trigger trg_force_plan before insert on public.academies
for each row execute function public.force_plan_defaults();

-- ---------- 4. export is owner-only ----------
create or replace function public.export_academy(aid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  if not public.has_role(aid, array['owner']) then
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

-- ---------- 5. player limit under a lock, and on reactivation ----------
create or replace function public.check_player_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim integer; cnt integer;
begin
  select p.max_active_players into lim from public.academies a join public.plans p on p.code = a.plan where a.id = new.academy_id;
  if lim is null then return new; end if;
  if not new.active then return new; end if;
  if tg_op = 'UPDATE' and old.active then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.academy_id::text));
  select count(*) into cnt from public.players where academy_id = new.academy_id and active;
  if cnt >= lim then
    raise exception 'plan_limit_players' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_player_limit on public.players;
create trigger trg_player_limit before insert or update of active on public.players
for each row execute function public.check_player_limit();

-- ---------- plus: review extras ----------
alter table public.games alter column status set default 'scheduled';

-- a box score line must belong to a player on the game's team
create or replace function public.check_stat_team() returns trigger
language plpgsql security definer set search_path = public as $$
declare tid uuid; ptid uuid;
begin
  select team_id into tid from public.games where id = new.game_id;
  select team_id into ptid from public.players where id = new.player_id;
  if tid is null or ptid is null or tid <> ptid then
    raise exception 'player_not_on_game_team' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_stat_team on public.game_stats;
create trigger trg_stat_team before insert or update on public.game_stats
for each row execute function public.check_stat_team();

-- two sessions of the same team cannot overlap either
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
      and (s.team_id = new.team_id
           or (new.court_id is not null and s.court_id = new.court_id)
           or (new.coach_id is not null and s.coach_id = new.coach_id))
  ) then
    raise exception 'session_conflict' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- audit keeps a snapshot so history can be rebuilt
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare aid uuid; rec jsonb;
begin
  rec := coalesce(to_jsonb(new), to_jsonb(old));
  aid := (rec->>'academy_id')::uuid;
  insert into public.audit_log(academy_id, user_id, action, entity, entity_id, details)
  values (aid, auth.uid(), tg_op, tg_table_name, rec->>'id',
          jsonb_build_object('after', case when tg_op = 'DELETE' then null else to_jsonb(new) end,
                             'before', case when tg_op = 'INSERT' then null else to_jsonb(old) end));
  return coalesce(new, old);
end $$;

-- money in bigint piasters
-- invoice_balances reads invoices.amount_piasters, and Postgres refuses to retype a column a view
-- depends on. A replay into an empty database hit exactly that, so the view is dropped and rebuilt
-- with the same definition in bigint (0002 created it in integer).
drop view if exists public.invoice_balances;
alter table public.invoices alter column amount_piasters type bigint;
alter table public.payments alter column amount_piasters type bigint;
alter table public.plans    alter column price_piasters type bigint;
alter table public.plans    alter column launch_price_piasters type bigint;
create view public.invoice_balances with (security_invoker = true) as
  select i.id, i.academy_id, i.player_id, i.month, i.amount_piasters,
         coalesce(sum(p.amount_piasters), 0)::bigint as paid_piasters,
         (i.amount_piasters - coalesce(sum(p.amount_piasters), 0))::bigint as balance_piasters
  from public.invoices i
  left join public.payments p on p.invoice_id = i.id
  group by i.id;
grant select on public.invoice_balances to authenticated;

-- the accountant needs name and team only, without the player RLS policy granting contact data
drop view if exists public.billing_players;
create or replace function public.billing_players()
returns table (id uuid, academy_id uuid, team_id uuid, name text, active boolean, team_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.academy_id, p.team_id, p.name, p.active, t.name
  from public.players p
  left join public.teams t on t.id = p.team_id
  where p.academy_id in (select m.academy_id from public.members m
                         where m.user_id = auth.uid() and m.role in ('owner','accountant'));
$$;
grant execute on function public.billing_players() to authenticated;
