-- Read-only diagnostics for the Supabase SQL Editor. No player rows are read.
begin read only;

with expected(signature) as (values
  ('arcade_profile()'),
  ('arcade_inbox()'),
  ('arcade_send_gift(uuid,text,integer,text)'),
  ('arcade_rank_publish(text,text,date,integer)'),
  ('arcade_rank_list(text,text)'),
  ('arcade_webgl_room(text,text,jsonb)')
)
select signature,
       fn is not null as installed,
       has_function_privilege('authenticated', fn, 'execute') as authenticated_execute,
       has_function_privilege('anon', fn, 'execute') as anon_execute
from expected
cross join lateral (select to_regprocedure('public.' || signature) as fn) resolved
order by signature;

with expected(name) as (values
  ('arcade_profiles'), ('arcade_gifts'), ('arcade_ranks'), ('arcade_webgl_rooms')
)
select name,
       c.oid is not null as installed,
       c.relrowsecurity as rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE') as anon_direct_access,
       has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE') as authenticated_direct_access
from expected
left join pg_class c on c.oid = to_regclass('public.' || name)
order by name;

select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('arcade_profiles', 'arcade_gifts', 'arcade_ranks', 'arcade_webgl_rooms')
order by tablename, policyname;

rollback;
