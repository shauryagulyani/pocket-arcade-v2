# V8.0 known issues and work remaining

- Stage 10 is an initial increment. Browser-local coins and local cosmetic purchases remain available on the original device. Account wallets begin at zero and accept new server-issued credits after activation. The owner can post a one-time credit supported by trusted records. Device-only amounts and purchases without evidence remain on the original device. Restoring a theme requires its existing entitlement.
- Cloud backup and restore are explicit actions. Account-owned equipment syncs through the account wallet. Device-only equipment, achievements and maps are outside the backup format. Existing server progression and entitlements retain their current storage paths.
- Browser-bound accounts need their original authenticated session to link an email. Recovering a legacy identity with only a username is unsupported.
- Each stage has open tasks listed in the [development checklist](DEVELOPMENT-CHECKLIST-V8.md). The current draft is intended for isolated review.

- The party panel supports four members. Chess, Hoops Shootout, Live Pong and Build Battle 3D launch through the existing invite-only two-seat rooms. The leader and guest must be friends. Quick Play is available for Hoops Shootout and the Moto Rush challenge. Private Hoops Shootout supports configurable rounds and timing. Turn-based challenges and Hoops Shootout support rematches. Hoops Shootout and Moto Rush challenges have an invitation-only live scoreboard for spectators. Real-time spectator views, broader custom rules and rematches, clubs, recent players and friend activity remain pending.
- Mini Golf Courses is playable offline with device-local personal bests. Four-player turn-based golf, online ranks, course sharing and the other six Stage 12 expansions remain pending.
- Arcade Origins uses daily bonuses and eligible Stage 9 achievements as XP sources. Weekly quests, game mastery, new cosmetic categories and advanced profile settings remain pending. The first track has no deadline.
- The Owner dashboard contains bug-report review and status updates. Attachment uploads, player administration, granular roles, shop and game editors, events, announcements and analytics remain pending.
- App installation depends on the browser and device. Offline downloads cover the bundled games. Full per-game remapping, graphics presets and per-game download management are pending.
- The Workshop edits a single golf hole. Map drafts and versions live on the current device. Friends’ maps, online sharing, editors for other engines, other replay formats and ghost racing remain pending.
- The draft uses the V7 navigation foundation. A desktop sidebar, mobile bottom navigation, and the full homepage and profile layout remain pending.
- The Cloud preview runs with hosted requests disabled. Local online UI checks used a separate SQL test bridge. A private hosted preview URL depends on an owner-only HTTP portal for port 3000.
