-- 0004: platform administration (managing academy plans without touching child data)

create or replace function public.admin_list_academies()
returns table (id uuid, name text, plan text, status text, created_at timestamptz, data_region text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return query
    select a.id, a.name, a.plan, a.status, a.created_at, a.data_region
    from public.academies a
    order by a.created_at desc;
end $$;

create or replace function public.admin_set_plan(p_academy uuid, p_plan text, p_status text default 'active')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_plan not in (select code from public.plans) then
    raise exception 'unknown_plan' using errcode = 'P0001';
  end if;
  update public.academies
     set plan = p_plan, status = p_status, updated_at = now()
   where id = p_academy;
  if not found then
    raise exception 'academy_not_found' using errcode = 'P0001';
  end if;
end $$;

grant execute on function public.admin_list_academies() to authenticated;
grant execute on function public.admin_set_plan(uuid, text, text) to authenticated;
