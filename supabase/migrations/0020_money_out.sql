-- 0020: what the academy spends, and what it pays the staff.
--
-- Invoices and payments record money coming in. Nothing recorded money going out, so a coach could
-- not answer "did this month make anything?" inside the app. Two tables answer it: an expense
-- (rent, court, kit, transport, fees, equipment, other) and a salary payment to a member of staff
-- for a month. Both are integer piasters like every other money column, and both are tenant-scoped
-- by the same has_role() the invoices use.
--
-- Nothing here is a rule about how much may be spent: an academy records any amount it likes. The
-- only rules are the ones money always has here: a positive amount, a month shaped YYYY-MM, and a
-- row that cannot belong to another academy's staff.

create table if not exists public.expenses (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  date            date not null,
  category        text not null check (category in ('rent','court','kit','transport','fees','equipment','other')),
  amount_piasters integer not null check (amount_piasters > 0),
  payee           text not null default '',
  note            text not null default '',
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index if not exists ix_expenses_academy_date on public.expenses (academy_id, date desc);

create table if not exists public.salary_payments (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  member_id       uuid references public.members(id) on delete set null,
  staff_name      text not null default '',
  month           text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  amount_piasters integer not null check (amount_piasters > 0),
  paid_on         date not null,
  note            text not null default '',
  created_at      timestamptz not null default now()
);
create index if not exists ix_salary_academy_month on public.salary_payments (academy_id, month);

-- A salary row may only name a member of the same academy: the tenant boundary is not a suggestion
-- a foreign key can skip.
create or replace function public.check_salary_member() returns trigger language plpgsql as $$
begin
  if new.member_id is not null then
    if not exists (select 1 from public.members m
                    where m.id = new.member_id and m.academy_id = new.academy_id) then
      raise exception 'salary member belongs to another academy' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_salary_member on public.salary_payments;
create trigger trg_salary_member before insert or update on public.salary_payments
  for each row execute function public.check_salary_member();

-- ---------- row level security ----------
alter table public.expenses        enable row level security;
alter table public.salary_payments enable row level security;

-- The owner and the accountant keep the books. A coach does not read the academy's spending, and
-- nobody outside the academy reads anything.
drop policy if exists exp_select on public.expenses;
create policy exp_select on public.expenses for select to authenticated
  using (public.has_role(academy_id, array['owner','accountant']));

drop policy if exists exp_insert on public.expenses;
create policy exp_insert on public.expenses for insert to authenticated
  with check (public.has_role(academy_id, array['owner','accountant']));

drop policy if exists exp_update on public.expenses;
create policy exp_update on public.expenses for update to authenticated
  using (public.has_role(academy_id, array['owner','accountant']))
  with check (public.has_role(academy_id, array['owner','accountant']));

drop policy if exists exp_delete on public.expenses;
create policy exp_delete on public.expenses for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

drop policy if exists sal_select on public.salary_payments;
create policy sal_select on public.salary_payments for select to authenticated
  using (public.has_role(academy_id, array['owner','accountant'])
         or exists (select 1 from public.members m
                     where m.id = member_id and m.user_id = auth.uid()));

drop policy if exists sal_insert on public.salary_payments;
create policy sal_insert on public.salary_payments for insert to authenticated
  with check (public.has_role(academy_id, array['owner','accountant']));

drop policy if exists sal_update on public.salary_payments;
create policy sal_update on public.salary_payments for update to authenticated
  using (public.has_role(academy_id, array['owner','accountant']))
  with check (public.has_role(academy_id, array['owner','accountant']));

drop policy if exists sal_delete on public.salary_payments;
create policy sal_delete on public.salary_payments for delete to authenticated
  using (public.has_role(academy_id, array['owner']));

-- Table privileges, then the policies above decide which rows. A staff member reads their own
-- salary rows through sal_select and can write none of them, because no policy allows it.
grant select, insert, update, delete on public.expenses to authenticated;
grant select, insert, update, delete on public.salary_payments to authenticated;

comment on table public.expenses is
  'Money the academy spent: one row per receipt, integer piasters, tenant scoped by has_role().';
comment on table public.salary_payments is
  'Money paid to staff for a month. A coach may read their own rows and write none.';
