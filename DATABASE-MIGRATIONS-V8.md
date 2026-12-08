# V8.0 database migrations

## V7.0 repository inventory

| Source | Data |
| --- | --- |
| `backend/online-complete.sql`, `admin-moderation.sql` | Profiles, gifts, ranks, moderation log and Pirate Token controls |
| `backend/accounts-and-rooms.sql`, `backend/webgl-stage5.sql` | Usernames, invitations, friendships and room permissions |
| `backend/stage-9.2-friends.sql` | Social settings, blocks, operation limits and invited rooms |
| `backend/stage-9.3-progression.sql` | Reward records, profile styles and score validation |
| `backend/stage-9.4-shop.sql` | Server-verified Pirate Token cosmetic claims |
| `backend/stage-9.5-saves.sql` | Per-account cloud saves with revision checks |

Read-only hosted inspection confirmed all 18 existing Pocket Arcade tables use RLS and neither browser role has direct read or write grants. Use a staging copy to verify the rollout schema and back up the production database before any approved rollout.

## Stage 10 migration 1

Apply [20261206004505_stage_10_cloud_preferences.sql](supabase/migrations/20261206004505_stage_10_cloud_preferences.sql) after Stage 9.5. It adds one private preferences row per profile and an authenticated RPC. The existing Stage 9 save row supplies the game data and revision. A V8 write updates both rows in one transaction. Existing V7 backups remain readable in both versions.

Verify RLS and grants with the queries below, then run [the Stage 9 save suite](tests/stage-9-saves.sql) and [the Stage 10 save suite](tests/stage-10-saves.sql) using staging fixtures.

```sql
select relrowsecurity
from pg_class where oid = 'arcade_private.v8_save_preferences'::regclass;

select
  has_table_privilege('anon', 'arcade_private.v8_save_preferences', 'select,insert,update,delete') as anon_table,
  has_table_privilege('authenticated', 'arcade_private.v8_save_preferences', 'select,insert,update,delete') as player_table,
  has_function_privilege('anon','public.arcade_v8_save(text,jsonb,integer)','execute') as anon_rpc,
  has_function_privilege('authenticated','public.arcade_v8_save(text,jsonb,integer)','execute') as player_rpc;
```

Expected table RLS is true. The first three grant checks should return false and the last should return true. See [rollback](ROLLBACK-V8.md) for recovery.

### Auth configuration for staging

Enable Supabase Auth email sign-up and confirmations. Put the Supabase `{{ .Token }}` variable in the Confirm signup, Magic Link and Change Email Address templates so recipients can enter the email code. Keep anonymous sign-in available while existing browser profiles are supported. Use a local mail catcher or an approved staging mail provider and test separate browser profiles. A public launch needs an email delivery and rate limit review. A hosted staging project, additional quotas or production SMTP may carry costs depending on the selected plan and provider. This increment requires no paid service to run locally.

## Stage 10 migration 2

Apply [the account wallet migration](supabase/migrations/20261206010524_stage_10_account_wallet.sql) after the preferences migration. It adds a private wallet, an indexed entry ledger and an authenticated RPC. Opening a wallet opts the account into routing future server-issued coin gifts and daily bonuses to the account ledger. Historical coin gifts remain in the existing inbox. No balance is transferred from browser storage. The existing inbox still delivers item gifts and Pirate Token claims. All equipment writes require server-recorded ownership.

Run [the wallet suite](tests/stage-10-wallet.sql) in isolated staging. Verify that it passes twice and use the checks below after deployment to staging.

```sql
select relname, relrowsecurity from pg_class
where oid in ('arcade_private.v8_wallets'::regclass, 'arcade_private.v8_wallet_entries'::regclass);

select has_table_privilege('authenticated','arcade_private.v8_wallet_entries','select,insert,update,delete') as direct_access,
  has_function_privilege('anon','public.arcade_v8_wallet(text,text,text)','execute') as anonymous_rpc,
  has_function_privilege('authenticated','public.arcade_v8_wallet(text,text,text)','execute') as authenticated_rpc;
```

Both tables should show RLS enabled. The privilege check should return false, false, true. See [rollback](ROLLBACK-V8.md) for wallet recovery.

