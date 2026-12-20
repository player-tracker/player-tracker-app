-- Row level security: every table is tenant-isolated and role-scoped.

alter table public.plans              enable row level security;
alter table public.academies          enable row level security;
alter table public.members            enable row level security;
alter table public.platform_admins    enable row level security;
alter table public.teams              enable row level security;
alter table public.team_coaches       enable row level security;
alter table public.players            enable row level security;
alter table public.player_guardians   enable row level security;
alter table public.guardian_consents  enable row level security;
alter table public.courts             enable row level security;
alter table public.sessions           enable row level security;
alter table public.session_parts      enable row level security;
alter table public.attendance         enable row level security;
alter table public.coach_attendance   enable row level security;
alter table public.evaluations        enable row level security;
alter table public.games              enable row level security;
alter table public.game_stats         enable row level security;
alter table public.invoices           enable row level security;
alter table public.payments           enable row level security;
alter table public.audit_log          enable row level security;

drop policy if exists plans_read on public.plans;
create policy plans_read on public.plans for select to anon, authenticated using (true);

drop policy if exists academies_select on public.academies;
create policy academies_select on public.academies for select to authenticated
  using (public.is_member(id) or public.is_platform_admin());

drop policy if exists academies_insert on public.academies;
create policy academies_insert on public.academies for insert to authenticated
  with check (auth.uid() is not null);

drop policy if exists academies_update on public.academies;
create policy academies_update on public.academies for update to authenticated
  using (public.has_role(id, array['owner'])) with check (public.has_role(id, array['owner']));

drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated
  using (user_id = auth.uid() or public.has_role(academy_id, array['owner']));

drop policy if exists members_insert on public.members;
create policy members_insert on public.members for insert to authenticated
  with check (
    (user_id = auth.uid() and role = 'owner'
      and not exists (select 1 from public.members m where m.academy_id = members.academy_id))
    or public.has_role(academy_id, array['owner'])
  );

drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (public.has_role(academy_id, array['owner'])) with check (public.has_role(academy_id, array['owner']));

drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated
  using (public.has_role(academy_id, array['owner']) and role <> 'owner');

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select to authenticated
  using (
    public.has_role(academy_id, array['owner','accountant'])
    or (public.has_role(academy_id, array['coach']) and public.coaches_team(id))
  );

drop policy if exists teams_insert on public.teams;
create policy teams_insert on public.teams for insert to authenticated
  with check (public.has_role(academy_id, array['owner']));
drop policy if exists teams_update on public.teams;
create policy teams_update on public.teams for update to authenticated
  using (public.has_role(academy_id, array['owner'])) with check (public.has_role(academy_id, array['owner']));
drop policy if exists teams_delete on public.teams;
create policy teams_delete on public.teams for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists tc_select on public.team_coaches;
create policy tc_select on public.team_coaches for select to authenticated
  using (public.has_role(academy_id, array['owner']) or user_id = auth.uid());
drop policy if exists tc_insert on public.team_coaches;
create policy tc_insert on public.team_coaches for insert to authenticated
  with check (public.has_role(academy_id, array['owner']));
drop policy if exists tc_delete on public.team_coaches;
create policy tc_delete on public.team_coaches for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists players_select on public.players;
create policy players_select on public.players for select to authenticated
  using (
    public.has_role(academy_id, array['owner'])
    or (public.has_role(academy_id, array['coach']) and team_id is not null and public.coaches_team(team_id))
    or public.guards_player(id)
  );

drop policy if exists players_insert on public.players;
create policy players_insert on public.players for insert to authenticated
  with check (public.has_role(academy_id, array['owner'])
              or (public.has_role(academy_id, array['coach']) and team_id is not null and public.coaches_team(team_id)));
drop policy if exists players_update on public.players;
create policy players_update on public.players for update to authenticated
  using (public.has_role(academy_id, array['owner'])
         or (public.has_role(academy_id, array['coach']) and team_id is not null and public.coaches_team(team_id)))
  with check (public.has_role(academy_id, array['owner'])
         or (public.has_role(academy_id, array['coach']) and team_id is not null and public.coaches_team(team_id)));
drop policy if exists players_delete on public.players;
create policy players_delete on public.players for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists pg_select on public.player_guardians;
create policy pg_select on public.player_guardians for select to authenticated
  using (public.has_role(academy_id, array['owner']) or user_id = auth.uid());
