# Build Battle WebGL private rooms

## Serve the Stage 5 checkout locally

1. Check out `codex-build-battle-webgl` at Stage 5.
2. With the local development server running, open **http://localhost:8005/**. To start your own static server, run `py -m http.server 8005 --bind 127.0.0.1` from the folder containing `index.html` if Python is installed. Any loopback static server that serves JavaScript modules works.
3. Open **Play → Build Battle 3D**. Free Build and CPU Practice work with the static site alone.

## Configure a separate Supabase project for online testing

1. Use a Supabase test project you control. Set up Pocket Arcade’s browser-bound accounts using [ONLINE-SETUP.md](../ONLINE-SETUP.md). Leave any real project configuration alone.
2. In the test project's SQL editor, run [webgl-stage5.sql](webgl-stage5.sql) once. It adds just the WebGL room table and RPC. Do not run it against the live database as part of the Stage 5 playtest.
3. In a local test copy, point `online-config.js` at the test project using its **public publishable or anon key**. Keep secret and service-role keys out of the browser and repository.
4. Open the site in two separate browser profiles. In each profile, go to **Online → Create online profile**.
5. Open **Live Arena → Build Battle 3D · Private WebGL rooms** in both profiles. Create a room in one and share its code privately. Enter the code in the other profile, then both players select **Ready**.
6. To reconnect, return to **Online 1v1** in the same profile or enter the original room code. Use **Room → Leave match** to close the room for both players. Keep the host tab active during the match.

The room table has RLS enabled and no direct client grants. The authenticated RPC checks membership, seats, input bounds and packet shape. The host browser applies game rules, so outcomes remain casual and separate from ranked rewards. The migration was exercised on local PostgreSQL with simulated Supabase auth and transport. A hosted Supabase connection still needs a test-project playtest. [Supabase database function permissions](https://supabase.com/docs/guides/database/functions#function-privileges)
