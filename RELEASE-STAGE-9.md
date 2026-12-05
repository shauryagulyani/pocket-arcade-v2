# Pocket Arcade V7.0 · Stage 9

## Release base

The default branch and GitHub Pages both use `stage-8.1-ramp-hotfix` at `/`. The successful Pages build serves `8a3297856311305cabdd6b2cdfb61615daf5d36d`, the merge of PR #8. There were no open pull requests at the start of this upgrade. The same revision is backed up on `backup/pre-stage-9`.

The hosted Supabase audit found the Stage 8.3 username, friendship, room, profile, leaderboard, moderation and gift schema. The nine arcade tables had row-level security enabled. Both browser roles lacked direct table access. Arcade operations use authenticated RPCs with server-side ownership and role checks.

## Supabase rollout

1. First use a staging project or database branch copied from the existing Stage 8.3 schema. Use test accounts in staging. Follow the existing [Stage 8 online setup](ONLINE-SETUP.md) if the staging copy lacks the accounts-and-rooms migration.
2. In the staging project's **SQL Editor → New query**, run the four scripts below in order. Open each file from this release branch, copy its entire contents, and run it as a separate query. Each script runs in its own transaction. If one fails, stop and resolve that error before proceeding.
   1. [Stage 9.2 · Friends, privacy and invitations](backend/stage-9.2-friends.sql)
   2. [Stage 9.3 · Progression, rewards and leaderboard checks](backend/stage-9.3-progression.sql)
   3. [Stage 9.4 · Pirate Token cosmetic claims](backend/stage-9.4-shop.sql)
   4. [Stage 9.5 · Cloud save storage](backend/stage-9.5-saves.sql)
3. Run the [read-only verification query](backend/check-stage-9.sql). Every listed table should have row-level security enabled and direct access disabled for both browser roles. The public `arcade_v7_*` RPCs should allow authenticated execution only. The private `v7_*` helpers should allow neither browser role.
4. Run the [existing accounts-and-rooms suite](tests/accounts-and-rooms.sql), then the [friends](tests/stage-9-friends.sql), [progression](tests/stage-9-progression.sql), [shop](tests/stage-9-shop.sql) and [saves](tests/stage-9-saves.sql) suites on staging. Each test file uses a transaction and rolls back its fixtures.
5. In a local copy of the site, set the staging project URL and its public publishable key in `online-config.js`. Serve the site over HTTP or HTTPS and use two separate browser profiles. Verify account creation and reconnect, username requests, blocking, both types of room access, weekly and all-time scores, shop claims and cloud restores. Test token grants, revocation, and gifts using a staging moderator.
6. Once the release is approved, take a backup of the existing Supabase project. Run steps 2 and 3 in the existing project's SQL Editor before merging the PR. Keep the existing site origin and public configuration so returning browsers can reuse their session and local data. Merging into `stage-8.1-ramp-hotfix` will publish through GitHub Pages.

The migrations add tables, RPCs, constraints on new records and guards on future writes. They preserve existing account rows, scores, room data, usernames, moderation roles, Pirate Tokens and gifts. They can be reapplied. Keep the Stage 8.3 setup SQL for initial installations and staging copies.

To roll back the frontend, revert the release PR on the Pages source branch. The Stage 9 migrations preserve the Stage 8 RPCs and historical rows. Existing private room codes continue to work under their original rules. Stage 9 invite-only lobbies additionally require a direct invitation at the seat-assignment step.

## Verification

| Stage | Checks |
| --- | --- |
| 9.1 | Chromium launch and exit smoke checks for all 23 game entries. Desktop and mobile layouts, category search, favourites persistence, recent and most-played lists, profile routes and version history. |
| 9.2 | Two Chromium profiles completed a case-insensitive friend request, invite-only Hoops Shootout and Build Battle rooms, and blocking. SQL checked duplicate, self, cancelled and declined requests, privacy, rate limits and private invitations across the turn-based, Live Arena and WebGL engines. |
| 9.3 | Daily claim limits, duplicate protection, XP, achievement title eligibility, custom banner, personal rank, friends-only filtering and both time periods. SQL checked score ranges and lower-is-better ordering. |
| 9.4 | Moderator gifts through the existing account UI, server-verified free claims, token revocation, local coin purchase, preview, rarity filters and locker equip. SQL checked owner and moderator permissions, claim retries, blacklisting and suspensions. |
| 9.5 | Existing-session refresh, save export and import, cloud backup and restore, and account isolation. Modified save data could not change a wallet, online record, role or Pirate Token. Chromium opened all 23 entries offline after the first successful asset download. Touch checks covered Snake controls and the 2048 swipe. |

All 28 existing automated Build Battle placement and controller input tests passed. These tests simulate controller input. Physical controller testing remains open. Chromium checks used a local PostgreSQL-compatible database reconstructed from the hosted schema and simulated Supabase Auth. Production Auth, the hosted migrations, and live multiplayer after migration remain release checks.

Initial JavaScript referenced by the page dropped from 27 files and about 107 KiB gzip to 17 files and about 72 KiB gzip. This compares file sizes at the two revisions. The offline worker downloads about 2.5 MiB of game assets in the background. Automated axe checks at a 390 px viewport covered Play, Shop, Scores, Friends, Settings, Account settings and Achievements. Keyboard focus reached the skip link, and artwork transitions respected reduced motion.

## Save and score behaviour

- **Settings → Saved games** backs up 2048 boards, Moto Rush levels, Parking Master progress and the Pirate Practice collection. Local game rewards and settings keep using their existing browser storage.
- Cloud backup and restore are manual. They use the arcade's existing browser-bound Supabase sign-in. Players need their existing authenticated session to retrieve the backup.
- Restored 2048 boards and Pirate Practice collections play in practice mode for score purposes. A fresh 2048 game or a reset Pirate Practice collection resumes score tracking. Parking Master uses stars earned through play for ranking.
- Online rankings use client-submitted casual records. The database checks supported game-specific limits. XP and daily coins come from separate server records. Leaderboard scores grant no rewards.
- Single-player works offline after the initial download. Friends, online matches, cloud backups and online rewards require a connection. When publishing later asset changes, update the asset list and cache version in `arcade-offline.js`.
