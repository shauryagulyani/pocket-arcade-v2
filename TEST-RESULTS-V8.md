# V8.0 test results

| Check | Result |
| --- | --- |
| Node tests | 31 passed, including existing Build Battle placement and simulated controller tests and three Auth module tests. |
| Desktop Chromium game smoke tests | All 23 existing entries launched and exited. The same 23 passed again after an offline reload. |
| Chromium save import | Restored the selected theme, keyboard binding and gamepad binding. An extra wallet field did not affect the balance. |
| Mobile Chromium Auth UI | At 390 × 844, worked through the sign-in and device sign-out controls against an isolated HTTP fixture. |
| Local Supabase Auth v2.199.0 and Mailpit | The account module linked a confirmed email to the original anonymous UUID. An independent session recovered that UUID by email. Device sign-out left the first session active. A fresh email created a distinct account. |
| Save migration | The Stage 9 and Stage 10 save SQL suites passed against isolated PostgreSQL and a smaller PGlite fixture. Tested V7 compatibility, browser grants, revision conflicts, excluded wallet data and account isolation. |
| Hosted schema audit | Read-only inspection confirmed the Stage 9 schema and RLS on the 18 existing Pocket Arcade tables. |

Pending for release approval are hosted staging with a copy of the complete schema, real inbox delivery with the intended provider, multiplayer and administrative regression suites, cross-browser testing and physical gamepad testing.

## Account wallet increment

The accounts-and-rooms suite, all four Stage 9 SQL suites and both Stage 10 SQL suites passed in isolated PGlite reconstructed with the repository migrations and read-only copies of the legacy room definitions. The wallet suite checked an existing gift, idempotent daily credits, admin gifting, account isolation, purchase retries, insufficient funds and equipment ownership. The Node suite still passed all 31 tests. The connected Supabase account has one project, the production project, with no staging branch.

## Party increment

The rolled-back party migration suite passed in isolated PGlite. It covered recipient-only invitations, the four-member cap, leader-only controls, a two-seat private game, blocked membership and leadership handover. The seven previous SQL suites still passed. Two independent Chromium contexts, one at 390 × 844 with touch emulation, exercised the party panel and private Hoops Shootout lobby through a local REST bridge backed by that SQL schema. The same check verified a daily bonus reached the account wallet without increasing device coins. The bridge uses test identities. Hosted Supabase Auth and network latency remain separate release checks.

## Mini Golf Courses increment

All 18 new holes were solved with fixed-step test inputs on the production physics code. The Node suite passed 34 tests. Chromium verified course selection, aiming, zoom, pause, restart, a keyboard hole transition and touch putting at 390 × 844. A fresh Chromium smoke run launched and exited all 24 game entries from the staged site and repeated the same run after an offline reload. Each run used the offline-only preview, so it made no production requests.

## Arcade Origins increment

The season SQL suite passed locally with eight earlier SQL suites. It checked pre-season XP exclusion, locked rewards, the account-wallet requirement, duplicate coin and cosmetic claims, and account isolation.

## Owner bug report increment

The report SQL suite and nine previous SQL suites passed in local PGlite. The suite checked private reports, an administrator without the owner flag, an authorised owner's status change and the audit row.

## Browser checks for Arcade Origins, reports and installation

Two independent Chromium profiles using the local SQL bridge completed season coin and cosmetic claims, player bug submission and an owner status update. A persistent Chromium profile reported no PWA installation errors. Offline asset deletion, download and launch passed. In the same browser, the measured frame timing overlay updated and a simulated standard controller switched tabs, selected a control and navigated back. Native OS installation and physical gamepads remain unverified.

## Creative and replay increment

The Node suite passed 36 tests, including map parsing, bounded tile geometry, reachability and all 18 course solutions. Chromium exercised edit, undo, redo, save, export, invalid import rejection and launching a custom hole. The custom hole finished without adding a best score. Chromium also checked replay pause, speed, timeline, save, reopen, delete and unchanged stroke counts.

## Draft review gate

| Check | Result |
| --- | --- |
| Automated JavaScript | 36 passing Node tests, including existing placement and gamepad simulation, Auth, golf physics and map validation. |
| Database regression | 10 suites passed on isolated PGlite with the legacy room definitions and all numbered V8 migrations. Tests use fixture accounts and roll back. |
| Game launch matrix | 24 of 24 Chromium launches and exits over HTTP and 24 of 24 after an offline reload. This is a smoke test. Gameplay, audio and controller behavior for every game still require broader regression testing. |
| Viewports | No horizontal page overflow on the library, Season, Creative, Shop, Settings and report routes at 320, 390, 600, 760, 1024 and 1440 px. |
| PWA update | A staged worker update exposed the update button, activated after the click, reloaded the page and removed the old cache. |
| Compatibility | Chromium desktop, mobile viewport and touch emulation tested. Firefox/WebKit test binaries were unavailable under the Cloud network policy. Brave, Edge, Safari, Windows, Android, iOS and physical controllers still need release checks. |
| Hosted staging | The connected Supabase account has one production project and no staging branch. No new migrations were applied there. A read-only query confirmed one existing owner with administrator privileges. |

