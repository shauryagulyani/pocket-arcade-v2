# Pocket Arcade V8.0 — The Ultimate Arcade Update

## Draft preview

| Area | Available in this draft |
| --- | --- |
| Accounts and saves | Supabase email-code account creation, sign-in and recovery. Verified email linking retains the existing Auth ID. Account-scoped browser storage, device sign-out, revisioned backups, local save files and Build Battle control backups. |
| Wallet | Opt-in account coins, server-verified purchases, gifted cosmetics, Pirate Token claims and synced account equipment. Existing device coins stay spendable on the device that earned them. |
| Parties | Four-player groups, invitations, readiness, leadership and private lobby handoff for two-player Chess, Hoops Shootout, Live Pong and Build Battle 3D. |
| Games | Added Mini Golf Courses, Speed Trials, Rocket Arena and Block World. The original six-hole Mini Golf has a power-scale control. All 23 V7 game entries remain available. |
| Progression | Arcade Origins has 50 free levels with verified Season XP, account coins and a cross-device season locker for banners, frames, titles, badges and themes. |
| Owner dashboard | Private bug reporting and owner triage, legacy wallet reviews, club reports, and scheduled homepage announcements with preview and version history. |
| App and inputs | Installable PWA, app icons, offline download controls, player-approved updates, standard gamepad shell navigation, measured frame timing and graphics presets for Speed Trials and Block World. |
| Creative | A single-hole golf workshop with import/export, history, practice previews and private snapshot sharing with friends. Local golf shot replays can be watched, saved and deleted. |

[Preview screenshots](docs/v8-preview/README.md) · [Roadmap](ROADMAP-V8.md) · [Checklist](DEVELOPMENT-CHECKLIST-V8.md) · [Known issues](KNOWN-ISSUES-V8.md)

## Test and deployment boundaries

- GitHub Pages publishes the root of `stage-8.1-ramp-hotfix`. GitHub Pages has built PR #10’s merge `19deedc79cfd88442667191c3fcdeae6beece2ed`. New development continues on the existing release branch for isolated review.
- Offline review can use a private local static server. Set `window.ARCADE_ONLINE_CONFIG = {};` in an isolated copy to disable all hosted requests. Serve the repository root over localhost HTTP or HTTPS.
- Hosted online review needs a separate Supabase project or branch with the matching V7 schema and isolated users. Apply the numbered V8 scripts in order. Configure Auth email-code templates and use a staging URL and public key. See [migrations](DATABASE-MIGRATIONS-V8.md).
- The implemented features work with static frontend hosting and Supabase Auth and Postgres. No paid infrastructure was activated. A hosted staging project, additional quotas, Auth email delivery, file storage for future screenshots or dedicated game relay hosting can carry costs. Review plan limits and approve any billable service separately.
- Complete the open [test gates](TEST-RESULTS-V8.md), including native browser and device checks, hosted migration and email delivery, and the remaining gameplay and privacy tests before release approval. Keep the [rollback steps](ROLLBACK-V8.md) available.

This is an incremental development draft. Stage readiness and outstanding items are recorded in the checklist.