drop policy if exists pg_insert on public.player_guardians;
create policy pg_insert on public.player_guardians for insert to authenticated
  with check (public.has_role(academy_id, array['owner']));
drop policy if exists pg_delete on public.player_guardians;
create policy pg_delete on public.player_guardians for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists consent_select on public.guardian_consents;
create policy consent_select on public.guardian_consents for select to authenticated
  using (public.has_role(academy_id, array['owner']) or public.guards_player(player_id));
drop policy if exists consent_insert on public.guardian_consents;
create policy consent_insert on public.guardian_consents for insert to authenticated
  with check (public.has_role(academy_id, array['owner']));
drop policy if exists consent_update on public.guardian_consents;
create policy consent_update on public.guardian_consents for update to authenticated
  using (public.has_role(academy_id, array['owner'])) with check (public.has_role(academy_id, array['owner']));

drop policy if exists courts_select on public.courts;
create policy courts_select on public.courts for select to authenticated
  using (public.is_member(academy_id));
drop policy if exists courts_insert on public.courts;
create policy courts_insert on public.courts for insert to authenticated
  with check (public.has_role(academy_id, array['owner']));
drop policy if exists courts_update on public.courts;
create policy courts_update on public.courts for update to authenticated
  using (public.has_role(academy_id, array['owner'])) with check (public.has_role(academy_id, array['owner']));
drop policy if exists courts_delete on public.courts;
create policy courts_delete on public.courts for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists sessions_select on public.sessions;
create policy sessions_select on public.sessions for select to authenticated
  using (public.has_role(academy_id, array['owner'])
         or (public.has_role(academy_id, array['coach']) and public.coaches_team(team_id)));
drop policy if exists sessions_insert on public.sessions;
create policy sessions_insert on public.sessions for insert to authenticated
  with check (public.has_role(academy_id, array['owner'])
         or (public.has_role(academy_id, array['coach']) and public.coaches_team(team_id)));
drop policy if exists sessions_update on public.sessions;
create policy sessions_update on public.sessions for update to authenticated
  using (public.has_role(academy_id, array['owner'])
         or (public.has_role(academy_id, array['coach']) and public.coaches_team(team_id)))
  with check (public.has_role(academy_id, array['owner'])
         or (public.has_role(academy_id, array['coach']) and public.coaches_team(team_id)));
drop policy if exists sessions_delete on public.sessions;
create policy sessions_delete on public.sessions for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists parts_select on public.session_parts;
create policy parts_select on public.session_parts for select to authenticated
  using (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.sessions s where s.id = session_id and public.coaches_team(s.team_id)));
drop policy if exists parts_insert on public.session_parts;
create policy parts_insert on public.session_parts for insert to authenticated
  with check (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.sessions s where s.id = session_id and public.coaches_team(s.team_id)));
drop policy if exists parts_update on public.session_parts;
create policy parts_update on public.session_parts for update to authenticated
  using (public.has_role(academy_id, array['owner'])) with check (public.has_role(academy_id, array['owner']));
drop policy if exists parts_delete on public.session_parts;
create policy parts_delete on public.session_parts for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists att_select on public.attendance;
create policy att_select on public.attendance for select to authenticated
  using (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.sessions s where s.id = session_id and public.coaches_team(s.team_id))
         or public.guards_player(player_id));
drop policy if exists att_insert on public.attendance;
create policy att_insert on public.attendance for insert to authenticated
  with check (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.sessions s where s.id = session_id and public.coaches_team(s.team_id)));
drop policy if exists att_update on public.attendance;
create policy att_update on public.attendance for update to authenticated
  using (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.sessions s where s.id = session_id and public.coaches_team(s.team_id)))
  with check (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.sessions s where s.id = session_id and public.coaches_team(s.team_id)));
drop policy if exists att_delete on public.attendance;
create policy att_delete on public.attendance for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists catt_select on public.coach_attendance;
create policy catt_select on public.coach_attendance for select to authenticated
  using (public.has_role(academy_id, array['owner']) or coach_id = auth.uid());
drop policy if exists catt_insert on public.coach_attendance;
create policy catt_insert on public.coach_attendance for insert to authenticated
  with check (public.has_role(academy_id, array['owner']));
drop policy if exists catt_update on public.coach_attendance;
create policy catt_update on public.coach_attendance for update to authenticated
  using (public.has_role(academy_id, array['owner'])) with check (public.has_role(academy_id, array['owner']));

