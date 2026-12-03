# Pocket Arcade Stage 8 test results

Tested 4 December 2026 on Windows with a Ryzen 5 7530U, integrated AMD Radeon graphics and 16 GB RAM. The browser tests used installed Chromium-based Chrome and Edge through Playwright. Online requests in the suites were intercepted and routed to local fixtures or a local PGlite PostgreSQL database.

## Gameplay and integration

| Area | Result |
| --- | --- |
| Movement, physics and camera | Edge passed walking, strafing, diagonal speed, sprint, crouch, braking, jump and landing, wall contact, sliding, ramp climbing in four orientations, ceiling and floor checks, and falling off a platform. Camera collision and recovery, sprint/crouch camera transitions, real mouse input with pointer lock, Escape, and fullscreen also passed. |
| Character animation | Edge verified the walk, run, sprint, jump, land, crouch and turn rig poses in the browser. |
| Building and editing | Chrome and Edge passed drag and crosshair multi-tile editing, manual confirmation, confirm-on-release, quick reset, valid floor and cone patterns, doorway collision, and 500 placements. The gameplay passes also exercised grid snapping, rotation, equipment transitions and unlimited Free Build materials. |
| Arenas and CPU | Chrome loaded Alpine Arena, Creative Island and Building Practice and climbed the practice-course ramp. Easy, Normal and Hard CPU matches exercised opponent movement, building, scoring and rematches. Harvesting passed for wood, brick and metal. |
| Controller | Chrome passed simultaneous keyboard and stick movement, disconnect while holding a keyboard direction, simulated Xbox and PlayStation mappings, stick/trigger diagnostics, the exponential curve and deadzone, saved tuning and binds, toggles, controller menu navigation, controller-only restart, multi-tile edit and confirm-on-release. A simulated GameSir mapping supplied online analogue input in the two-browser room suite. |
| Settings | Chrome passed all four presets, the 30 FPS cap, keyboard primary and secondary bindings, side-button rebinding, conflicts, saves, fullscreen, audio settings, sensitivity and cosmetics. The suite exercised the 30, 60, 120 and Unlimited options. Hardware sustained 60 FPS in the extended test. |
| Pocket Arcade library | Chrome opened and exited all 24 registered game entries. Additional gameplay smoke checks covered Hoops, Snake, and classic Build Battle. Individual completion paths for all games were outside the library smoke test. |
| Accounts, economy and music | Browser fixtures passed profile creation, gift receipt and the admin gift flow, coin balance, all-time leaderboard UI, shop, locker, Pirate Token unlock display, and Spotify link validation, persistence and the mocked player. Local PostgreSQL verified weekly and all-time ranks separately, administrator-only gifts, recipient isolation and denial of direct table access. |
| Existing multiplayer | Chrome passed classic Live Arena and Multiplayer V2 create/join and in-match actions against mocked backends. The Multiplayer V2 test played one Hoops shootout turn. |
| WebGL private rooms | Two isolated browser sessions passed on Chrome and Edge using intercepted Supabase requests and a real local PGlite PostgreSQL engine. Covered create/join, usernames and ready, countdown, movement, sprint, crouch, jump, equipped items and blueprints, building, editing, material and rotation, harvesting, scoring, disconnect/reload recovery, rematch and explicit leave. The suite verified that unchanged world snapshots were omitted. |
| SQL and rewards | Locally applied and reran both migrations. RLS, anonymous access denial, role grants, non-member rejection, input validation, duplicate action sequence rejection and Build Battle ranked score rejection passed. Stage 8 reuses the existing WebGL migration without a schema change. |

## Performance

The four-minute Chrome run used a 1,450 × 1,000 browser viewport and 500 structures in the arena throughout each sample. Playback used keyboard movement, looking and jumping. Each preset ran for about 60 seconds. FPS values are the fifth percentile and median of the app’s sampled FPS counter. Frame intervals come from browser animation callbacks.

| Preset | Render size | FPS, fifth percentile / median | Median / 95th percentile frame interval | Average WebGL draw calls per frame |
| --- | --- | --- | --- | --- |
| Low | 927 × 482 | 58 / 60 | 16.7 / 16.8 ms | 77.7 |
| Medium | 1,176 × 612 | 58 / 60 | 16.7 / 16.8 ms | 120.9 |
| High | 1,384 × 720 | 58 / 60 | 16.7 / 16.8 ms | 121.1 |
| Epic | 1,591 × 827 | 60 / 60 | 16.7 / 16.8 ms | 121.7 |

Separate short High-preset checks with 100, 250 and 500 pieces measured 95th-percentile intervals of 16.7, 16.8 and 16.8 ms. The extended run returned to 89 tracked WebGL buffers after each clear and return to the lobby. Post-GC JavaScript heap measurements were 8.2, 8.7, 8.8 and 8.7 MiB after the successive clears. A separate same-preset rebuild and clear returned to 170 buffers both times. These counters cover JavaScript heap and buffer counts within the measured runs.

## Known limitations and untested features

- Hosted Supabase has no Stage 8 test result. The included setup steps cover a separate project. Test its auth settings, real latency, recovery and room expiry before sharing broadly.
- WebGL private rooms use the host browser as the match authority. A hidden or disconnected host can pause play. Match outcomes stay separate from ranked rewards and the arcade economy.
- Physical controller pairing, Bluetooth, haptics and vendor-specific raw mappings still need hands-on testing. Try Xbox One/Series, GameSir G7 Pro, DualShock 4, DualSense and any generic devices you intend to support.
- The browser fixture exercised the Spotify interface. Live Spotify audio, GeoGuess external services and a full playthrough of every library game remain untested.
- The repository is missing the original `arcade_live` and `arcade_mp` SQL definitions for the classic backends. The included WebGL room migration is independent.
- Sustained 120 FPS, extended hosted sessions, and dedicated GPU/OS memory profiling remain untested.

[Installation, staging and rollback](INSTALL-STAGE-8.md)
