-- 0013: a plan cannot be longer than the session it plans.
--
-- session_parts.minutes had no ceiling, so a coach could build a 70-minute plan inside a 60-minute
-- session and nothing objected. The rule, enforced in the database so no client can slip past it:
-- the sum of a session's parts may not exceed the session's duration. Less than the full duration is
-- normal - a plan does not have to fill the session.
--
-- It holds from both sides: adding or lengthening a part, and shrinking the session under parts that
-- already exist. The exception carries the numbers so the API can tell the client how much is left.

create or replace function public.check_parts_total() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session uuid;
  v_minutes integer;
  v_duration numeric;
  v_total numeric;
begin
  v_session := coalesce(new.session_id, old.session_id);

  select extract(epoch from (s.end_at - s.start_at)) / 60.0
    into v_duration
  from public.sessions s
  where s.id = v_session;

  if v_duration is null then
    return coalesce(new, old);          -- no start/end on the session: nothing to compare against
  end if;

  select coalesce(sum(p.minutes), 0) into v_total
  from public.session_parts p
  where p.session_id = v_session;

  if v_total > v_duration then
    raise exception 'parts_exceed_session: session=% requested=%', round(v_duration)::int, v_total::int using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end $$;

drop trigger if exists trg_parts_total on public.session_parts;
create trigger trg_parts_total
  after insert or update or delete on public.session_parts
  for each row execute function public.check_parts_total();

-- the other side of the door: a session may not be shortened below the parts it already has
create or replace function public.check_session_duration() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duration numeric;
  v_total numeric;
begin
  if new.start_at is null or new.end_at is null then
    return new;
  end if;
  v_duration := extract(epoch from (new.end_at - new.start_at)) / 60.0;
  select coalesce(sum(p.minutes), 0) into v_total from public.session_parts p where p.session_id = new.id;
  if v_total > v_duration then
    raise exception 'parts_exceed_session: session=% requested=%', round(v_duration)::int, v_total::int using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_session_duration on public.sessions;
create trigger trg_session_duration
  before update of start_at, end_at on public.sessions
  for each row execute function public.check_session_duration();