The [screenshots](docs/v8-preview/README.md) use synthetic local data where an account is shown.

## Account sessions and recovery

The Node suite passed 37 tests. A mobile-size Chromium run used a local Auth HTTP fixture to verify recovery after a rejected refresh token, code resending, same-account device coin and cosmetic retention, local session retention after revoking other sessions, and clearing the session on all-device sign-out. Confirm the same flow against hosted staging and its email provider before rollout.

The legacy wallet suite verified owner-only review actions, account isolation, existing gift retention, exact retries and rejection of a second credit. Two local Chromium profiles checked credit entry, the recipient receipt and the account balance while device coins stayed the same.

## Quick Play

The SQL suite passed on the isolated schema with both queue modes, real compatible counts, seat reservation, readiness, reconnect, cancellation, block handling and inactive-ticket expiry. Private-room, social, wallet, progression and report suites still passed. Two Chromium profiles used the local database bridge to queue, pair, ready up, launch Hoops Shootout and reconnect.

The rematch suite verified participant consent, withdrawing a vote, fresh readiness, original move retention and retrying after an expired lobby. Two Chromium profiles completed ten alternating Hoops Shootout turns, requested and accepted the rematch, and opened a new lobby with both seats unready.

The custom shootout SQL suite covered round bounds, private settings, Precision scoring, end-of-match enforcement and rematch rule inheritance. Two Chromium profiles created and completed a one-round Precision room using the normal lobby and keyboard controls.

The spectator suite passed for dual consent, a four-slot cap, invitation-only access, score projection, player-only match actions, blocks, revoking consent and leaving. Three Chromium profiles checked the invitation, live scoreboard refresh, player focus, blocked score display on revocation and returning to the room browser.

Friend activity SQL checks covered default privacy, category selection, achievement, score, cosmetic and result sources, favourites, recent players, and blocking. Two Chromium profiles verified that opting into achievement sharing made an earned achievement visible to an accepted friend, that a favourite persisted, and that opting out removed the update.

The club suite verified private invites, roles, member XP, block handling, ownership transfer, deletion and the owner report queue. Two independent Chromium profiles created a club, joined it by invitation, checked the XP standings, changed a member’s role, and submitted and reviewed a report.

## Speed Trials

All five circuits completed with every checkpoint in deterministic engine tests. Chromium verified a full keyboard race, medal and ghost saving, restart, pause and checkpoint respawn. A mobile-size offline run verified touch acceleration and simulated standard-gamepad acceleration and pause.

## Rocket Arena

Four physics tests cover goals and kickoffs, boost and jump recovery, wall rebounds and overtime. Desktop Chromium scored a training goal, played a bot match through results and checked pause and restart. A mobile-size offline check scored with touch controls and paused with a simulated controller.

## Block World

Chunk tests covered deterministic terrain, world format limits, block editing and face culling, including across chunk seams. Chromium verified keyboard placement, render distance, persistence, export, valid import and rejecting an invalid file. An offline mobile-size run created a world, placed a block through touch controls, toggled flight through a simulated controller and returned to the world list.

## Arcade Origins expansion

The isolated SQL tests verified all 50 thresholds, preservation of prior tiers, duplicate claims, and ownership checks for equipped cosmetics. Two Chromium profiles verified reward pagination, claiming level 50, equipping and clearing themes, equipping a frame in a separate slot, restoring appearance after reload, and isolation from a second account.

The weekly quest suite verified current and previous UTC weeks, distinct modes and opponents, locked claims, exact retries, and XP isolation. Desktop and mobile-size Chromium profiles verified the quest tabs, two claim windows, account-specific completion and reload. The branch passed 48 Node tests, 19 isolated SQL suites and launch and exit checks for all 27 game entries in Chromium with and without network access.

## Announcements

The isolated SQL suite verified owner-only writes, stale revision rejection, draft and schedule privacy, expiration, changelog retention and audit records. Desktop and guest mobile-size Chromium profiles verified draft preview, plain-text message rendering, publication, homepage dismissal after reload, version history, unpublishing and future scheduling.

## Graphics

Chromium at 2× device pixel density verified actual WebGL drawing-buffer sizes and anti-aliasing in Speed Trials with Low and High. Custom resolution and anti-aliasing survived reload and changed Block World. The measured FPS overlay reported the active preset.

## Private golf maps

The isolated SQL suite checked the map schema, reachability, safe request retries, recipient removal, blocks and friendship removal. Three independent Chromium profiles verified sharing the saved snapshot, access for the named friend on a mobile-size viewport, invisibility to another friend and sender revocation.

