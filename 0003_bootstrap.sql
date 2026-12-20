-- 0003: an academy row must be readable by its creator before the owner membership exists
-- (PostgREST applies the SELECT policy to INSERT ... RETURNING).

alter table public.academies
  add column if not exists created_by uuid default auth.uid();

drop policy if exists academies_select on public.academies;
create policy academies_select on public.academies for select to authenticated
  using (public.is_member(id) or public.is_platform_admin() or created_by = auth.uid());

-- a creator can attach themselves as the first owner (the bootstrap case in members_insert)
create or replace function public.bootstrap_academy(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  insert into public.academies(name, created_by) values (p_name, auth.uid()) returning id into aid;
  insert into public.members(academy_id, user_id, role) values (aid, auth.uid(), 'owner');
  return aid;
end $$;

grant execute on function public.bootstrap_academy(text) to authenticated;
