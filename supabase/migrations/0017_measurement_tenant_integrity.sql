-- Every history row must belong to the same academy as its player, including direct writes.
alter table public.player_measurements add constraint measurement_player_academy_fkey
  foreign key (player_id, academy_id) references public.players (id, academy_id) on delete cascade;