drop policy if exists ev_select on public.evaluations;
create policy ev_select on public.evaluations for select to authenticated
  using (public.has_role(academy_id, array['owner'])
         or (team_id is not null and public.coaches_team(team_id))
         or public.guards_player(player_id));
drop policy if exists ev_insert on public.evaluations;
create policy ev_insert on public.evaluations for insert to authenticated
  with check (public.has_role(academy_id, array['owner'])
         or (team_id is not null and public.coaches_team(team_id)));
drop policy if exists ev_update on public.evaluations;
create policy ev_update on public.evaluations for update to authenticated
  using (public.has_role(academy_id, array['owner'])
         or (team_id is not null and public.coaches_team(team_id)))
  with check (public.has_role(academy_id, array['owner'])
         or (team_id is not null and public.coaches_team(team_id)));
drop policy if exists ev_delete on public.evaluations;
create policy ev_delete on public.evaluations for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists games_select on public.games;
create policy games_select on public.games for select to authenticated
  using (public.has_role(academy_id, array['owner']) or public.coaches_team(team_id));
drop policy if exists games_insert on public.games;
create policy games_insert on public.games for insert to authenticated
  with check (public.has_role(academy_id, array['owner']) or public.coaches_team(team_id));
drop policy if exists games_update on public.games;
create policy games_update on public.games for update to authenticated
  using (public.has_role(academy_id, array['owner']) or public.coaches_team(team_id))
  with check (public.has_role(academy_id, array['owner']) or public.coaches_team(team_id));
drop policy if exists games_delete on public.games;
create policy games_delete on public.games for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists stats_select on public.game_stats;
create policy stats_select on public.game_stats for select to authenticated
  using (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id))
         or public.guards_player(player_id));
drop policy if exists stats_insert on public.game_stats;
create policy stats_insert on public.game_stats for insert to authenticated
  with check (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id)));
drop policy if exists stats_update on public.game_stats;
create policy stats_update on public.game_stats for update to authenticated
  using (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id)))
  with check (public.has_role(academy_id, array['owner'])
         or exists (select 1 from public.games g where g.id = game_id and public.coaches_team(g.team_id)));
drop policy if exists stats_delete on public.game_stats;
create policy stats_delete on public.game_stats for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists inv_select on public.invoices;
create policy inv_select on public.invoices for select to authenticated
  using (public.has_role(academy_id, array['owner','accountant']) or public.guards_player(player_id));
drop policy if exists inv_insert on public.invoices;
create policy inv_insert on public.invoices for insert to authenticated
  with check (public.has_role(academy_id, array['owner','accountant']));
drop policy if exists inv_update on public.invoices;
create policy inv_update on public.invoices for update to authenticated
  using (public.has_role(academy_id, array['owner','accountant']))
  with check (public.has_role(academy_id, array['owner','accountant']));
drop policy if exists inv_delete on public.invoices;
create policy inv_delete on public.invoices for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists pay_select on public.payments;
create policy pay_select on public.payments for select to authenticated
  using (public.has_role(academy_id, array['owner','accountant'])
         or exists (select 1 from public.invoices i where i.id = invoice_id and public.guards_player(i.player_id)));
drop policy if exists pay_insert on public.payments;
create policy pay_insert on public.payments for insert to authenticated
  with check (public.has_role(academy_id, array['owner','accountant']));
drop policy if exists pay_delete on public.payments;
create policy pay_delete on public.payments for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using (public.has_role(academy_id, array['owner']));

drop view if exists public.billing_players;
create view public.billing_players with (security_invoker = true) as
  select p.id, p.academy_id, p.team_id, p.name, p.active, t.name as team_name
  from public.players p left join public.teams t on t.id = p.team_id;

drop view if exists public.invoice_balances;
create view public.invoice_balances with (security_invoker = true) as
  select i.id, i.academy_id, i.player_id, i.month, i.amount_piasters,
         coalesce(sum(p.amount_piasters), 0)::integer as paid_piasters,
         (i.amount_piasters - coalesce(sum(p.amount_piasters), 0))::integer as balance_piasters
  from public.invoices i
  left join public.payments p on p.invoice_id = i.id
  group by i.id;

grant select on public.billing_players to authenticated;
grant select on public.invoice_balances to authenticated;
grant execute on function public.export_academy(uuid) to authenticated;
grant execute on function public.academy_ids() to authenticated;
grant execute on function public.member_role(uuid) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, text[]) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.coaches_team(uuid) to authenticated;
grant execute on function public.guards_player(uuid) to authenticated;
