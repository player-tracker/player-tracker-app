-- 0025: the theme a person reads the app in, remembered with the person.
--
-- Light and dark both exist in the design tokens; the choice had nowhere to live, so every device
-- started light again. It belongs to the member, not the academy: a coach who works at night keeps
-- dark on his own phone while the owner's laptop stays white.
--
-- The write goes through a function rather than a table update because only an owner may update a
-- member row, and a coach must still be able to choose his own theme.

alter table public.members
  add column if not exists theme text not null default 'light' check (theme in ('light', 'dark'));

create or replace function public.set_my_theme(p_theme text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if p_theme is null or p_theme not in ('light', 'dark') then
    raise exception 'invalid_theme' using errcode = '22023';
  end if;
  update public.members set theme = p_theme where user_id = auth.uid();
  return p_theme;
end $$;

grant execute on function public.set_my_theme(text) to authenticated;

comment on column public.members.theme is
  'light | dark. The theme this person reads the app in on every device.';
