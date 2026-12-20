-- 0014: login and signup throttling that survives a restart.
--
-- Without it, forty wrong passwords in a row are forty answers, and the accounts behind them hold
-- children's names, dates of birth, guardian phones and payment records. The counters live in the
-- database, not in the process, so a deploy or a second instance does not reset the protection.
--
-- Two tiers, both counted on failures rather than requests:
--   * short: 10 failures for one key within 15 minutes -> locked for 15 minutes (a burst)
--   * long:  30 failures for one key within 24 hours  -> locked for 1 hour (a slow grind)
-- A key is an IP ("ip:1.2.3.4") or a normalised account identifier ("id:atef@example.com"), so one
-- address and one account are both defended.

create table if not exists public.auth_throttle (
  key             text primary key,
  failures        integer not null default 0,
  window_start    timestamptz not null default now(),
  long_failures   integer not null default 0,
  long_start      timestamptz not null default now(),
  locked_until    timestamptz,
  updated_at      timestamptz not null default now()
);
alter table public.auth_throttle enable row level security;
revoke all on public.auth_throttle from anon, authenticated;

create or replace function public.auth_check(p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.auth_throttle; v_retry integer;
begin
  select * into v_row from public.auth_throttle where key = p_key;
  if v_row.key is null then return jsonb_build_object('allowed', true, 'retry_after', 0, 'failures', 0); end if;
  if v_row.locked_until is not null and v_row.locked_until > now() then
    v_retry := greatest(1, ceil(extract(epoch from (v_row.locked_until - now())))::int);
    return jsonb_build_object('allowed', false, 'retry_after', v_retry, 'failures', v_row.failures);
  end if;
  return jsonb_build_object('allowed', true, 'retry_after', 0, 'failures', v_row.failures);
end $$;

create or replace function public.auth_record(p_key text, p_ok boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_row public.auth_throttle;
  v_short_window interval := interval '15 minutes';
  v_long_window  interval := interval '24 hours';
  v_short_limit  integer := 10;
  v_long_limit   integer := 30;
  v_short_lock   interval := interval '15 minutes';
  v_long_lock    interval := interval '1 hour';
begin
  if p_ok then
    delete from public.auth_throttle where key = p_key;
    return jsonb_build_object('allowed', true, 'retry_after', 0);
  end if;

  insert into public.auth_throttle (key, failures, window_start, long_failures, long_start, updated_at)
  values (p_key, 1, now(), 1, now(), now())
  on conflict (key) do update
    set failures = case when auth_throttle.window_start < now() - v_short_window then 1 else auth_throttle.failures + 1 end,
        window_start = case when auth_throttle.window_start < now() - v_short_window then now() else auth_throttle.window_start end,
        long_failures = case when auth_throttle.long_start < now() - v_long_window then 1 else auth_throttle.long_failures + 1 end,
        long_start = case when auth_throttle.long_start < now() - v_long_window then now() else auth_throttle.long_start end,
        updated_at = now()
  returning * into v_row;

  if v_row.long_failures >= v_long_limit then
    update public.auth_throttle set locked_until = now() + v_long_lock where key = p_key;
  elsif v_row.failures >= v_short_limit then
    update public.auth_throttle set locked_until = now() + v_short_lock where key = p_key;
  end if;

  select * into v_row from public.auth_throttle where key = p_key;
  if v_row.locked_until is not null and v_row.locked_until > now() then
    return jsonb_build_object('allowed', false,
      'retry_after', greatest(1, ceil(extract(epoch from (v_row.locked_until - now())))::int));
  end if;
  return jsonb_build_object('allowed', true, 'retry_after', 0);
end $$;

grant execute on function public.auth_check(text) to anon, authenticated;
grant execute on function public.auth_record(text, boolean) to anon, authenticated;
