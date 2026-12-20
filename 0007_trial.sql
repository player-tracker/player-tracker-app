-- 0007: a free academy may start one Pro trial. Owner-only, once, no card, no browser self-upgrade of a paid plan.
-- This exists so the product (and the tests) never need a published admin credential.

alter table public.academies
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz;

create or replace function public.start_trial()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare aid uuid; a public.academies;
begin
  select m.academy_id into aid from public.members m
   where m.user_id = auth.uid() and m.role = 'owner' limit 1;
  if aid is null then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  select * into a from public.academies where id = aid;
  if a.trial_started_at is not null then
    raise exception 'trial_already_used' using errcode = 'P0001';
  end if;
  if a.plan <> 'free' then
    raise exception 'not_on_free_plan' using errcode = 'P0001';
  end if;
  update public.academies
     set plan = 'pro',
         trial_started_at = now(),
         trial_ends_at = now() + interval '14 days',
         updated_at = now()
   where id = aid;
  return jsonb_build_object('plan', 'pro', 'trial_ends_at', (select trial_ends_at from public.academies where id = aid));
end $$;

grant execute on function public.start_trial() to authenticated;
