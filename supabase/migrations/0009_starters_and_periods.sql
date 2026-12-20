-- 0009: starting five and quarter/overtime scoring, both asked for in the product spec.

alter table public.game_stats add column if not exists is_starter boolean not null default false;

create table if not exists public.game_periods (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  game_id     uuid not null,
  period      integer not null check (period between 1 and 8),   -- 1-4 quarters, 5+ overtime
  label       text not null default '',                          -- Q1..Q4, OT1..
  our_score   integer not null default 0 check (our_score >= 0),
  their_score integer not null default 0 check (their_score >= 0),
  created_at  timestamptz not null default now(),
  unique (game_id, period),
  unique (id, academy_id),
  foreign key (game_id, academy_id) references public.games(id, academy_id) on delete cascade
);
create index if not exists ix_periods_game on public.game_periods(game_id);

alter table public.game_periods enable row level security;

drop policy if exists periods_select on public.game_periods;
create policy periods_select on public.game_periods for select to authenticated
  using (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id))
         or exists (select 1 from public.games g
                    join public.players p on p.team_id = g.team_id
                    where g.id = game_id and public.guards_player(p.id)));

drop policy if exists periods_insert on public.game_periods;
create policy periods_insert on public.game_periods for insert to authenticated
  with check (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id)));

drop policy if exists periods_update on public.game_periods;
create policy periods_update on public.game_periods for update to authenticated
  using (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id)))
  with check (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id)));

drop policy if exists periods_delete on public.game_periods;
create policy periods_delete on public.game_periods for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

grant select, insert, update, delete on public.game_periods to authenticated;

-- period scores must add up to the game total when the game is final
create or replace function public.check_period_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare g public.games; osum integer; tsum integer;
begin
  select * into g from public.games where id = new.game_id;
  if g.id is null or g.status <> 'final' then return new; end if;
  select coalesce(sum(our_score), 0), coalesce(sum(their_score), 0) into osum, tsum
    from public.game_periods where game_id = new.game_id;
  if osum <> g.our_score or tsum <> g.their_score then
    raise exception 'period_total_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;
