# Pocket Arcade online setup

The online account uses the existing browser-bound Supabase session. Returning players can choose or change a username in **Online**. Their account UUID, profile permissions, gifts, scores and local saves carry over. Keep the browser’s site data to retain access to that account.

## Upgrade the existing Supabase project

1. Open the project’s **SQL Editor**. Review and run [backend/accounts-and-rooms.sql](backend/accounts-and-rooms.sql) as the project owner. The migration expects the existing Pocket Arcade profile, moderation, [Pirate Token sync](token-sync-fix.sql), turn-based, Live Arena and WebGL functions. It runs in a single transaction and can be rerun.
2. Deploy the updated site after the SQL succeeds. Keep the current URL and public publishable key in `online-config.js`. An existing deployment keeps its current anonymous sign-in settings.
3. Open **Online** from two separate browser profiles. Choose a username and an icon on each. Publish or refresh a score, change one username, and refresh the leaderboard again.
4. In **Multiplayer**, generate a friend invite from one browser. Redeem it in the other browser and accept the request in the first. Create a friends-only room, join it from the browser, ready up, and start it from the host seat. Try the manual room code with an invite-only room.
5. Use an existing admin account to look up a username or private player code and send a gift. Codes still work for players who haven't chosen usernames. Check the recipient’s inbox and Pirate Token status. Coins and cosmetics go to the local wallet and locker. Pirate Token gifts and Pirate Practice token rolls use the existing online profile.

Existing accounts without usernames appear as **Unnamed player** on historical score rows until they choose a name. Friend invites are single-use and expire after 24 hours. Friends-only rooms require accepted friendship for new guests, including when a room code is entered. Invite-only rooms appear for their participants and accept new guests through the private room code.

Run [tests/accounts-and-rooms.sql](tests/accounts-and-rooms.sql) after the migration on an isolated test database with the same existing schema. It rolls back its test rows. The older setup files document the original schema and can replace newer function definitions if rerun after the upgrade.

## Initial setup references

For the original functions and project configuration, see [backend/setup.sql](backend/setup.sql), [leaderboards.sql](leaderboards.sql), [backend/webgl-stage5.sql](backend/webgl-stage5.sql), and [the Stage 8 installation guide](INSTALL-STAGE-8.md). The current release upgrades the full Pocket Arcade backend. A fresh project also needs the existing classic room and moderation functions.

Site gameplay, local coins and local cosmetics remain browser-local. Keep Supabase service-role keys and passwords in private project settings. The browser only needs its public key.
