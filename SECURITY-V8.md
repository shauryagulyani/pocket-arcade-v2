# V8.0 security

The read-only hosted baseline audit found RLS enabled on all 18 Pocket Arcade tables. The two browser roles have no direct select, insert, update or delete grants on them. Online operations use existing account and feature RPCs. This inventory does not establish coverage for each permission boundary.

Existing profiles link through an authenticated Supabase Auth email update. Confirmation checks the returned user ID before replacing the browser session. Username and player code play no part in linking or recovery. Auth verifies codes, applies project email limits and revokes the refresh session on device sign-out.

The Stage 10 save RPC resolves identity from `auth.uid()`, checks account status and restricts its search path. It delegates game validation and revision checking to the existing V7 save RPC. Backups grant no wallet funds, token status, scores, roles or ownership. Build Battle code and button values go through the existing input settings validators when restored.

Before release, verify email abuse controls, authenticated room and Realtime access, reward authority, moderation boundaries and Auth settings in isolated hosted staging. Current browser tokens use existing local storage. Assess CSP and reduce client-side script exposure before approving wider public account rollout.

Account wallet credits originate from existing server gift inserts after activation. The ledger uses a unique gift ID for credits and a unique player/item pair for purchase debits. The account row serialises concurrent spending. No wallet endpoint accepts a client-supplied price, change amount, owner ID or new entitlement. Store and ledger tables have RLS enabled and no grants to browser roles.

Party membership and invitations are private. Each player has at most one active membership, and a transaction lock protects the roster cap and leadership updates. Blocks remove the blocking player from a shared party and invalidate matching invitations. Match seat assignment still uses the existing friendship, block and room-invitation checks.

Arcade Origins uses existing verified reward rows for qualifying XP. Claim records have a unique player, season and tier key. The server reads reward quantities from the track and records each claim and gift in the same transaction.

Bug reports are rate limited and visible to their authors and existing owners. The endpoint stores a coarse screen category only when submitted. It collects no browser logs, tokens, screenshot files or exact location. Owner status changes require a reason and append a row to the private audit table.

The Workshop accepts only the versioned golf JSON format with an exact 16 × 10 grid, a bounded title and description and enumerated tiles. It tests tee-to-cup connectivity and rejects extra keys. A custom map plays outside the personal-best and reward flows. Replay playback renders captured golf positions without altering live simulation or progression.

Legacy device coins and items have no trusted purchase ledger. Credits require the existing server-owned owner role, a recorded reason and an open account wallet. Each account can receive one credit, and identical retries are idempotent. Owner evidence is private. The recipient can view a receipt without the evidence field.

Quick Play matches fresh tickets for the same game and queue type. Its reservation names the two authorised seats. Blocks are checked during matching, seating and match updates. The ready deadline is enforced in Postgres. Players see a compatible queue count and their own assignment.

Spectating requires current consent from both players and an invitation to an accepted host friend. The viewer receives a scoreboard with no room code or move data. Blocking or withdrawing consent removes access.

Friend activity is private by default. Each activity category requires opt-in. The feed checks accepted friendships and current blocks, includes up to 14 days of eligible events and publishes no opponent identity from a private match. Recent player entries are available only to the account that played the match.

Clubs have private rosters, an invitation-only join flow and a 20-member cap. Staff permissions are scoped to the club. Blocking a member removes the blocking player from their shared club. Club reports go to the existing site owner, and reviewing a report records the actor and time.