## Stage 11 party migration

Apply [the parties migration](supabase/migrations/20261206010526_stage_11_parties.sql) after Stage 9.2 and the Stage 10 migrations. It adds private parties, memberships and invitations. Party actions resolve the player from Auth and use existing Stage 9 room invitations for matches.

Run [the party SQL suite](tests/stage-11-parties.sql) and check the grants after applying the migration to staging.

```sql
select relname,relrowsecurity from pg_class
where oid in ('arcade_private.v8_parties'::regclass,'arcade_private.v8_party_members'::regclass,
  'arcade_private.v8_party_invites'::regclass);

select has_table_privilege('authenticated','arcade_private.v8_party_members','select,insert,update,delete') as direct_access,
  has_function_privilege('anon','public.arcade_v8_party(text,uuid,boolean,text)','execute') as anonymous_rpc,
  has_function_privilege('authenticated','public.arcade_v8_party(text,uuid,boolean,text)','execute') as authenticated_rpc;
```

Expect RLS on all three tables and false, false, true for the grants. Record and review table growth and party mutation latency during hosted staging. No hosted scheduler is required for the draft. Successful party mutations remove expired invitations and inactive parties.

## Stage 13 season migration

Apply [the Arcade Origins migration](supabase/migrations/20261206011940_stage_13_arcade_origins.sql) after the account wallet. It seeds the first season and ten reward levels. Its start is recorded on first application and remains stable on retry. The draft derives XP from Stage 9 daily and achievement rewards after the season starts. Existing account XP stays intact.

Run [the season SQL suite](tests/stage-13-season.sql) and verify the privileges below.

```sql
select relrowsecurity from pg_class where oid='arcade_private.v8_season_claims'::regclass;
select has_table_privilege('authenticated','arcade_private.v8_season_claims','select,insert,update,delete'),
  has_function_privilege('anon','public.arcade_v8_season(text,text,integer)','execute'),
  has_function_privilege('authenticated','public.arcade_v8_season(text,text,integer)','execute');
```

Expect RLS enabled and false, false, true for the privilege checks.

The [Arcade Origins expansion](supabase/migrations/20261206111125_stage_13_expand_origins.sql) adds levels 11–50 and private storage for equipped season cosmetics. Existing tier IDs and claims carry forward. Run the [expansion suite](tests/stage-13-season-expansion.sql) alongside the original suite. To disable equipping during rollback, revoke authenticated access to `public.arcade_v8_season_style(text,text,text)` and retain the claim history and wallet credits.

The [weekly quests migration](supabase/migrations/20261206111815_stage_13_weekly_quests.sql) uses the Stage 11 match results and the existing account XP ledger. Run the [quest suite](tests/stage-13-weekly-quests.sql) after both migrations. To disable new claims, revoke authenticated access to `public.arcade_v8_weekly_quests(text,date,text)` and retain the XP ledger.

## Stage 14 bug report migration

Apply [the report migration](supabase/migrations/20261206012150_stage_14_bug_reports.sql) after Stage 9.2. It adds indexed, private report and status-audit tables. The dashboard uses the existing database-owned `arcade_profiles.owner` flag. This migration grants no new staff roles.

Run [the report SQL suite](tests/stage-14-reports.sql) in staging. Check that RLS is enabled on both tables, then check direct access and RPC grants.

```sql
select relname,relrowsecurity from pg_class
where oid in ('arcade_private.v8_bug_reports'::regclass, 'arcade_private.v8_bug_audit'::regclass);
select has_table_privilege('authenticated','arcade_private.v8_bug_reports','select,insert,update,delete'),
  has_function_privilege('anon','public.arcade_v8_report(text,uuid,jsonb)','execute'),
  has_function_privilege('authenticated','public.arcade_v8_report(text,uuid,jsonb)','execute');
```

Expect false, false, true for the privilege checks. Confirm that a regular test account can see its own reports and that an existing owner test account can review and update them.

