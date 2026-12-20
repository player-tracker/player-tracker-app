-- The SECURITY INVOKER comparison reads this table with the caller's role.
-- Give authenticated users SELECT only; hs_select continues to limit visible rows.
grant select on public.height_standards to authenticated;
