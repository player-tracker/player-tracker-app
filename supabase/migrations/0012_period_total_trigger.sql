-- 0012: the period-total rule holds in the database, not only where the API writes.
--
-- 0009 defined check_period_total() but never attached it to game_periods, so the rule that a
-- game's quarters must add up to its final score was only enforced by the API. A score is what a
-- report and a parent read, so it gets two layers: the API refuses the write, and this trigger
-- refuses it again if anything reaches the table another way.

drop trigger if exists trg_period_total on public.game_periods;
create trigger trg_period_total
  before insert or update or delete on public.game_periods
  for each row execute function public.check_period_total();