The [announcement migration](supabase/migrations/20261206112114_stage_14_announcements.sql) adds a public read function for published notices and a separate owner-only function for drafts and publication. Run the [announcement suite](tests/stage-14-announcements.sql) and verify scheduling in the staging browser. To hide announcements during rollback, revoke execute from `anon` and `authenticated` on `public.arcade_v8_announcements(text)` and retain the draft and audit records.

## Stage 16 private golf maps

The [map sharing migration](supabase/migrations/20261206112818_stage_16_private_golf_maps.sql) depends on the Stage 9 friends schema and validates each shared single-hole map. Run the [sharing suite](tests/stage-16-private-golf-maps.sql). To suspend cloud sharing, revoke authenticated access to `public.arcade_v8_shared_golf_maps(text,uuid,uuid,jsonb)`. Device-local drafts remain usable.

## Stage 10 legacy wallet review

Apply [the legacy wallet review migration](supabase/migrations/20261206015214_stage_10_legacy_wallet_review.sql) after the account wallet migration. Its private review table records the recipient, acting owner, credit, cosmetic IDs and reason. Each account has one review. Coin credits use the normal gift ledger and item credits reuse the existing locker entitlements.

Open the account wallet under a staging player, then use **Owner dashboard → Legacy wallet review** from the staging owner account. The historical gift total shows issuance, and the owner must verify any credit separately. Always leave existing device data intact. Run [the legacy wallet SQL suite](tests/stage-10-legacy-wallet.sql).

```sql
select relrowsecurity from pg_class where oid='arcade_private.v8_legacy_wallet_reviews'::regclass;
select has_table_privilege('authenticated','arcade_private.v8_legacy_wallet_reviews','select,insert,update,delete'),
  has_function_privilege('anon','public.arcade_v8_legacy_wallet(text,text,jsonb)','execute'),
  has_function_privilege('authenticated','public.arcade_v8_legacy_wallet(text,text,jsonb)','execute');
```

Expect RLS enabled and false, false, true for the grant checks. For recovery, revoke authenticated execution of the new function while retaining review and gift records.

## Stage 11 Quick Play

Apply [the Quick Play migration](supabase/migrations/20261206015215_stage_11_quick_play.sql) after the Stage 9.2 room and friendship migration. The migration adds private queue tickets and room reservations, extends seat checking for reserved rooms, and guards the ready deadline and match progress. Direct invitations and existing room visibility rules retain their previous behavior.

Test with [the Quick Play SQL suite](tests/stage-11-quick-play.sql). Check grants and row security before enabling the online preview.

```sql
select relname, relrowsecurity from pg_class
where oid in ('arcade_private.v8_quick_play_matches'::regclass,'arcade_private.v8_quick_play_queue'::regclass);
select has_table_privilege('authenticated','arcade_private.v8_quick_play_queue','select,insert,update,delete'),
  has_function_privilege('anon','public.arcade_v8_quick_play(text,text,text)','execute'),
  has_function_privilege('authenticated','public.arcade_v8_quick_play(text,text,text)','execute');
```

Expect both tables to use RLS, with false, false, true for the grants. To pause matchmaking, revoke authenticated execution of the new RPC and retain the reservation tables and seat guard so existing private room codes stay protected.

## Stage 11 turn-based rematches

Apply [the rematch migration](supabase/migrations/20261206015943_stage_11_rematches.sql) after Quick Play. Each finished supported turn-based room can record votes from its two participants. A new room preserves the original game's privacy and requires a fresh ready check. The original moves remain stored. Chess completion is client-derived and is outside this RPC.

Run [the rematch SQL suite](tests/stage-11-rematches.sql). Verify RLS on `arcade_private.v8_rematches`, no direct browser access, and authenticated-only execution of `public.arcade_v8_rematch(text,uuid)`. Revoke that function's authenticated grant to pause new rematches, and retain the existing rooms and ballots.

## Stage 11 custom Hoops Shootout

Apply [the custom shootout migration](supabase/migrations/20261206020213_stage_11_custom_shootout.sql) after the rematch migration. Existing rooms retain five Standard rounds. New custom rooms store one to five rounds and a timing window. The existing server move RPC still owns turn validation. The shot trigger applies the configured timing and round limit, and the room view exposes completion when those rounds end. Rematches inherit both settings.