## Speed Trials replays

Chromium completed a new keyboard race and verified replay playback, pause, timeline seeking to the finish, double speed, rewind and return to race results. An offline reload reopened the saved personal best from the track garage. The Node test covers the final replay pose, missing recordings and respawn jumps.

## Controller preferences

A simulated standard gamepad verified swapping Select and Back, controller-operated range persistence, deadzone, camera inversion and preference reload. Mobile-size offline Chromium checks again verified touch and simulated gamepad input in Speed Trials and Block World. The branch passed 49 Node tests and 21 isolated SQL suites.

## MTB Downhill

Physics tests reached gold on all four trails and checked braking, checkpoint respawns, airborne tricks and ghost interpolation. Chromium completed a keyboard race, changed camera and cosmetics, landed a flip, paused, saved a personal-best ghost and respawned. The offline mobile-size check verified touch throttle, checkpoint reset, simulated controller throttle and pause. The updated branch passed 53 Node tests and launched and exited all 28 game entries with and without network access in Chromium.

## V8.1 Obstacle Royale

Engine tests covered jumping a gap, checkpoint respawn, platform movement and the four-to-two-to-one bot cup. Chromium completed Boardwalk Bounce by keyboard and then followed the bots from elimination to the three-round cup final.

## V8.1 Mini Golf Online

The hosted SQL suite and isolated SQL bridge checked a four-seat cap, outsider denial, turn order, duplicate submissions, final scores and account XP isolation. Four Chromium contexts completed a private one-hole round through the game UI with separate accounts and a shared scorecard. One context used a mobile-size viewport. Hosted tests used rollback fixtures and the browser used the local SQL bridge.

## V8.1 owner player directory

The hosted staging SQL suite verified owner authorization, staff wallet protection, unchanged administrator powers, safe retries and prevention of negative balances. In two Chromium profiles against the isolated SQL bridge, the owner searched by username prefix, gifted 100 coins, removed 25 with an audit reason and granted a Pirate Token. The recipient's account wallet showed 75 coins after reload.

## V8.1 Street Hoops

Engine tests completed all ten free throws and fifteen three-point attempts, checked that retries do not count twice, and exercised movement and shot scoring in the existing live engine. In Chromium, two independent accounts joined a private match through a direct invitation and saw the same three-point score. The browser also verified free-throw scoring, three-point contest setup and the offline bot label.

## V8.1 Rocket Arena 1v1

Unit tests verified human opponent controls and rejected malformed snapshots. The SQL suite checked invite-only access, readiness, bounds on inputs and final result projection. Two Chromium profiles used the regular invitation flow and scored on opposite sides with keyboard and mobile touch. Both saw the same score. The mode uses the existing casual host simulation and awards no account or ranked rewards.

## V8.1 Block World co-op

The SQL suite covered imports, uniqueness, guest edits, conflict detection, outsider denial and revocation. Three Chromium contexts verified friend-only access, bidirectional placement and removal, export and revocation, with the original local save intact.

## V8.1 Obstacle Royale 1v1

Local SQL covered invited seats, readiness, bounds on control packets and result projection. Two Chromium contexts verified a direct invite, guest throttle, host jump timing and synchronization from the first race into the second course. Engine tests completed all three rounds and checked that each remote jump is consumed once. The casual host-simulated race awards no ranked scores or currency.

## V8.1 live rematches

The local database suite checked participant authorization, withdrawing a vote, fresh readiness, preserving the prior result and repeat requests. Two Chromium profiles voted and started a fresh private Street Hoops match from a finished lobby.

## V8.1 game mastery

The database suite verified one credited result per opponent per game per UTC day, the three-opponent daily limit, private stats and separation from existing XP systems. Two browser profiles completed a normal one-round Shootout and saw their independently recorded mastery XP and draw in Achievements.

## V8.1 Speed Trials friend ghosts

SQL verified accepted-friend access, re-sharing the same recording, version and trajectory validation, and revocation. Chromium completed and shared a real race, displayed the friend's checkpoint split during a new race, and removed access after revocation.

## V8.1 per-game remapping

Chromium verified conflict checks, persistence and per-game reset. A remapped keyboard key scored in Rocket Arena, a remapped simulated controller button used boost, and a remapped Obstacle Royale run key worked after an offline reload.

### Latest V8.1 regression and staging

62 JavaScript tests and 29 local database suites passed. Chromium launched and exited all 30 games with network available and after an offline reload. The placement and controller suites for Build Battle passed. Hosted staging database checks passed for Rocket Arena, Block World, live rematches and friend ghosts. Obstacle Royale and mastery remain locally verified while their hosted migration confirmations are pending. Hosted Auth email and recovery checks still require staging network access.
