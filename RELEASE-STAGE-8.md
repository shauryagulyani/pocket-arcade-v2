# Build Battle Stage 8 GitHub Pages release

## Release and rollback

- Repository: [shauryagulyani/pocket-arcade-v2](https://github.com/shauryagulyani/pocket-arcade-v2). The verified Pages deployment uses `shauryagulyani-patch-1` at `42c3f2003d4beafa36ad3d4f6dacfe9346b235f8`. The release branch is `stage-8-release` and the pull request should target `shauryagulyani-patch-1`.
- The release starts from the published commit and adds the local Stage 8 WebGL modules, vendored Three.js, and both launch paths. It retains the live game scripts, Parking Master, stylesheet and script versions for the existing games, and public Supabase configuration.
- Wait for approval before merging. A merge to `shauryagulyani-patch-1` will publish through Pages. To roll back a merged release, open a revert pull request targeting the same Pages branch. The pre-release commits are also in the verified local bare mirror. The WebGL SQL is additive, so rolling back the website does not require removing tables or accounts. [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Local verification

The release was served at [http://localhost:8018/pocket-arcade-v2/](http://localhost:8018/pocket-arcade-v2/) to exercise the GitHub Pages project subpath. The server used an empty browser config outside the simulated online tests.

- Chrome opened and exited all 23 registered games on the Pages-based release, including Parking Master and Build Battle. This is a library smoke test.
- Edge checked all three arenas, the practice ramp, fullscreen, settings, custom keybinds and saved cosmetics. Chrome verified simulated controller gameplay, remapping, reconnect, accessibility, and controller-only restart.
- Chrome passed site and Live Arena entry, account creation, private-room join, movement, building, editing, scores, reconnect and rematches using two profiles with intercepted Supabase HTTP and local PostgreSQL. Chrome also tested the profile error messages and reuse of the saved anonymous identity after an RPC failure.
- Classic Live Arena, Multiplayer V2, accounts, gifting, ratings and wallet browser checks used fixtures. Local PostgreSQL verified the SQL install order and reruns, admin-only gifting, weekly and all-time leaderboard RPCs including Parking Master, denial of direct table access and separation of Build Battle from ranked rewards.
- Physical controllers and hosted Supabase match play still require verification.

## Verify the online profile failure

The live Pages URL loaded successfully, and its public URL and browser key matched the local copy. The Supabase Auth settings endpoint accepted that key and reported that anonymous sign-ins and general signup are enabled. No production signup or authenticated RPC was attempted.

1. Open the project's existing **Supabase Dashboard → Authentication**. Confirm **Allow new users to sign up** and **Allow anonymous sign-ins** are enabled. The public settings check returned enabled for both. Review **Bot and Abuse Protection → CAPTCHA** and keep any configured CAPTCHA protection. If Auth logs show `captcha_failed`, the site needs the corresponding frontend CAPTCHA integration before anonymous sign-up can work. [Supabase Auth configuration](https://supabase.com/docs/guides/auth/general-configuration) · [CAPTCHA setup](https://supabase.com/docs/guides/auth/auth-captcha)
2. Open **Logs → Auth** in the dashboard and check the latest failing `/signup` entry. If Auth returned an access token, look at **API** logs for `/rpc/arcade_profile` and `/rpc/arcade_inbox`. A successful signup followed by a missing-function or permission error is an account SQL issue. Keep existing browser storage so the current anonymous identity can reconnect. [Supabase Auth error codes](https://supabase.com/docs/guides/auth/debugging/error-codes)
3. In **SQL Editor → New query**, run [backend/check-stage-8.sql](backend/check-stage-8.sql). This read-only check reports function presence, execute grants, table RLS and direct client privileges. Existing functions should allow only the authenticated client role, and the tables should show RLS on with direct client access off. If an existing function or policy differs, review it before any change. This check does not need a service key in the browser.

## SQL installation order after approval

Use a separate Supabase project for the first installation. In **SQL Editor → New query**, use one script at a time in the order below. For the existing live project, run only the missing layer after reviewing the audit results, taking a database backup and obtaining approval.

1. [backend/setup.sql](backend/setup.sql) creates profiles, gifts, and their authenticated RPCs. For an existing account setup, keep the live definitions and existing admin assignments.
2. [leaderboards.sql](leaderboards.sql) installs weekly and all-time leaderboards, including Parking Master. The older convenience file `backend/online-complete.sql` does not include the newer Parking Master rules.
3. [backend/webgl-stage5.sql](backend/webgl-stage5.sql) creates the separate WebGL room table and RPC. Keep existing classic `arcade_live` and `arcade_mp` functions. Their definitions are absent from this repository. Casual WebGL matches do not award ranked points, coins, or Pirate Tokens.
4. Run the read-only check again. In a separate local website copy, set the staging project URL and **public publishable key** from **Settings → API Keys** in `online-config.js`. Keep production configuration and all server secret keys out of this test copy. [Supabase API keys](https://supabase.com/docs/guides/api/api-keys)
5. Serve the staging copy on localhost. Use two independent browser profiles, create two online profiles, then use **Live Arena → Build Battle 3D · Private WebGL rooms**. Create a room, join with the code, ready up, build and edit from both seats, and reconnect. Test the existing gifts and leaderboards on staging before approving the live SQL and Pages release.
