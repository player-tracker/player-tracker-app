-- 0005: an owner may rename their academy but may never change its plan, status or billing fields.
-- Column-level privileges, because row level security alone cannot restrict columns.

revoke update on public.academies from authenticated;
grant update (name, data_region) on public.academies to authenticated;

-- membership role changes are allowed for the owner, but a member can never promote themselves
revoke update on public.members from authenticated;
grant update (role, display_name) on public.members to authenticated;
