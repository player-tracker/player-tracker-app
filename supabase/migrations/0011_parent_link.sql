-- 0011: the parent link an owner can actually create.
--
-- player_guardians keys on auth.users.id, which an owner can never see, so there was no way to
-- attach a parent to a child through the API: the table existed, the policies existed, and the
-- portal was unreachable in practice. The owner knows the parent's email, so the link is made by
-- email through a definer function with three refusals built in:
--   * the player must be in the caller's academy,
--   * the caller must be that academy's owner,
--   * the email must already have an account (the parent signs up first, then is linked).
-- Re-linking the same pair updates the relationship instead of failing.

create or replace function public.link_guardian(p_player_id uuid, p_email text, p_relationship text default '')
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_academy uuid;
  v_user    uuid;
  v_email   text;
  v_row     public.player_guardians;
begin
  select p.academy_id into v_academy from public.players p where p.id = p_player_id;
  if v_academy is null then
    raise exception 'player_not_found';
  end if;
  if not public.has_role(v_academy, array['owner']) then
    raise exception 'not_authorized';
  end if;

  select u.id, u.email into v_user, v_email
  from auth.users u
  where lower(u.email) = lower(btrim(coalesce(p_email, '')))
  limit 1;
  if v_user is null then
    raise exception 'guardian_not_found';
  end if;

  insert into public.player_guardians (player_id, user_id, academy_id, relationship)
  values (p_player_id, v_user, v_academy, coalesce(p_relationship, ''))
  on conflict (player_id, user_id) do update set relationship = excluded.relationship
  returning * into v_row;

  return jsonb_build_object(
    'player_id', v_row.player_id,
    'user_id', v_row.user_id,
    'academy_id', v_row.academy_id,
    'relationship', v_row.relationship,
    'email', v_email
  );
end $$;

revoke all on function public.link_guardian(uuid, text, text) from public;
grant execute on function public.link_guardian(uuid, text, text) to authenticated;

create or replace function public.unlink_guardian(p_player_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_academy uuid;
begin
  select p.academy_id into v_academy from public.players p where p.id = p_player_id;
  if v_academy is null then
    raise exception 'player_not_found';
  end if;
  if not public.has_role(v_academy, array['owner']) then
    raise exception 'not_authorized';
  end if;
  delete from public.player_guardians g where g.player_id = p_player_id and g.user_id = p_user_id;
  return found;
end $$;

revoke all on function public.unlink_guardian(uuid, uuid) from public;
grant execute on function public.unlink_guardian(uuid, uuid) to authenticated;

-- The owner's list of links, with the email that identifies each parent. auth.users is not
-- readable through the API, so this is the only way the screen can show who is linked.
create or replace function public.academy_guardians()
returns table (player_id uuid, player_name text, user_id uuid, email text, relationship text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select g.player_id, p.name, g.user_id, u.email, g.relationship
  from public.player_guardians g
  join public.players p on p.id = g.player_id
  join auth.users u on u.id = g.user_id
  where public.has_role(g.academy_id, array['owner'])
  order by p.name, u.email;
$$;

revoke all on function public.academy_guardians() from public;
grant execute on function public.academy_guardians() to authenticated;
