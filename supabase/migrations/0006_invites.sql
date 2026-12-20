-- 0006: invitations. A one-time link, never a password set by someone else.
-- The token is stored only as a sha256 hash; the plain token is returned once, at creation.

create table if not exists public.invites (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  email       text not null,
  role        text not null check (role in ('coach','accountant','parent')),
  team_ids    uuid[] not null default '{}',
  token_hash  text not null unique,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists ix_invites_academy on public.invites(academy_id);
create index if not exists ix_invites_email on public.invites(lower(email));

alter table public.invites enable row level security;

drop policy if exists invites_select on public.invites;
create policy invites_select on public.invites for select to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists invites_delete on public.invites;
create policy invites_delete on public.invites for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

-- create an invite; returns the plain token exactly once
create or replace function public.create_invite(p_email text, p_role text, p_team_ids uuid[] default '{}')
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare aid uuid; tok text; inv_id uuid; h text;
begin
  select m.academy_id into aid from public.members m
   where m.user_id = auth.uid() and m.role = 'owner' limit 1;
  if aid is null then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if p_role not in ('coach','accountant','parent') then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.invites i where i.academy_id = aid and lower(i.email) = lower(p_email) and i.accepted_at is null and i.expires_at > now()) then
    raise exception 'invite_already_pending' using errcode = 'P0001';
  end if;
  tok := encode(gen_random_bytes(32), 'hex');
  h := encode(digest(tok, 'sha256'), 'hex');
  insert into public.invites(academy_id, email, role, team_ids, token_hash)
  values (aid, lower(p_email), p_role, coalesce(p_team_ids, '{}'), h)
  returning id into inv_id;
  return jsonb_build_object('invite_id', inv_id, 'token', tok, 'expires_in_days', 7);
end $$;

-- accept an invite as the signed-in user; their email must match the invite
create or replace function public.accept_invite(p_token text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare inv public.invites; uid uuid; uemail text; tid uuid;
begin
  uid := auth.uid();
  if uid is null then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  select email into uemail from auth.users where id = uid;
  select * into inv from public.invites
   where token_hash = encode(digest(p_token, 'sha256'), 'hex') limit 1;
  if inv.id is null then raise exception 'invite_not_found' using errcode = 'P0001'; end if;
  if inv.accepted_at is not null then raise exception 'invite_already_used' using errcode = 'P0001'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired' using errcode = 'P0001'; end if;
  if lower(uemail) <> lower(inv.email) then raise exception 'invite_email_mismatch' using errcode = 'P0001'; end if;

  insert into public.members(academy_id, user_id, role, display_name)
  values (inv.academy_id, uid, inv.role, split_part(inv.email, '@', 1))
  on conflict (academy_id, user_id) do update set role = excluded.role;

  foreach tid in array inv.team_ids loop
    insert into public.team_coaches(team_id, user_id, academy_id)
    values (tid, uid, inv.academy_id) on conflict do nothing;
  end loop;

  update public.invites set accepted_at = now() where id = inv.id;
  return jsonb_build_object('academy_id', inv.academy_id, 'role', inv.role);
end $$;

grant execute on function public.create_invite(text, text, uuid[]) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
