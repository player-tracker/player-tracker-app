-- 0015: height and weight, recorded as growth rather than as a number.
--
-- A coach measuring a child twice a season is watching growth. So the record is a series
-- (player_measurements), and players.height_cm / weight_kg hold the current value so every existing
-- read keeps working. Null means "not measured" - never 0, never a placeholder.

alter table public.players add column if not exists height_cm numeric(5,1);
alter table public.players add column if not exists weight_kg numeric(5,1);

-- named so the refusal reaches a client as a code, not as a database constraint name
alter table public.players drop constraint if exists height_out_of_range;
alter table public.players add  constraint height_out_of_range
  check (height_cm is null or (height_cm >= 50 and height_cm <= 250));
alter table public.players drop constraint if exists weight_out_of_range;
alter table public.players add  constraint weight_out_of_range
  check (weight_kg is null or (weight_kg >= 10 and weight_kg <= 250));

create table if not exists public.player_measurements (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  player_id   uuid not null references public.players(id) on delete cascade,
  measured_at date not null default current_date,
  height_cm   numeric(5,1) constraint measurement_height_out_of_range
              check (height_cm is null or (height_cm >= 50 and height_cm <= 250)),
  weight_kg   numeric(5,1) constraint measurement_weight_out_of_range
              check (weight_kg is null or (weight_kg >= 10 and weight_kg <= 250)),
  created_at  timestamptz not null default now(),
  constraint measurement_not_in_future check (measured_at <= current_date + 1)
);
create index if not exists ix_measurements_player on public.player_measurements(player_id, measured_at desc);

alter table public.player_measurements enable row level security;

drop policy if exists pm_select on public.player_measurements;
create policy pm_select on public.player_measurements for select to authenticated
  using (public.has_role(academy_id, array['owner','coach','accountant']) or public.guards_player(player_id));

drop policy if exists pm_write on public.player_measurements;
create policy pm_write on public.player_measurements for insert to authenticated
  with check (public.has_role(academy_id, array['owner','coach']));

drop policy if exists pm_update on public.player_measurements;
create policy pm_update on public.player_measurements for update to authenticated
  using (public.has_role(academy_id, array['owner','coach']));

drop policy if exists pm_delete on public.player_measurements;
create policy pm_delete on public.player_measurements for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

-- One write from the form: the player row carries the current value and the measurement row is
-- written in the same transaction, whatever client did the writing. A value that did not change does
-- not create a new measurement.
create or replace function public.record_player_measurement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.height_cm is null and new.weight_kg is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.height_cm is not distinct from old.height_cm
     and new.weight_kg is not distinct from old.weight_kg then
    return new;
  end if;
  insert into public.player_measurements (academy_id, player_id, measured_at, height_cm, weight_kg)
  values (new.academy_id, new.id, current_date, new.height_cm, new.weight_kg);
  return new;
end $$;

drop trigger if exists trg_record_measurement on public.players;
create trigger trg_record_measurement
  after insert or update of height_cm, weight_kg on public.players
  for each row execute function public.record_player_measurement();

grant select, insert, update, delete on public.player_measurements to authenticated;
