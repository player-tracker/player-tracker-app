-- Every assertion rolls back, so the same tests can run against the restore.
begin;
set constraints all immediate;
DO $$ begin
  begin
    delete from public.game_periods where game_id='50000000-0000-0000-0000-000000000001' and period=1;
    raise exception 'partial DELETE accepted';
  exception when raise_exception then if sqlerrm <> 'period_total_mismatch' then raise; end if; end;
  begin
    update public.games set our_score=43 where id='50000000-0000-0000-0000-000000000001';
    raise exception 'bad final score accepted';
  exception when raise_exception then if sqlerrm <> 'period_total_mismatch' then raise; end if; end;
  begin
    delete from public.games where id='50000000-0000-0000-0000-000000000001';
    if exists(select 1 from public.game_periods where game_id='50000000-0000-0000-0000-000000000001') then raise exception 'cascade failed'; end if;
    raise exception using errcode='Z0001', message='rollback fixture cascade';
  exception when sqlstate 'Z0001' then null; end;
  delete from public.game_periods where game_id='50000000-0000-0000-0000-000000000001';
  if found is false then raise exception 'optional periods not removed'; end if;
  begin
    update public.session_parts set minutes=61 where session_id='60000000-0000-0000-0000-000000000001';
    raise exception 'overlong part accepted';
  exception when raise_exception then if sqlerrm not like 'parts_exceed_session:%' then raise; end if; end;
  begin
    update public.sessions set end_at='16:30' where id='60000000-0000-0000-0000-000000000001';
    raise exception 'over-short session accepted';
  exception when raise_exception then if sqlerrm not like 'parts_exceed_session:%' then raise; end if; end;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001';
DO $$ begin
  if (select count(*) from public.player_measurements) <> 1
    or not exists(select 1 from public.player_measurements where height_cm=172 and weight_kg=62) then raise exception 'owner A history scope'; end if;
  if (select count(*) from public.player_height_status()) <> 1
    or not exists(select 1 from public.player_height_status() where age_group='u14' and min_height_cm=183 and delta_cm=-11 and status='below') then raise exception 'owner A u14 comparison'; end if;
  perform public.link_guardian('40000000-0000-0000-0000-000000000001','guardian-a@fixture.test','Fixture guardian');
  if not exists(select 1 from public.academy_guardians() where email='guardian-a@fixture.test') then raise exception 'owner link not listed'; end if;
end $$;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002';
DO $$ begin
  if (select count(*) from public.player_measurements) <> 1
    or not exists(select 1 from public.player_measurements where height_cm=185 and weight_kg=57) then raise exception 'owner B history scope'; end if;
  if (select count(*) from public.player_height_status()) <> 1
    or not exists(select 1 from public.player_height_status() where age_group='u16' and min_height_cm=180 and delta_cm=5 and status='meets') then raise exception 'owner B u16 comparison'; end if;
  if exists(select 1 from public.academy_guardians()) then raise exception 'unexpected other academy guardian'; end if;
end $$;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000003';
DO $$ begin
  if (select count(*) from public.player_measurements) <> 1
    or not exists(select 1 from public.player_measurements where height_cm=172 and weight_kg=62) then raise exception 'guardian history scope'; end if;
end $$;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001';
DO $$ begin
  if not public.unlink_guardian('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003') then raise exception 'owner unlink failed'; end if;
end $$;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000003';
DO $$ begin
  if exists(select 1 from public.player_measurements) then raise exception 'unlinked guardian still sees history'; end if;
end $$;
rollback;
