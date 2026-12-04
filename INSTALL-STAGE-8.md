# Pocket Arcade Stage 8 installation and rollback

## Choose a ZIP

- **Pocket-Arcade-Stage-8-Full.zip** is the complete standalone website. It ships with an empty `online-config.js`. Free Build, CPU Practice and other offline games work immediately.
- **Pocket-Arcade-Stage-8-Update.zip** contains every added and modified file since the pre-WebGL baseline `db2ccc8`, including the updated `index.html` and the private-room SQL. Extract it over a separate copy of that checkout or a later WebGL stage. Back up your target first. The update ZIP keeps the target copy’s `online-config.js`.
- Both ZIPs have `index.html` at the root. Keep the folder structure intact and serve the extracted folder over HTTP so the browser can load JavaScript modules.

## Test locally

1. Extract the full ZIP into a new folder. In a terminal, change to the folder containing `index.html`.
2. With Python installed, run this command from that folder.

   ```powershell
   py -m http.server 8008 --bind 127.0.0.1
   ```

   On macOS or Linux, use `python3` in place of `py`. If port 8008 is already in use, choose a different port in the command and URL.
3. Open **http://localhost:8008/** and select **Build Battle 3D** on **Play**. Try each arena in Free Build or CPU Practice.
4. For a controller, press one button with the game focused. Open **Settings → Controller → Test** to check axes, buttons and deadzones. The controller test in this release used simulated Gamepad API values.
5. To test a release separately from live services, use the empty config from the full ZIP or point a separate copy to the staging project below.

## Create an isolated GitHub review branch

1. In GitHub Desktop or Git, check out your existing `codex-build-battle-webgl` branch and create a new branch in the review repository. For the update ZIP, use a compatible checkout and apply the ZIP inside the cloned folder. For a fresh private review repository, copy the full ZIP contents into its cloned folder.
2. Review `git status` and the changed files. Keep your existing service configuration and staging configuration out of review commits unless you explicitly want to share the public staging URL and publishable key. Never commit a service-role key, secret key or database password.
3. Before any push, confirm that the target branch cannot trigger the live GitHub Pages source or a deployment workflow. Use a private review repository with Pages disabled if you are unsure.
4. If you choose to push, push the review branch and open a pull request for inspection. Continue using localhost for validation. Publishing or merging to a deployment branch is a separate, explicitly approved step. [GitHub branches](https://docs.github.com/en/desktop/making-changes-in-a-branch) · [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Set up a separate Supabase staging project

1. Create a new staging project with no production data. Use a separate local website copy and two independent browser profiles.
2. Enable anonymous sign-ins in the staging project. Keep access to trusted testers and configure appropriate rate limits. The current web client has no CAPTCHA UI. See the project’s [online setup notes](ONLINE-SETUP.md).
3. In the staging project’s SQL Editor, execute [backend/setup.sql](backend/setup.sql) for profiles and gifts, then [leaderboards.sql](leaderboards.sql) for the current leaderboard rules, including Parking Master. Finish with [backend/webgl-stage5.sql](backend/webgl-stage5.sql) for WebGL private rooms.
4. In the local staging website copy, set `online-config.js` to the staging project’s URL and its public publishable or legacy anon key.

   ```js
   window.ARCADE_ONLINE_CONFIG = {
     url: 'https://YOUR-STAGING-PROJECT.supabase.co',
     key: 'YOUR-STAGING-PUBLISHABLE-KEY'
   };
   ```

5. Start a loopback server for the staging copy, for example `py -m http.server 8009 --bind 127.0.0.1`. In both browser profiles, open **http://localhost:8009/** and select **Online → Create online profile**.
6. In both profiles, open **Live Arena → Build Battle 3D · Private WebGL rooms**. Create a room in one, join with its code in the other, then select **Ready** in both. Play from both seats, reconnect once with the original profile, finish a match, rematch and leave. For the staging economy check, use the admin setup step in [ONLINE-SETUP.md](ONLINE-SETUP.md) with a staging profile and confirm a regular profile cannot send gifts.
7. Verify ranked tables, the wallet and the gift inbox receive no WebGL match rewards. The WebGL table has RLS and revoked direct client grants. Only authenticated users can call its RPC, which checks membership and seats. The host browser still runs the match, so results stay casual. [Supabase database functions](https://supabase.com/docs/guides/database/functions) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

The existing classic Live Arena calls `arcade_live` and Multiplayer V2 calls `arcade_mp`. Their original SQL definitions are absent from this checkout. To exercise these services on fresh staging, obtain the matching definitions from your maintained backend source and install them on staging. WebGL rooms use their own RPC and can be tested with the SQL included here.

## Roll back

- **Full ZIP:** Stop its local server and reopen your previous website folder. Use distinct folder names and keep the previous local version until testing finishes.
- **Update ZIP:** Restore the backup folder taken before extracting. For a clean rollback with Git, keep your working branch and create a separate worktree at the previous Stage 7.5 commit. The command below leaves your current checkout in place.

  ```powershell
  git worktree add --detach ../pocket-arcade-stage-75 51a59ff
  ```

- **GitHub review branch:** Close the pull request and use the previous release branch when reviewing or serving locally.
- **Staging Supabase:** Repoint the test copy to an empty config to return to offline operation. You can retain the staging project for another test or retire it after exporting any test data you want to keep. Stage 8 uses the existing additive Stage 5 migration, so reverting the website requires no production SQL action.

[Stage 8 testing results and known issues](TEST-RESULTS-STAGE-8.md) · [Build Battle progress](PROGRESS.md)
