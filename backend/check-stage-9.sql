-- Read-only production or staging check. Run in the Supabase SQL Editor.
select
  n.nspname as schema,
  c.relname as table_name,
  c.relrowsecurity as row_level_security,
  has_table_privilege('anon',c.oid,'select,insert,update,delete,truncate,references,trigger') as anon_access,
  has_table_privilege('authenticated',c.oid,'select,insert,update,delete,truncate,references,trigger') as authenticated_access
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where c.relkind='r' and (
  (n.nspname='public' and c.relname like 'arcade_%') or n.nspname='arcade_private'
)
order by 1,2;

select
  n.nspname as schema,
  p.proname as function_name,
  p.prosecdef as security_definer,
  has_function_privilege('anon',p.oid,'execute') as anonymous_execute,
  has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','arcade_private') and (p.proname like 'arcade_v7_%' or p.proname like 'v7_%')
order by 1,2;
