-- Final games may omit periods, but recorded periods must match both totals.
-- Validate the transaction's final state; DELETE uses OLD, and a cascading
-- delete of a match has no remaining parent to validate.
create or replace function public.check_period_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  game_ids uuid[];
  game_id_to_check uuid;
  g public.games;
  period_count integer;
  our_total bigint;
  their_total bigint;
begin
  if tg_table_name = 'games' then
    game_ids := array[new.id];
  elsif tg_op = 'DELETE' then
    game_ids := array[old.game_id];
  elsif tg_op = 'INSERT' then
    game_ids := array[new.game_id];
  else
    game_ids := array[old.game_id, new.game_id];
  end if;

  for game_id_to_check in select distinct unnest(game_ids) order by 1 loop
    select * into g from public.games where id = game_id_to_check for no key update;
    if not found or g.status <> 'final' then continue; end if;
    select count(*), coalesce(sum(p.our_score), 0), coalesce(sum(p.their_score), 0)
      into period_count, our_total, their_total from public.game_periods p where p.game_id = g.id;
    if period_count > 0 and (our_total <> g.our_score or their_total <> g.their_score) then
      raise exception 'period_total_mismatch' using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists trg_period_total on public.game_periods;
create constraint trigger trg_period_total
  after insert or update or delete on public.game_periods
  deferrable initially deferred for each row execute function public.check_period_total();

drop trigger if exists trg_game_period_total on public.games;
create constraint trigger trg_game_period_total
  after update of status, our_score, their_score on public.games
  deferrable initially deferred for each row execute function public.check_period_total();
