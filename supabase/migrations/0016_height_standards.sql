-- 0016: compare a player's height against the federation minimum for their age group.
--
-- The numbers are SEED VALUES from a published page that describes them as previously announced and
-- subject to change per season. They are not truth: they live in a table the academy owner can edit,
-- with a source note and a date. We are not the authority on the number; we do the arithmetic.
--
-- Age group is computed from the birth date at read time, never stored: a child moves group on their
-- birthday, not when someone re-saves the row.

alter table public.players add column if not exists gender text;
alter table public.players drop constraint if exists players_gender_values;
alter table public.players add constraint players_gender_values
  check (gender is null or gender in ('male', 'female'));

create table if not exists public.height_standards (
  id             uuid primary key default gen_random_uuid(),
  academy_id     uuid references public.academies(id) on delete cascade,  -- null = platform default
  age_group      text not null check (age_group in ('u14', 'u16')),
  gender         text not null check (gender in ('male', 'female')),
  min_height_cm  numeric(5,1) not null check (min_height_cm between 50 and 250),
  effective_from date not null default current_date,
  source_note    text not null default '',
  created_at     timestamptz not null default now()
);
create index if not exists ix_height_standards on public.height_standards(age_group, gender, effective_from desc);

alter table public.height_standards enable row level security;

drop policy if exists hs_select on public.height_standards;
create policy hs_select on public.height_standards for select to authenticated
  using (academy_id is null or public.has_role(academy_id, array['owner','coach','accountant']));

drop policy if exists hs_write on public.height_standards;
create policy hs_write on public.height_standards for all to authenticated
  using (academy_id is not null and public.has_role(academy_id, array['owner']))
  with check (academy_id is not null and public.has_role(academy_id, array['owner']));

-- the seed: four rows, marked unverified, dated
insert into public.height_standards (academy_id, age_group, gender, min_height_cm, effective_from, source_note)
select null, v.age_group, v.gender, v.min_height_cm, current_date,
       'استمارة لجنة القياس بالاتحاد المصري لكرة السلة (موقّعة من رئيس اللجنة). القياس حافي القدمين، ويشترط إثبات الهوية، ولا يُعتد إلا بقياس اللجنة. الأرقام قابلة للتغيير كل موسم'
from (values
  ('u14', 'male',   183::numeric),
  ('u14', 'female', 175::numeric),
  ('u16', 'male',   192::numeric),
  ('u16', 'female', 180::numeric)
) as v(age_group, gender, min_height_cm)
where not exists (
  select 1 from public.height_standards h
  where h.academy_id is null and h.age_group = v.age_group and h.gender = v.gender
);

-- The arithmetic, in one place, on the server: age group from the birth date today, the effective
-- standard (the academy's own row wins over the platform default), and the difference. Anything
-- missing means status 'unknown' and no number - never a guess.
create or replace function public.player_height_status()
returns table (
  player_id uuid,
  age_group text,
  min_height_cm numeric,
  delta_cm numeric,
  status text,
  standard_source text,
  standard_effective_from date
)
language sql
stable
security invoker
set search_path = public
as $$
  with me as (select auth.uid() as uid),
  mine as (select m.academy_id from public.members m, me where m.user_id = me.uid limit 1),
  base as (
    select p.id, p.academy_id, p.height_cm, p.gender, p.birth_date,
           case
             when p.birth_date is null then null
             when date_part('year', age(current_date, p.birth_date)) < 14 then 'u14'
             when date_part('year', age(current_date, p.birth_date)) < 16 then 'u16'
             else null
           end as grp
    from public.players p
    where p.academy_id = (select academy_id from mine)
  )
  select b.id,
         b.grp,
         s.min_height_cm,
         case when b.height_cm is not null and s.min_height_cm is not null
              then round(b.height_cm - s.min_height_cm, 1) end,
         case
           when b.grp is null or b.gender is null or b.height_cm is null or s.min_height_cm is null then 'unknown'
           when b.height_cm >= s.min_height_cm then 'meets'
           else 'below'
         end,
         s.source_note,
         s.effective_from
  from base b
  left join lateral (
    select h.* from public.height_standards h
    where h.age_group = b.grp and h.gender = b.gender
      and (h.academy_id = b.academy_id or h.academy_id is null)
    order by (h.academy_id is not null) desc, h.effective_from desc
    limit 1
  ) s on true;
$$;

grant execute on function public.player_height_status() to authenticated;
