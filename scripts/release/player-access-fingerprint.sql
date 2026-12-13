-- Supplemental comparison alongside player-fingerprint.sql, before and after an approved upgrade.
-- Run privately under the same authorised role and a stable write window. Keep results out of Git.
begin transaction isolation level repeatable read read only;
set local search_path = pg_catalog;
set local timezone = 'UTC';
set local statement_timeout = '20s';

with areas(area) as (
  values ('auth identity links'), ('rankings'), ('staff roles')
), items(area, payload) as (
  select 'auth identity links', jsonb_build_array(i.id, i.user_id, i.provider)::text from auth.identities i
  union all select 'rankings', to_jsonb(r)::text from public.arcade_ranks r
  union all select 'staff roles', to_jsonb(s)::text from arcade_private.v81_staff_roles s
), digests as (
  select area, sha256(convert_to(payload, 'UTF8')) as h from items
)
select area, count(h) as records,
       encode(sha256(coalesce(string_agg(h, ''::bytea order by h), ''::bytea)), 'hex') as fingerprint
from areas left join digests using (area)
group by area order by area;

rollback;
