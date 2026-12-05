# Build Battle 3D · WebGL rebuild

## Stage 8.3 · Building, movement, camera and controller

**Playtest:** Open [http://localhost:8023/pocket-arcade-v2/](http://localhost:8023/pocket-arcade-v2/) and select **Play → Build Battle 3D**. The local preview uses offline configuration. Open **Settings → Controller binds** for layouts and per-mode controls, or **Settings → Camera** for view controls.

### Changes

- Carried the Stage 8.2 placement fixes onto `shauryagulyani-patch-1`, the current GitHub Pages source. It was missing the merged PR #5 changes because that PR targeted the previous Pages branch.
- Reproduced a stall on a wall at a ramp crest and a blocked door edit. The player now steps over small seams and ramps leading onto crest-height walls. The standing collider is 1.78 units tall and the narrower visible rig suits the existing collision width. A doorway needs two vertically adjacent cells reaching the floor. A single lower opening still blocks passage.
- Preserved floor-and-slope stacking and allowed an aligned blueprint to extend beyond a reachable occupied ramp segment. Ramps and cones can be edited on a 2 × 2 grid. Ramp collision and support use retained panels. The host rejects edits that disconnect existing support or intersect a player. Faster camera sweeps sample intermediate edit cells.
- Camera settings include FOV, distance, smoothing and reduced movement. Mouse, keyboard and controller yaw accumulate continuously across the 360° seam. The browser handles pointer lock and vertical limits remain in place.
- Builder Pro uses dedicated piece buttons. Combat Pro uses bumper cycling and trigger placement. Standard uses the same piece cycling with the standard Pocket Arcade crouch and edit layout. Custom saves changes from any preset. Builds can place on the first dedicated button press or after selecting the piece, depending on the setting. Pocket Arcade uses its own inventory and item slots. Epic documents dedicated Builder Pro pieces and quick swaps in Combat Pro. These are Pocket Arcade adaptations. [Epic Builder Pro notes](https://www.fortnite.com/news/v3-5-patch-notes) · [Epic Combat Pro notes](https://www.fortnite.com/news/fortnitemares-update-1-8-patch-notes)
- Gameplay, building, editing, inventory and menu bindings are independent. The binding editor offers manual selection, capture after release, swaps, clear and reset. Hold two buttons to cancel capture from the controller. Existing saved mappings migrate to Custom. The tester shows raw axes, processed axes and button values. Tuning includes acceleration, turn boost, sprint by default and vibration strength.
- The live entry page now loads the existing wallet script once. The duplicate could raise a browser declaration error.

### Verification

- 28 automated tests passed via `node --test tests/build-placement.test.mjs tests/controller-input.test.mjs`. Cases include all four rotations and all twelve levels, three regular doorway positions, crest walls, ramp panel edits and collision, compatible stacking, jump building, host placement and edits, and gameplay dispatch for all 18 simulated buttons across the three named default presets.
- Chrome and Edge browser tests passed saved custom remapping and an actual trigger-bound jump after reload, menu/inventory remaps, release-gated capture, multi-button rejection, repeated controller turns, keyboard look, and continuous controller building through a jump. Real Chrome pointer lock passed with simulated repeated relative mouse movement. The original report of a hard rotation cap was not reproduced on the baseline.
- Browser tests also passed an actual ramp edit, wall drag/crosshair editing, confirm-on-release, camera obstruction, all three arenas and all CPU difficulties. All 23 arcade entries opened in a library smoke test. The two-browser private-room test used local PostgreSQL with simulated Supabase requests and covered shared floors and ramps, building, edits, movement, countdown, scoring, reconnect and rematch. No Supabase migration or production writes were needed.
- Four-minute Radeon test with 500 pieces measured 60 FPS median on Low, Medium and Epic, and 58 on High while other suites were running. Post-GC heap was 8.2–8.8 MiB after clearing. The tracked WebGL buffer count returned to 89 after each reset. An isolated 90-second High run returned 60 FPS median, 16.7 ms at the 95th percentile, 89 buffers and an 8.4 MiB post-GC heap. Separate short 100/250/500-piece tests measured 16.7 ms median across all three samples.

### Remaining checks

Physical GameSir, Xbox and PlayStation controllers, vendor-specific extra buttons, vibration hardware, and hosted private rooms still need hands-on testing. Standard browser mappings and one additional exposed button were simulated. The local performance test measures JavaScript heap and selected WebGL resources.

## Stage 8.2 · Structure placement and collision

Stage 8.1 showed “Space already occupied” for a ramp over a floor. Placement, rendering and room editing shared one slot for floors, ramps and cones. The floor’s shallow lip could also prevent players from reaching the ramp surface and falsely trigger crouch at the seam.

- Floors, ramps, cones and wall edges now have independent placement and edit identities. Floor-and-ramp and floor-and-cone combinations work in the same cell. Duplicate pieces, shared wall edges, unsupported builds and intersecting ramp/cone geometry are still rejected. An edited cone can share a cell when its retained panels clear the ramp.
- Placement follows the connected ramp crest, keeps the launch level during a jump and validates the rotated geometry. The room host checks that an in-flight placement still resolves to the cell the player previewed.
- Movement follows the floor lip and connects matched parallel slopes. Crouch still activates under low clearance, and ramp sides and undersides retain collision.
- Run the automated placement suite with `node --test tests/build-placement.test.mjs` on Node.js 22 or newer. It covers paired pieces in both orders, rotation, all twelve supported levels, wall corner movement, jump building and host validation.
- Chrome and Edge rechecked editing, camera, keyboard movement and all library entries. Mouse and simulated Xbox both built a ramp over a floor and traversed the result. A two-profile test with local PostgreSQL and simulated Supabase transport replicated a shared floor/ramp cell and continuous ramp building. Hosted matches and physical controllers remain untested.
- Kept the item-shop script loaded once, before the arcade boots. The latest Pages commit had added a second copy of the same script.
- Local preview is [http://localhost:8021/pocket-arcade-v2/](http://localhost:8021/pocket-arcade-v2/), with the production backend disabled. The hotfix starts from the current Pages source, `stage-8.1-ramp-hotfix`.

## Stage 8.1 · Ramp collision hotfix

The Stage 8 release stopped a climber just short of a connected ramp because the movement solver only recognised ramp-to-floor connections. At the same time, continuous placement could snap a ramp ahead onto the lower storey while the player was still climbing. The shared placement calculation now connects same-direction ramps at the preceding ramp’s crest, and the collision solver follows connected ramp and floor surfaces uphill and downhill. Side, underside, body-overlap and camera tests still use the physical ramp surface.

Local Chrome and Edge checks covered walk and sprint, descent, jump landing, continuous placement, overlapping placement rejection, camera clearance, and all four ramp rotations. Edits on connected floors retain the collision of the remaining floor cells. The existing editor supports walls, floors and cones. Ramps retain their full geometry.

Keyboard and mouse passed continuous building in Free Build, and a simulated Xbox gamepad passed continuous placement and traversal. CPU Practice passed a sprint across connected ramps. Two browser profiles with local PostgreSQL and simulated Supabase transport verified online ramp placement and movement, building edits, scoring, disconnect recovery and rematch. The existing game library mounted all 23 entries. Physical controller and hosted Supabase checks are still pending.

**Playtest.** Open [http://localhost:8021/pocket-arcade-v2/](http://localhost:8021/pocket-arcade-v2/) and choose **Play → Build Battle 3D**. The local preview starts with online services disabled.

## GitHub Pages release integration

The release branch uses the live Pages branch as its base. It keeps the newer website games, Parking Master and the existing browser service configuration. For the migration order, live profile diagnosis, release procedure and rollback, see [RELEASE-STAGE-8.md](RELEASE-STAGE-8.md).

## Stage 8 · Final testing, optimisation and integration

**Local playtest.** Open [http://localhost:8008/](http://localhost:8008/) and choose **Play → Build Battle 3D**. The offline preview can run Free Build and CPU Practice immediately. Use the installation guide to test private rooms against staging.

### Completed

- Keyboard and analogue movement now work together. Switching prompt layouts no longer clears held controller actions, and a controller disconnect preserves keyboard movement. Controller edit strokes keep their own input state.
- Reduced work behind menus and in hidden tabs, skipped repeated shadow updates for frozen simulation state, and skipped particle buffer updates when they would draw an unchanged result.
- Avoided comparing serialized building snapshots on every host sync. Room changes discard late responses from the previous room view. WebGL private rooms remain casual and separate from ranked rewards.
- The full website ZIP starts offline. The update ZIP includes all changes since `db2ccc8`, including the updated entry page and existing private-room migration. The update ZIP keeps the installation’s existing configuration. [Installation and rollback](INSTALL-STAGE-8.md)

### Modified files and verification

- `build-webgl/practice.js` and `build-webgl/controller.js` handle mixed input, controller handoff and inactive pages. `build-webgl/arena.js` and `build-webgl/arcade-props.js` handle rendering work.
- `build-webgl/online-match.js` and `build-webgl/online-room.js` handle snapshot and room lifecycle changes. `index.html` and `live.js` update the loaded build version.
- Chrome and Edge passed the recorded gameplay regressions. Chrome opened all 24 library entries. Two-browser WebGL tests used local PostgreSQL and simulated Supabase transport. Classic Live Arena, Multiplayer V2, account, gift and music browser flows used mocks.
- The four-minute 500-piece run measured a median of 60 FPS across the four presets on the Ryzen/Radeon system. Clearing and returning to the lobby returned tracked WebGL buffers to the same count.
- Simulated controller tests verified mixed input, deadzones and exponential response, custom binds, saved preferences, room keypad navigation, edit on release and controller-only restart. Physical controllers and hosted Supabase still require testing. Stage 8 uses the existing `backend/webgl-stage5.sql` migration. [Detailed test results and known issues](TEST-RESULTS-STAGE-8.md)

## Stage 7.5 · Controller support and accessibility

**Playtest:** Open http://localhost:8075/ and choose **Play → Build Battle 3D**. Focus the game and press a controller button. From the lobby or pause menu, open **Settings → Controller** for tuning, three binding pages, and the controller test. In **Settings → Interface**, adjust HUD size, the colour-friendly palette, high-contrast previews, or reduced camera motion.

### Completed

- Added browser Gamepad API polling, radial stick deadzones and response curves, automatic Xbox/PlayStation prompts, an explicit prompt override, and disconnect/reconnect handling. Standard-mapped devices use the same controls. The axis selectors and button capture can help with compatible raw-mapped devices.
- The Builder Pro-inspired preset uses the left stick for movement, right stick for look, bottom face button for jump, right face button for crouch, left stick click for sprint, left face button for blueprint, and right stick click for edit or confirm. In building mode, RT/R2 places walls, RB/R1 places floors, LT/L2 places ramps, and LB/L1 places cones. In editing mode, hold RT/R2 and sweep multiple cells with the right stick. LT/L2 resets the draft. Confirm-on-release uses the existing Gameplay preference.
- Added independent horizontal and vertical stick sensitivity, building/editing sensitivity multipliers, trigger thresholds, linear and exponential curves, optional vibration, individual bind resets, default and Custom presets, and saved hold/toggle choices for sprint, crouch, continuous building and edit strokes. Each gameplay mode has its own controller binds. Menus use the D-pad or left stick, with A/Cross to select and B/Circle to go back. The private-room form includes a hexadecimal keypad for controller code entry.
- Controller movement uses the existing physics. Online analogue axes are optional, bounded values checked by the host. Keyboard-only input remains compatible with the existing room payload. Both players should run Stage 7.5 for analogue movement online. No SQL migration, database configuration, deployment, or Stage 8 work was needed.

### Changed files

- `controller.js` and `controller-ui.js` contain pad polling, remapping, diagnostics, and menu navigation.
- `practice.js`, `practice.css`, `settings.js`, `arcade-ui.js`, and `online-room.js` connect the controller and accessibility options to the arena and room UI.
- `arcade.js`, `physics.js`, `online-match.js`, `camera.js`, `arena.js`, and `structures.js` add analogue input, host validation, reduced camera motion, and placement contrast. `index.html` and `live.js` update cache versions.

### Verification and physical-device checks

- Chrome and Edge passed simulated standard Xbox and Sony controller tests for lobby start, analogue movement, sprint, crouch, jump, camera, menus, rebinding, conflict detection, diagnostics, simulated vibration, multi-tile editing, inventory, device switching, CPU play, and controller-only room code entry. Chrome also passed controller confirm-on-release, toggle crouch, and a controller-only restart, and reran Stage 7 keyboard/mouse editing and bind checks.
- A two-profile Chrome test passed with a simulated GameSir guest, including fractional movement sent to and applied by the host, building and edits, scoring, reconnect, rematch, and leave. It used local PostgreSQL with simulated Supabase authentication and transport. Hosted Supabase was outside the test.
- Physical Xbox One/Series, GameSir G7 Pro, DualShock 4, DualSense, and generic USB/wireless controllers still need testing, including real rumble, reconnect timing, and raw driver layouts. Browsers may show a controller only after the page has focus and a button is pressed. Controller buttons that the driver does not expose through Gamepad API are unavailable for binding.

## Stage 7 · Completed 3 December 2026

### Checkpoint 1 · Editing, building, and bindings

- Drag editing marks or restores multiple cells per stroke in the same wall, floor, or cone. Pointer-locked play uses the crosshair; unlocked play uses the pointer and samples between events. Drafts keep their highlights, with optional confirmation on release and manual confirm/reset preserved. The existing multiplayer command still submits the final mask for host validation.
- Smoothed snapped reach and height selection, aligned placement with the shoulder, kept selection changes immediate, and added the continuous-build toggle. Local practice now supports up to 600 pieces. The current online migration retains its 240-piece cap.
- Added a Fortnite-style/default versus Custom label, per-action resets with conflict protection, and saved editing/building preferences.
- Chrome passed real multi-cell selection and restoration, manual and release confirmation, doorway collision, floor/cone masks, 500 local placements, Mouse 5 binding, wheel conflicts, and resets. Performance testing at 100, 250, and 500 pieces is still pending.
- Changed `build-webgl/arena.js`, `building.js`, `practice.js`, `practice.css`, `settings.js`, `index.html`, and `live.js`.

### Checkpoint 2 · Arenas, equipment, and rendering scale

- Added Alpine Arena, the flat Creative Island grid, and a Building Practice obstacle course. The selected arena is saved for offline play. Private online rooms use Alpine on both clients.
- Added distinct original item silhouettes and rarity treatments, local explorer details and skins, updated texture and audio details, and an on-hit shield meter that shows the existing brief tag immunity. Headline, equipment and building panels follow the active mode, and mouse unlock keeps the draft available for unlocked editing.
- Batched settled builds by area and material, reused build meshes on unchanged network state, and added spatial buckets for character, camera, and arcade collisions. Repeated clear operations dispose of merged buffers.
- Chrome passed playtests for all three arenas, the practice ramp, equipment exit, and multi-cell editing. A 100-frame sample at 1384 × 720 on the integrated Radeon GPU had a 16.6–16.7 ms median and a 17.1 ms 95th percentile at 100, 250 and 500 pieces. GL buffer counts returned to 170 after each of two clears.
- Changed `build-webgl/arenas.js`, `build-batches.js`, `arcade-props.js`, `arcade-ui.js`, `arena.js`, `animation.js`, `building.js`, `build-audio.js`, `items.js`, `models.js`, `physics.js`, `practice.js`, `practice.css`, `settings.js`, `structures.js`, and `world.js`.

### Final verification

**Playtest:** Open http://localhost:8007/ and choose **Play → Build Battle 3D**. Pick **Alpine Arena**, **Creative Island**, or **Building Practice** in the lobby, then select Free Build or CPU Practice. Private rooms use Alpine.

- In building mode, aim at a wall, floor, or cone and press **G**. Hold the primary action and drag or sweep the crosshair to mark several cells. Start a stroke on a marked cell to restore cells. **G / Enter** confirms. Right-click resets the draft and **Esc** cancels it. Use **Settings → Gameplay → Confirm edit on release** to confirm at the end of a stroke. Continuous building can also be toggled there.
- Chrome and Edge passed multi-cell wall edits and restoration, collision through the confirmed doorway, floor and cone masks, new arena selection, course ramp traversal, and saved bindings. Chrome also passed pointer-locked multi-cell selection, Mouse 5 and wheel conflicts, and restoring Custom after selecting the Fortnite-style preset. Existing movement, equipment switching, CPU matches, fullscreen, graphics presets, and the measured 30 FPS limit were rechecked.
- Chrome and Edge rendered 100, 250 and 500 simultaneous pieces in 100-frame samples at 1384 × 720 on the Ryzen 5 7530U's integrated Radeon GPU. The median was 16.6–16.7 ms and the 95th percentile was 16.8–17.1 ms. GL buffer counts returned to 170 after each of two build/clear cycles in each browser. This checks this scene and the tested clear path. It is not a long-session memory profile or a guarantee for every graphics preset.
- The Chrome and Edge two-profile tests used the existing migration on isolated local PostgreSQL with simulated Supabase authentication and HTTP. Passed create, join, ready, movement, equipment, harvesting, building, a two-cell edit on the other client, paint-tag scoring, disconnect, reload, rematch and leave. No hosted Supabase connection or live database was used. The current online cap remains 240 pieces. Free Build and CPU Practice support up to 600.
- The classic Live Arena Build Battle, Hoops, and Snake still loaded. A separate browser smoke test covered the account, admin gifting and coins, ranking, item shop, locker, and Pirate Token access screens with mocked online services. No production accounts or rewards were changed.

The final pass touched `build-webgl/settings.js`, `arena.js`, `practice.js`, and `arcade.js` for preset recovery, edit picking, marked-cell feedback, and CPU pacing. Stage 8 has not started. Hosted Supabase and extended sessions remain separate verification tasks. No deployment or database migration was made.

## Stage 6 · Completed 3 December 2026

**Playtest:** Open http://localhost:8006/ and choose **Play → Build Battle 3D**. Choose a mode in the Alpine Arena lobby. The lobby and pause menu both open the arena settings. The lobby **Locker** contains the local cosmetics.

### Completed

- Enlarged the desktop playfield and kept Pocket Arcade navigation outside the fullscreen arena. Added a compass, selectable crosshair, mobility and item recharge bars, lower-right material and equipment HUD, more readable score and timer, and animated countdown and menu transitions.
- Added the Alpine Arena lobby with a live Three.js explorer preview, a loading screen, and an Escape pause menu with Resume, Settings, Restart, and Return to Lobby. Kept the private-room flow and improved the ready display and invite panel.
- Replaced equipment icons with locally rendered 3D thumbnails. Building mode shows rendered wall, floor, ramp, and cone previews in its selection bar. The locker offers four explorer skins, three harvesting-tool looks, and three building finishes. Cosmetics are local visual choices and are separate from the arcade wallet, ranked rewards, and room data.
- Added **Graphics, Audio, Mouse and keyboard, Keybinds, Gameplay,** and **Interface** settings. Graphics includes four presets, render scale and distance, shadow and texture quality, multisample anti-aliasing, frame limits, and an optional FPS counter. Individual audio controls cover master, building, paint/harvest, and interface/countdown. Interface settings control the compass, crosshair, hints, and reduced motion.
- Centralized action input with primary and secondary bindings, keyboard/mouse/wheel capture, side-button support, conflict detection, reset controls, live HUD labels, independent horizontal and vertical sensitivity, and vertical inversion. The existing build defaults remain available. Preferences save in browser storage.
- Added explorer details, drifting clouds, animated grass, settling construction and placement rings, and a local menu sound. Model, world, and texture changes use original procedural assets.

### Changed files

| File | Change |
| --- | --- |
| `build-webgl/settings.js` | Presets, six settings categories, persisted preferences, and action bindings |
| `build-webgl/display.js`, `build-webgl/showcase.js` | Live graphics controls, multisampling, lobby rendering, and 3D thumbnails |
| `build-webgl/practice.js`, `build-webgl/practice.css`, `build-webgl/arcade-ui.js` | Lobby, menus, HUD, locker, input, and fullscreen |
| `build-webgl/arena.js`, `build-webgl/world.js`, `build-webgl/models.js`, `build-webgl/structures.js` | Scene details, cosmetic finishes, ambient movement, and placement effects |
| `build-webgl/arcade-props.js`, `build-webgl/items.js`, `build-webgl/build-audio.js` | Tool appearances, 3D item assets, and audio channels |
| `build-webgl/online-room.js`, `index.html`, `live.js` | Ready indicators and preview entry cache versions |
| `PROGRESS.md` | Stage 6 verification and remaining work |

### Verification

- Chrome and Edge passed the Stage 6 settings and lobby suite. Tested the four presets, each category, saved settings and cosmetics across reload, default resets, conflict handling, secondary and mouse side-button bindings, remapped jumping/building/harvesting, pause, fullscreen, CPU countdown and restart. The 30 FPS cap was measured in the browser.
- Rechecked Free Build, CPU gameplay and rematches, harvesting and equipment behaviour, the narrow viewport, and legacy Build Battle, Hoops, and Snake. An isolated Chrome run at 1374 × 806 on the Radeon GPU measured a 16.7 ms median frame interval in the starting scene and a 120-piece scene with sustained paint effects.
- The Stage 5 two-profile browser suite passed in Chrome and Edge against local PostgreSQL with simulated Supabase auth and HTTP. Create/join, ready-up, equipment/blueprint, movement, harvest, edit/build, scoring, disconnect/reload, rematch, and leave still work. Hosted Supabase was not exercised, and no schema or backend configuration changed.

### Remaining scope

Browser-reserved shortcuts and Esc while pointer-locked or fullscreen may be handled by the browser. The optional frame limits are ceilings, and delivered FPS depends on the display and GPU. Stage 7 remains for broader profiling and final testing. No deployment or live database change was made.

## Stage 5 · Completed 3 December 2026

**Playtest:** Open http://localhost:8005/ and choose **Live Arena → Build Battle 3D · Private WebGL rooms**. You can also choose **Play → Build Battle 3D → Online 1v1**. Free Build and CPU Practice still work locally. Online play needs a configured test Supabase project with the separate Stage 5 migration.

### Completed

- Added private rooms with 20-character invite codes, generated player usernames, ready status, a shared countdown, rematch, and leave. The match view shows measured round-trip latency, connection quality, and when it is waiting for the other player.
- The host applies both players' movement, jumps, sprinting, crouching, equipment, blueprint, placement, owned-piece edits, harvesting and paint-tag actions through the shared WebGL rules. Placement, material cost, support, range and collision are checked by the host. Both seats render the same authoritative arena. Guests interpolate player poses between snapshots.
- Active rooms poll at roughly eight requests per second before network latency, and lobby and result rooms poll less frequently. Input is sent on change. Numbered actions remain queued until acknowledged, and unchanged arena data is omitted using snapshot revisions.
- A stale connection freezes the active simulation. The same browser profile can resume a room from its code, including after a page reload. A reconnecting host starts from its last published checkpoint. Explicitly leaving closes the room for both players.
- Reused Pocket Arcade authentication and kept the existing Live Arena game RPCs and RLS permissions intact. The separate Stage 5 function checks authenticated membership, which seat may write state, input bounds, action sequences, snapshot shapes, and payload sizes. It writes only WebGL room state. Casual results award no ranked scores, coins, or gifts.

### Changed files

| File | Change |
| --- | --- |
| `backend/webgl-stage5.sql` | Additive WebGL room table, RLS, and authenticated room RPC |
| `build-webgl/online-room.js` | Room controls, polling, connection feedback, and reconnection |
| `build-webgl/online-match.js` | Numbered inputs, host action validation, snapshot revisions, and interpolation |
| `build-webgl/practice.js`, `build-webgl/arcade-ui.js`, `build-webgl/practice.css` | Online room and match UI, local control routing, and status indicators |
| `build-webgl/arcade.js`, `build-webgl/arena.js` | Shared two-player simulation, event state, seat-aware camera, and blueprints |
| `build-webgl/building.js`, `build-webgl/physics.js`, `build-webgl/build-audio.js` | Online budgets, edit obstruction checks, and bounded event audio |
| `online.js`, `live.js`, `index.html` | Existing auth RPC reuse, Live Arena entry, and cache versions |
| `backend/WEBGL-ROOMS.md`, `PROGRESS.md` | Installation guide, tests, and limitations |

### Verification

- Ran the actual migration twice on an isolated PostgreSQL engine (PGlite). Tested authenticated access, rejected anonymous RPC calls and direct table reads, rejected nonmember access and a third joiner, and checked invalid inputs and duplicate command sequence IDs.
- Used two separate browser contexts with independent test identities in Chrome and Edge. Verified create, join, names, ready, countdown, movement, sprint, crouch, jump, loadout and blueprint updates, harvesting, placement, rotated brick flooring, editing, paint tags reflected on both scoreboards, unchanged arena omission, disconnect pause, reload recovery, result, rematch, and leave.
- The browser tests used simulated Supabase authentication and HTTP transport routed to the local PostgreSQL engine. A real hosted Supabase connection was not exercised. The live database was untouched.
- Rechecked Free Build, CPU Practice, classic Live Arena Build Battle, Hoops, and Snake. The existing legacy room flow passed a two-browser test against its existing RPC mock.

### Next stage and limitations

Stage 6 covers configurable controls, display settings, and UI polish. Online 1v1 is casual and host-authoritative. A modified host could falsify game outcomes, and a host reload can roll back changes newer than the last successful snapshot. Testing against a separate hosted Supabase project and wider-area connection testing remain open. No deployment or live database migration was performed.

## Stage 4 · Completed 3 December 2026

**Playtest:** Open http://localhost:8004/ and choose **Play → Build Battle 3D**. Select **Free Build** for solo practice or **CPU Practice** for a timed paint-tag round. Select **Easy**, **Normal**, or **Hard** to restart CPU practice with that difficulty.

- **1** equips the Trail Tiller. Face a nearby wood pile, stack of bricks, or metal deposit and left-click to harvest. **2–6** equip five paint-tag items with different patterns, reach, and refill times. The mouse wheel cycles slots, and **Tab** opens the inventory. Press **Esc** to close it.
- **Q** toggles building mode and remembers the last build piece. Equipping any slot exits building immediately and hides the blueprint, placement preview, and draft. Left-click follows the active mode. The Stage 3 building and editing bindings are unchanged.
- Free Build has no opponent or match timer, and placement leaves collected materials intact. CPU Practice starts with a three-second countdown, gives each player a construction budget, and lasts 90 seconds or until a player scores 10 paint tags. Pieces cost 10 units of the chosen material in CPU Practice. Resource deposits replenish, and completed rounds offer a rematch.
- The original loadout icons, held models, item transitions, harvesting pose, material and score HUDs, sounds, and paint splashes use local code and assets. The CPU shares player movement and building rules, sidesteps cover, and uses difficulty-specific aim, movement, and equipment.

### Changed files

| File | Change |
| --- | --- |
| `build-webgl/arcade.js` | Round state, harvesting, paint-tag scoring, timer, CPU behaviour, and difficulty |
| `build-webgl/items.js`, `build-webgl/arcade-props.js` | Item profiles and icons, 3D held items, resource deposits, paint and harvesting effects |
| `build-webgl/arcade-ui.js`, `build-webgl/practice.js`, `build-webgl/practice.css` | Playlist, hotbar, inventory, input routing, scoreboard, countdown, and rematch |
| `build-webgl/arena.js`, `build-webgl/animation.js`, `build-webgl/models.js` | Held-item switching, equipment and harvesting poses, aiming, and effect rendering |
| `build-webgl/build-audio.js`, `build-webgl/physics.js`, `build-webgl/building.js` | Synthesized cues, paint and harvest obstruction checks, CPU movement speed, and construction cost |
| `index.html`, `live.js` | Updated WebGL preview cache versions and game description |
| `PROGRESS.md` | Stage 4 controls, changes, results, and handoff to Stage 5 |

### Browser verification

- Chrome and Edge passed keyboard, hotbar, and pointer-locked mouse-wheel switching, inventory open/close, solo mode, all five equipment patterns and refill checks, harvesting and replenishment for all three materials, building-mode restrictions, and Free Build versus CPU material accounting.
- Both browsers passed CPU countdown, navigation and placement, a live player tag reflected in the HUD, obstruction by builds, one score per volley, all three difficulty profiles, match completion, and rematch. The hotbar and inventory also passed a narrow 390-pixel viewport check.
- Rechecked Stage 2 motion, jumps, collisions, camera, fullscreen, and saved sensitivity. Rechecked Stage 3 placement, continuous building, rotation, support, edit actions, windows, doors, ramp traversal, and collision changes. The prior Live Arena Build Battle, Hoops, and Snake loaded successfully. The prior private room flow passed a two-client local mock.
- On this Ryzen 5 7530U with integrated Radeon graphics, Chrome and Edge both measured a 16.7 ms median frame interval and 16.8 ms at the 95th percentile at 1138 × 640. Each used a 120-frame sample of the starting arena and a separate sample with 120 pieces and sustained paint effects. The test runs reported no uncaught JavaScript errors, missing assets, or external requests.

### Remaining scope

Online 1v1 shows a private-room interface preview. Stage 5 will connect WebGL rooms to the shared online system. The existing Live Arena rooms still use their earlier rules. Dedicated keybinding settings and longer performance profiling remain later work.

## Stage 3 · Completed 3 December 2026

**Playtest:** Open http://localhost:8003/ and choose **Play → Build Battle 3D**. Press **Q** to enter or exit building mode. **F1–F4** select wall, floor, ramp, or cone. Click or hold **left mouse** to place, press **R** to rotate the preview, and **right-click** to cycle wood, brick, and metal. Keys **1–6** select a reserved equipment slot and exit building mode. The last selected build piece is remembered.

Aim at a nearby wall, floor, or cone and press **G** to edit. Left-click highlighted grid cells to mark or unmark cutouts. **G** or **Enter** confirms, **Esc** cancels, and **right-click** resets the draft to a full piece. Confirm the reset to apply it. **Clear structures** empties the arena. **Restart** restores the starting player position and demo structures.

### Completed

- Added walls, floors, ramps, and climbable cones with original procedural wood, brick, and metal textures. Blue previews mark valid positions and red previews explain why placement is blocked. The blueprint and preview are scoped to building mode.
- Placement snaps to the grid and derives its level from player height and look angle. Looking sharply up or down selects an adjacent level when available. Physical wall edges have a shared occupancy key, so placing the same edge from adjacent cells is rejected. Elevated pieces require a connection to a grounded structure.
- Holding left click builds on the next valid snapped location without a build cooldown. Practice has unlimited materials and no match timer cutoff, with a 240-piece limit to bound scene cost. The HUD shows individual material counts and the current piece.
- Walls use a 3×3 edit grid. Floors and cones use 2×2 grids. Edits can create windows, doorways, and cutouts. The same sections drive rendering, movement, and camera collision. The editor rejects disconnected pieces, edits that strand supported builds, and closures that would trap a player inside new geometry.
- Added a held blueprint pose, a short settling animation for successful placement, and original Web Audio placement and edit sounds. Sound respects the Pocket Arcade sound setting.

### Changed files

| File | Change |
| --- | --- |
| `build-webgl/building.js` | Placement, snapped sections, support, occupancy, and edits |
| `build-webgl/structures.js` | Textures, structure meshes, previews, edit grid, and blueprint |
| `build-webgl/build-audio.js` | Synthesized placement and edit sounds |
| `build-webgl/practice.js`, `build-webgl/practice.css` | Mode switching, build controls, HUD, and practice reset |
| `build-webgl/arena.js`, `build-webgl/animation.js`, `build-webgl/models.js` | Structure picking and placement effects, blueprint pose, and rig integration |
| `build-webgl/physics.js`, `build3d.js` | Section-aware movement, camera and practice projectile collision, and unlimited practice time |
| `index.html`, `live.js` | Updated preview entry cache versions |
| `PROGRESS.md` | Stage 3 usage, change list, tests, and remaining scope |

### Browser verification

- Chrome and Edge passed WebGL placement, hold-to-build, materials, rotation, equipment exit, click input under pointer lock, edit confirmation/cancellation/reset, and synthesized audio checks. In-browser collision checks covered doorway and window cutouts, floor holes, cone cuts, support, and walking across the ramp-to-floor join. The final scenes showed no uncaught JavaScript errors, missing assets, or external requests.
- Both browsers rendered **120 pieces** at 1138 × 640 on the integrated Radeon GPU. A short 120-frame sample measured a 16.7 ms median and 16.8 ms 95th percentile in each browser. This measures the tested scene, with longer sessions and larger displays still to be profiled.
- Rechecked Stage 2 movement, crouching, jump and landing, the camera, fullscreen, and saved mouse sensitivity. The earlier Canvas Build Battle, Hoops and Snake still load. A local two-client mock verified the existing version 5 room flow and a guest building action. The new WebGL practice rules were tested offline.

### Remaining scope

Stage 4 still covers harvesting tools, equipment, the hotbar, and context-sensitive equipment actions. Slots 1–6 currently only record a slot and exit building. Advanced building and edits are available in WebGL practice. The existing online rooms still use the earlier rules, and WebGL online integration remains Stage 5 work. Ramps support rotation and placement, with editing grids available for walls, floors, and cones.

## Stage 2 · Completed 3 December 2026

**Playtest:** Open http://localhost:8002/ and choose **Play → Build Battle 3D**. Use WASD, Left Shift to sprint, Left Ctrl or C to crouch, and Space to jump. Capture the mouse or drag the arena to look. Esc releases captured mouse input or pauses the focused arena. Fullscreen and mouse sensitivity controls are in the preview, and sensitivity is saved locally.

### Completed

- Added camera-relative movement with normalized diagonals, acceleration, braking, sprinting, crouching, air steering, buffered jumping, and a short grace period for jumping off ledges.
- Added collision substeps, wall sliding, ceiling hits, ground and ledge detection, and ramp-to-floor traversal. Standing is blocked under low ceilings. New placement is checked against the preview's player colliders.
- Added smoothed horizontal and vertical look, an over-the-shoulder camera, sprint and crouch transitions, and camera retraction and recovery using the physics collision shapes.
- Updated the explorer models with articulated hips, knees, ankles, shoulders, elbows, and head. Added blended walking, running, sprinting, crouching, jumping, and landing poses. Both hands have attachment points for future items.
- Kept the Three.js renderer and the existing Live Arena rules and version 5 room protocol. Batched each opaque build piece into one mesh, cached collision shapes and build meshes between edits, and capped the WebGL drawing buffer at 1600 × 900 in larger views.

### Changed files

| File | Change |
| --- | --- |
| `build-webgl/physics.js` | Movement, jumps, stance, and shared collision queries for the preview |
| `build-webgl/animation.js`, `build-webgl/models.js` | Procedural animation, articulation, hand sockets, and batched structure geometry |
| `build-webgl/camera.js`, `build-webgl/arena.js` | Camera and physics integration, animation updates, and render performance |
| `build-webgl/practice.js`, `build-webgl/practice.css` | Controls, pause, fullscreen, sensitivity, and practice integration |
| `build3d.js` | Shared rule entry point for the preview's physics. Live Arena keeps its original movement path |
| `index.html`, `live.js` | Cache version updates for the preview entry |
| `PROGRESS.md` | Stage 2 status, test results, and future requirements |

### Browser verification

- Chrome and Edge ran on the AMD Radeon hardware WebGL 2 backend. Passed live keyboard movement, sprint, Left Ctrl crouch, jump, pointer lock and release, pause, fullscreen, saved sensitivity, and climbing the demo ramp. In-browser checks covered diagonal speed, wall blocking and sliding, ramp traversal in all four orientations, low-ceiling crouch, ledge falls, jump clearance, landing, animation poses, and camera collision and recovery.
- At 1138 × 640, 100-frame samples of the starting arena and an 80-piece test scene had median intervals of 16.6–16.7 ms, about 60 FPS. The 95th percentile was 17.0–17.1 ms. These were short browser samples. Extended sessions and fullscreen performance still need profiling.
- The prior Canvas Build Battle, Hoops practice, and Snake opened successfully with no uncaught JavaScript errors. A two-client mock tested the existing version 5 private-room flow, guest movement, and an acknowledged guest floor placement. The tests made no external requests and did not exercise the real Supabase backend.

### Stage 3 and Stage 4 requirements

- **Stage 3:** Introduce a distinct building mode and show the blueprint and placement preview only while building. Add Fortnite-style building keybinds. In building mode, left-click places the chosen piece or selects edit tiles when editing.
- **Stage 4:** Add distinct harvesting and equipment modes alongside building, with context-sensitive left-click for the active tool. Switching equipment exits building mode automatically. Add the equipment hotbar and make its slots and mode actions compatible with fully customisable keybinds. The brief schedules the full rebinding settings for Stage 6.

The new physics and animation run in the offline WebGL preview. Online WebGL integration, equipment, the blueprint, the hotbar, and new building and editing controls remain future work. Stage 3 has not started. No deployment or SQL changes were made.

## Stage 1 · Completed 3 December 2026

Branch `codex-build-battle-webgl` started from `2334ff8`. The previous Canvas version remains on `codex-build-battle` and is available under **Live Arena → Build Battle 3D → Practice offline** in this checkout.

- Added a new Three.js WebGL 2 renderer for **Play → Build Battle 3D**. Alpine Arena has textured grass, pines, rocks, a lake, distant ridgelines, clouds, sunlight, and real-time shadows.
- Built original procedural humanoid explorer models, crystal props, and WebGL meshes for the previous wall, floor and ramp pieces. The original practice simulation drives the preview so players can explore the scene and inspect the camera near builds.
- Added an over-the-shoulder camera with pointer lock, drag and arrow-key look, vertical tracking, and retraction and recovery around placed structures.
- Vendored Three.js 0.187.0 from its npm release archive and verified the archive against the registry SHA-512 integrity value. The bundled library is MIT licensed and the arena loads its modules from the same HTTP origin.
- The WebGL preview runs offline. Stage 1 did not require SQL migrations, deployment, or changes to the live database.

## Files changed for Stage 1

| Path | Change |
| --- | --- |
| `index.html` | Loads the preview stylesheet and refreshed Live Arena entry script |
| `live.js` | Loads the WebGL preview from the Play card and preserves the existing Live Arena entry points |
| `build-webgl/practice.js` and `build-webgl/practice.css` | Mount the playtest, map preview controls, and handle restart and cleanup |
| `build-webgl/arena.js` | Creates and manages the WebGL renderer, frame updates, shadows, and scene objects |
| `build-webgl/world.js` | Generates the sky, terrain, lake, trees, rocks, grass, and lighting |
| `build-webgl/models.js` | Generates the explorer models, resource props, and building geometry |
| `build-webgl/camera.js` | Controls camera placement, pitch limits, and structure occlusion |
| `build-webgl/vendor/three/` | Pinned Three.js modules and upstream MIT license |
| `PROGRESS.md` | Repository access, Stage 1 changes, tests, installation, and next task |

## Browser verification

- Chrome 158 and Edge 158 rendered the actual Pocket Arcade page with WebGL 2 on the AMD Radeon GPU using ANGLE D3D11. A screenshot of the rendered arena was inspected.
- Passed keyboard movement and jump, floor placement and material cost, climbing the existing demo ramp, keyboard look, drag look, pointer capture and release, and arena restart.
- Passed wall occlusion, gradual camera recovery, pitch clamping, WebGL cleanup and re-entry, and the unavailable-WebGL message. The previous Build Battle practice, Hoops practice, and Snake also opened successfully.
- Both browsers reported zero uncaught JavaScript errors, console errors, missing assets, or external network requests in the isolated tests. All 42 JavaScript files passed syntax checks.
- At 1138 × 640, a 100-frame sample of the starting scene had a median frame interval of 16.7 ms in both browsers, with a 95th percentile of 17.1 ms in Chrome and 16.9 ms in Edge. This was a short test of the starting scene on this machine.

## Installation and playtest

Open **http://localhost:8001/** on this computer and select **Play → Build Battle 3D**. Use **Capture mouse** or drag to look, WASD to explore, and Esc to release the mouse.

The Stage 1 ZIP is an overlay for an existing Pocket Arcade checkout at `2334ff8`. Extract it into that checkout, preserving folder paths, then serve the checkout over HTTP from a local static server. The browser needs WebGL 2. There is no dependency installation or build step, and the ZIP contains only the Stage 1 files and their license.

## Known limitations and next stage

- The preview uses the previous movement, jump, physics, and building inputs. The explorer models hold a static pose during movement. Stage 2 is the movement, animation, and collision rebuild.
- WebGL multiplayer, advanced building and editing, rebindable controls, and graphics presets are scheduled for later stages. Live Arena still runs the earlier build. Stage 1 testing did not contact Supabase or verify online gameplay.
- The short frame sample covers the starting scene. Dense builds, other hardware, and longer sessions still need profiling.

## Repository access and pre-rebuild inventory

The Git checkout was clean and all 46 tracked project files were read successfully. Both HTML entry points resolved every local script and stylesheet they referenced. There was no package manifest or local build tool requirement. Three.js had yet to be added. Existing connected-service configuration did not need to be inspected for credentials or tested against live services.

- **Root (26 files)** — `INSTALL.txt`, `LEADERBOARD-SETUP.md`, `ONLINE-SETUP.md`, `PROGRESS.md`, `README.txt`, `build3d.js`, `challenge-classics.js`, `challenge-runner.js`, `challenge.html`, `hoops.js`, `index.html`, `item-shop.js`, `leaderboard.js`, `leaderboards.sql`, `live-engine.js`, `live.js`, `maze.js`, `multiplayer.js`, `music.js`, `online-config.js`, `online.js`, `pirate-collection.js`, `pirate-practice.js`, `pirate.js`, `popup.css`, `popup.js`.
- **`games/` (18 files)** — `brickbreaker.js`, `chess.js`, `cubejump.js`, `dino.js`, `driftmasters.js`, `geoguess.js`, `higherlower.js`, `hoops.js`, `item-shop.js`, `maze.js`, `minigolf.js`, `moto.js`, `mtbrider.js`, `pirate-collection.js`, `pirate-practice.js`, `pirate.js`, `raredive.js`, `registry.js`.
- **`backend/` (2 files)** — `online-complete.sql`, `setup.sql`.

The checkout also contains `.git/`. The outer workspace's `.continue/` directory is outside the Git checkout.


---

# Previous Canvas update · Stage 1

Completed on 3 December 2026 on `codex-build-battle`, based on `cursor-build-battle` at `db2ccc8`. All work and tests ran locally.

## Completed

- Refreshed the canvas-rendered arena with distant ridgelines, atmospheric shading, railings, faceted crystals, patterned building pieces and animated player models.
- Added acceleration, braking, air steering and wall sliding. Kept the existing walk and sprint top speeds, jump controls, and wall, floor and ramp mechanics.
- Added an over-the-shoulder camera with horizontal and vertical look, smoother height changes, retraction near structures and gradual recovery. Guest clients ease between room snapshots, and reconnecting players pick up their saved facing.
- Kept host-authoritative simulation, room version 5, the existing room RPC and the input acknowledgement flow. Older version 5 snapshots can omit horizontal velocity.

## Modified files

| File | Change |
| --- | --- |
| `build3d.js` | Build Battle simulation, camera, rendering and control hints |
| `live.js` | Build Battle look controls, guest rendering and reconnect facing |
| `index.html` | Updated cache versions for the two changed scripts |
| `PROGRESS.md` | Stage 1 scope, results and follow-up notes |

Reviewed `live-engine.js` and its shared mode dispatch. No edit was needed there.

## Browser test results

All nine automated check groups passed in Chrome 158 on Windows. A separate smoke test opened the repository's actual `index.html`, entered the Build Battle practice screen, moved with W and confirmed that the canvas updated.

| Check | Result |
| --- | --- |
| Movement | Walk, sprint, normalized diagonal speed, braking, jump and landing, wall blocking and sliding, arena bounds, and older snapshots passed. |
| Building and scoring | Wall, floor and ramp placement, rotation, height selection, support, climbing and walking onto a raised floor, reclaiming, harvesting, crystal pickups, paint tags and action deduplication passed. |
| Camera and graphics | Wall, floor and ramp occlusion, smooth recovery, pitch limits, full-turn continuity and guest snapshot smoothing passed. A rendered scene was inspected with both teams' pieces, a ramp and a raised floor. |
| Practice and shared engine | Build Battle menu entry, lobby practice, keyboard controls, drag and capture loss, restart, and initialization, stepping, drawing and scoring in shared live modes passed. |
| Private rooms | Two local browser clients created and joined a mocked room, synchronized host and guest building actions, acknowledged guest input, reconnected with saved facing and closed the room. |
| JavaScript and network | The final runs reported zero uncaught JavaScript errors and zero external fetches in the network-blocked harness. |

## Try Stage 1

Open `index.html` and choose **Play → Build Battle 3D**. Use WASD to move, Shift to sprint, Space to jump and the arrow keys or a drag on the canvas to look. Press 1, 2 or 3 to select a piece and E to place it.

## Remaining improvements

- Playtest longer sessions on a range of devices and browsers, especially dense builds where depth sorting can show overlap artifacts.
- Playtest the controls and camera feel on touchscreens and smaller displays.
- Validate private-room behavior with the real backend in a separate session. Stage 1 used a local mock and left the live database untouched.
