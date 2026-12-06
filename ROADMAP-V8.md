# Pocket Arcade V8.0 — The Ultimate Arcade Update

## Baseline

PR #9 merged at `cdaeb07643c5558f12770f05049a87f11e0bcf09`. GitHub Pages reported that commit as built from the repository root on the default branch, `stage-8.1-ramp-hotfix`. The original audit found no open pull requests. Draft PR #10 now tracks V8. The `main` branch points to an older revision. The remote backup `backup/pre-stage-10` records the V7.0 base. Work happens on `release/pocket-arcade-v8`.

### Existing game entries

Moto Rush, Hoops, Mini Golf, Dino Run, Brick Breaker, Rare Dive, GeoGuess, Higher or Lower, Drift Masters, MTB Rider, Cube Jump, Chess, Pirate Token Practice, Maze Escape, Parking Master, Snake, Tetris, Flappy, Pong, 2048, Memory, Checkers and Build Battle 3D.

### Existing architecture

- Static GitHub Pages frontend with a lazy game registry, locally stored progress and a service worker for offline games.
- Supabase Auth anonymous identities keyed by UUID, username and profile RPCs, gift inbox, Pirate Token moderation and activity audit.
- Separate turn-based, Live Arena and WebGL networking paths. Friends and invitations use server-side lookups.
- Stage 9 migration files cover social settings, blocks, rate limits, invitations, rewards, profile styling, cosmetic claims and versioned saves. See [database inventory](DATABASE-MIGRATIONS-V8.md).
- Existing shop coins and some locker data are browser-local. A shared economy requires a ledger and an explicit migration policy for legacy browser balances.
- The baseline Node suite passed 28 tests for Build Battle placement and simulated controller input.

## Development order

| Stage | Work and acceptance gate |
| --- | --- |
| 10 | Add permanent sign-in while retaining the existing Auth UUID. Verify email linking and recovery in isolated browsers. Expand revisioned sync and prevent imports from altering server-owned data. Audit permissions and room access. |
| 11 | Define party membership and invitations, then connect matchmaking and rematches to supported room engines. Verify spectator privacy, reconnection, clubs and activity sharing with separate identities. |
| 12 | Ship Speed Trials, Rocket Arena, MTB Downhill, Obstacle Royale, Block World, Street Hoops and Mini Golf Online as separate playable increments. Preserve the existing game entries and modes. Verify content counts, input, pause, restart, scoring and resource cleanup. |
| 13 | Build Arcade Origins, quests and mastery on verified gameplay events. Add profile disclosure controls and accessible themes. |
| 14 | Build the owner dashboard around a server-owned role hierarchy and an audit trail. Add shop, game and event management, announcements, aggregated analytics and bug reports. |
| 15 | Verify PWA install and offline behavior. Add controller navigation, shared controls and measurable performance settings. |
| 16 | Define and validate versioned map, replay and ghost formats. Add editors and private sharing only for compatible engines. |
| 17 | Run regression, security and compatibility checks. Review migration and recovery steps, then request release approval. |

Use isolated staging data and explicit test identities for hosted checks. Use production schema inspection only for the audit. Production writes, paid infrastructure, merging and publishing require user approval.
