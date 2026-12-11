-- Read-only compatibility inventory, for the V8.1 source database before V8.2–V8.4.
begin transaction isolation level repeatable read read only;
set local search_path = pg_catalog;
set local statement_timeout = '20s';
set local lock_timeout = '3s';

with tables(name) as (values
  ('auth.users'), ('public.arcade_profiles'), ('public.arcade_gifts'), ('public.arcade_ranks'),
  ('arcade_private.friendships'), ('arcade_private.v7_rewards'), ('arcade_private.v7_saves'),
  ('arcade_private.v8_wallets'), ('arcade_private.v8_wallet_entries'),
  ('arcade_private.v81_staff_roles'), ('arcade_private.v81_audit_feed'),
  ('arcade_private.v8_clubs'), ('arcade_private.v8_club_members'),
  ('arcade_private.v8_parties'), ('arcade_private.v8_party_members'),
  ('arcade_private.v8_season_cosmetics'), ('arcade_private.v8_season_equipped'),
  ('arcade_private.v8_season_claims'), ('arcade_private.v8_season_rewards'),
  ('arcade_private.v8_turn_results')
), functions(name) as (values
  ('auth.uid()'), ('arcade_private.admin_target(text)'),
  ('arcade_private.are_friends(uuid,uuid)'), ('arcade_private.player_name(uuid)'),
  ('arcade_private.require_username()'), ('arcade_private.v7_blocked(uuid,uuid)'),
  ('arcade_private.v7_lock_players(uuid,uuid)'), ('arcade_private.v81_require_owner()'),
  ('arcade_private.v81_record_gift(public.arcade_gifts)'),
  ('public.arcade_admin_player(uuid,text,text,integer)'), ('public.arcade_assert_active()'),
  ('public.arcade_live(text,text,text,jsonb)'), ('public.arcade_mp(text,text,text,integer,jsonb)'),
  ('public.arcade_profile_title(text)'), ('public.arcade_rank_publish(text,text,date,integer)'),
  ('public.arcade_send_gift(uuid,text,integer,text)'), ('public.arcade_token_roll()'),
  ('public.arcade_v8_season_style(text,text,text)')
), checks(relation, name) as (values
  ('arcade_private.v8_season_cosmetics','v8_season_cosmetics_kind_check'),
  ('arcade_private.v8_season_equipped','v8_season_equipped_kind_check')
)
select jsonb_build_object(
  'postgres',current_setting('server_version'),
  'missing_relations',array(select name from tables where to_regclass(name) is null order by name),
  'missing_functions',array(select name from functions where to_regprocedure(name) is null order by name),
  'missing_roles',array(select name from (values ('anon'),('authenticated'),('service_role')) as role(name)
    where not exists(select 1 from pg_roles p where p.rolname=role.name)),
  'application_columns_md5',(
    select md5(jsonb_agg(jsonb_build_array(t.name,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull)
      order by t.name collate "C",a.attnum)::text)
    from tables t join pg_attribute a on a.attrelid=to_regclass(t.name)
    where a.attnum>0 and not a.attisdropped and t.name<>'auth.users'
  ),
  'function_interfaces_md5',(
    select md5(jsonb_agg(jsonb_build_array(f.name,p.proargnames,pg_get_function_result(p.oid)) order by f.name collate "C")::text)
    from functions f join pg_proc p on p.oid=to_regprocedure(f.name)
  ),
  'season_kind_checks',(
    select coalesce(jsonb_object_agg(checks.name,pg_get_constraintdef(c.oid)),'{}'::jsonb)
    from checks join pg_constraint c on c.conrelid=to_regclass(checks.relation) and c.conname=checks.name
  ),
  'seed_collisions',array(select id from arcade_private.v8_season_cosmetics
    where id in ('mtb-trail-circuit-badge','mtb-trail-guide-title','mtb-switchback-frame','mtb-event-winner')
      or id ~ '^summit-circuit-[0-9]+$' order by id),
  'already_present_release_relations',array(select n.nspname||'.'||r.relname
    from pg_class r join pg_namespace n on n.oid=r.relnamespace
    where n.nspname='arcade_private' and r.relkind in ('r','p') and r.relname ~ '^v8[234]_' order by r.relname),
  'already_present_release_functions',array(select n.nspname||'.'||p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('arcade_private','public') and p.proname ~ '^(arcade_)?v8[234]_' order by n.nspname,p.proname),
  'release_fixture_profiles',(select count(*) from public.arcade_profiles
    where id in ('a84c0000-0000-4000-8000-000000000001','a84c0000-0000-4000-8000-000000000002')),
  'release_fixture_auth_rows',(select count(*) from auth.users
    where id in ('a84c0000-0000-4000-8000-000000000001','a84c0000-0000-4000-8000-000000000002'))
) as preflight;

rollback;
