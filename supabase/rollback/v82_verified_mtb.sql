begin;
-- Disable competition entry points while retaining race tickets, scores and ghosts.
revoke all on function public.arcade_v82_mtb(text,text,text,uuid) from public,anon,authenticated;
revoke all on function public.arcade_v82_mtb_verify(text,uuid,uuid,uuid,integer,jsonb) from public,anon,authenticated,service_role;
commit;