Run [the custom shootout SQL suite](tests/stage-11-custom-shootout.sql). Verify that public and anonymous users have no execution grant on `public.arcade_v8_shootout(text,uuid,text,integer,text)` and that authenticated users can execute it. Revoke the authenticated grant to pause creation of custom rooms. Keep the columns and scoring trigger until active custom rooms finish.

## Stage 11 spectator invitations

Apply [the spectator migration](supabase/migrations/20261206020509_stage_11_spectators.sql) after custom Hoops Shootout. Both players must allow spectating. The host can reserve up to four slots for accepted friends. The viewer reads a scoreboard projection through a separate authenticated RPC, while the game RPC retains player-only seats.

Run [the spectator SQL suite](tests/stage-11-spectators.sql). Verify RLS on both spectator tables, no direct browser grants, and authenticated-only execution of `public.arcade_v8_spectate(text,uuid,uuid,boolean)`. Revoke that grant to pause invitations and watching. Existing game room data and player permissions remain available.

## Stage 11 friend activity

Apply [the friend activity migration](supabase/migrations/20261206020954_stage_11_friend_activity.sql) after the custom shootout and account wallet migrations. The migration adds activity preferences, private favourites and recent turn-based results. A trigger records finished Shootout and Moto Rush challenge results as they occur.

Run [the friend activity SQL suite](tests/stage-11-friend-activity.sql). Verify RLS on all three new tables and authenticated-only execution of `public.arcade_v8_activity(text,jsonb,uuid,boolean)`. To pause the feed, revoke execution for authenticated users and retain preferences and history.

## Stage 11 private clubs

Apply [the club migration](supabase/migrations/20261206021247_stage_11_clubs.sql) after the existing friends and progression migrations. It creates private club, member, invite and report tables. Owners and moderators can invite accepted friends. The roster, XP standings and club milestones are available only to members. Reporting and gameplay roles remain separate.

Run [the club SQL suite](tests/stage-11-clubs.sql). Verify RLS on all four club tables and authenticated-only execution of `public.arcade_v8_club(text,uuid,jsonb)`. Revoke authenticated execution to pause club actions and keep memberships and reports. Keep the block trigger active during recovery.

## V8.1 four-player golf

The [golf migration](supabase/migrations/20261206121704_v81_four_player_golf.sql) adds private rooms, seats and scorecards. It uses existing friendship and block checks and leaves V7 and V8 room schemas in place. Run the [four-player suite](tests/v81-four-player-golf.sql) after the Stage 9 friends migration. Casual scorecards accept bounded stroke counts from the active player's game. They award no account XP, coins or ranked scores. Revoke the authenticated grant on `public.arcade_v81_golf(text,uuid,uuid,integer,integer,boolean,integer,integer)` to pause online golf while preserving scorecards.

## V8.1 hosted verification

The isolated `pocket-arcade-staging` project has the baseline arcade schema, V8 migrations and four-player golf. Seven staging database suites ran in transactions and rolled back their synthetic accounts. The Cloud network policy blocked staging Auth HTTP requests and rejected adding the staging host, so hosted email delivery, linking and recovery remain open. [Supabase's built-in mail restrictions](https://supabase.com/docs/guides/auth/auth-smtp) apply to staging inboxes.

Production was checked through read-only schema queries. The deployed PR #10 frontend points at production. The profile RPC and the V7 saves function are present. Production has no `arcade_v8_*` functions, so the deployed V8 wallet, parties, season, reports and other V8 RPC-dependent workflows lack their matching migrations. Production was left as inspected.

## V8.1 owner player directory

The [owner directory migration](supabase/migrations/20261206122348_v81_owner_player_directory.sql) adds an owner-only search and audit function and a bounded, idempotent debit on the existing account wallet ledger. Coin removal locks the wallet, rejects negative balances and staff accounts, and records a reason in the existing moderation history. Existing account settings and administrator permissions are preserved. Run the [directory suite](tests/v81-owner-players.sql). Revoking authenticated execution of the new RPC pauses directory and debit operations while retaining audit and ledger history.
