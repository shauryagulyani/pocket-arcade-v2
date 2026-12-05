POCKET ARCADE V7.0 · STAGE 9

Pocket Arcade is a static browser arcade with 23 games. Play single-player
without an account. Create an online profile to use friends, multiplayer,
leaderboards, online rewards and cloud save backups.

The existing GitHub Pages address and browser sign-in storage carry returning
players’ local progress and accounts forward. See RELEASE-STAGE-9.md for the
release base, Supabase migration order, verification, and rollback steps.

To run locally, serve this directory over HTTP and open index.html through the
server. Build Battle loads its WebGL modules on launch. Single-player can run
offline after the browser downloads the arcade assets.
