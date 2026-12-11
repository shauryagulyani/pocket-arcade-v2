begin read only;
set local timezone = 'UTC';

-- Compare aggregate counts and hashes without returning identifying records.
with checks as (
  select 'accounts' area, id::text item from auth.users
  union all select 'profiles and Pirate Tokens', to_jsonb(p)::text from public.arcade_profiles p
  union all select 'account XP', to_jsonb(x)::text from arcade_private.v7_rewards x
  union all select 'wallets and equipped shop cosmetics', to_jsonb(w)::text from arcade_private.v8_wallets w
  union all select 'coin ledger and owned shop cosmetics', to_jsonb(l)::text from arcade_private.v8_wallet_entries l
  union all select 'gifts', to_jsonb(g)::text from public.arcade_gifts g
  union all select 'friends', to_jsonb(f)::text from arcade_private.friendships f
  union all select 'saved progress', to_jsonb(s)::text from arcade_private.v7_saves s
  union all select 'cloud preferences', to_jsonb(s)::text from arcade_private.v8_save_preferences s
  union all select 'season claims', to_jsonb(c)::text from arcade_private.v8_season_claims c
  union all select 'equipped season cosmetics', to_jsonb(e)::text from arcade_private.v8_season_equipped e
)
select area, count(*) as records, md5(string_agg(md5(item), '' order by md5(item))) as fingerprint
from checks group by area order by area;
rollback;
