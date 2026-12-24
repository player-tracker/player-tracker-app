-- 0021: the academy's branches.
--
-- An academy that runs out of two courts in two districts is one tenant with two places. A branch
-- is that place: a name, an address, a phone. Teams belong to a branch (nullable: a team that has
-- not been placed yet is not a mistake), so the owner can see how much of the academy sits where.
--
-- Tenant isolation is the same rule as everywhere else: has_role() on the row's own academy_id.

create table if not exists public.branches (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  name       text not null,
  address    text not null default '',
  phone      text not null default '',
  note       text not null default '',
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (academy_id, name)
);
create index if not exists ix_branches_academy on public.branches (academy_id, name);

alter table public.teams add column if not exists branch_id uuid references public.branches(id) on delete set null;

-- A team may only sit in a branch of its own academy: the tenant boundary is not something a
-- foreign key can skip.
create or replace function public.check_team_branch() returns trigger language plpgsql as $$
begin
  if new.branch_id is not null then
    if not exists (select 1 from public.branches b
                    where b.id = new.branch_id and b.academy_id = new.academy_id) then
      raise exception 'team branch belongs to another academy' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_team_branch on public.teams;
create trigger trg_team_branch before insert or update on public.teams
  for each row execute function public.check_team_branch();

alter table public.branches enable row level security;

-- Everyone in the academy reads the branches: a coach has to know where the session is.
drop policy if exists br_select on public.branches;
create policy br_select on public.branches for select to authenticated
  using (public.has_role(academy_id, array['owner','accountant','coach']));

-- Only the owner and the accountant open, rename or close a branch.
drop policy if exists br_insert on public.branches;
create policy br_insert on public.branches for insert to authenticated
  with check (public.has_role(academy_id, array['owner','accountant']));

drop policy if exists br_update on public.branches;
create policy br_update on public.branches for update to authenticated
  using (public.has_role(academy_id, array['owner','accountant']))
  with check (public.has_role(academy_id, array['owner','accountant']));

drop policy if exists br_delete on public.branches;
create policy br_delete on public.branches for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

grant select, insert, update, delete on public.branches to authenticated;

comment on table public.branches is
  'A place the academy runs from. Teams point at one; a coach reads them, the owner writes them.';
