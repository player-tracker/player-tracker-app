\set ON_ERROR_STOP on
BEGIN READ ONLY;
-- Catalogs only: no player, academy or auth rows are selected.
DO $$
declare missing text[];
begin
  select array_agg(req.feature order by req.feature) into missing
  from (values
    ('0011 guardian functions', to_regprocedure('public.link_guardian(uuid,text,text)') is not null and to_regprocedure('public.unlink_guardian(uuid,uuid)') is not null and to_regprocedure('public.academy_guardians()') is not null),
    ('0012 period and game triggers', (select count(*) = 2 from pg_trigger where not tgisinternal and tgenabled = 'O' and tgname in ('trg_period_total','trg_game_period_total'))),
    ('0013 session limit triggers', (select count(*) = 2 from pg_trigger where not tgisinternal and tgenabled = 'O' and tgname in ('trg_parts_total','trg_session_duration'))),
    ('0014 throttle table', to_regclass('public.auth_throttle') is not null),
    ('0015 measurement history and player fields', (select count(*) = 3 from pg_attribute where attrelid = to_regclass('public.players') and attname in ('height_cm','weight_kg','gender') and not attisdropped) and (select relrowsecurity from pg_class where oid = to_regclass('public.player_measurements')) is true and exists(select 1 from pg_trigger where tgrelid = to_regclass('public.players') and tgname = 'trg_record_measurement' and tgenabled = 'O')),
    ('0016 comparison function and standards RLS', to_regprocedure('public.player_height_status()') is not null and (select relrowsecurity from pg_class where oid = to_regclass('public.height_standards')) is true),
    ('0017 tenant-bound history key', exists(select 1 from pg_constraint where conrelid = to_regclass('public.player_measurements') and conname = 'measurement_player_academy_fkey' and convalidated)),
    ('0018 authenticated standards SELECT', coalesce(has_table_privilege('authenticated', to_regclass('public.height_standards'), 'SELECT'),false))
  ) as req(feature, present)
  where req.present is not true;
  if missing is not null then raise exception 'Do not deploy: missing %', array_to_string(missing,'; '); end if;
end $$;
rollback;
\echo Pilot schema gate passed. No tables or data changed.
