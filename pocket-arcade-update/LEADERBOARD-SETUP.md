# Pocket Arcade V6 – Scores & Maze update

Upload the contents of this patch to the same repository root, replacing the files with matching names. Keep existing `online-config.js`, other games and backend/setup.sql. This patch assumes V5 or V5.1 is already installed. It contains only changed/new files. It does not reset existing local saves. After GitHub Pages deploys, reload the page.

Click Scores in the navigation. The last played game is preselected. Pick any game, Weekly or All time. Personal records work without online configuration; existing personal bests appear under All time. Weekly tracking starts when this update is installed, Monday 00:00 UTC reset. For win counters and old Pirate Token Grind, weekly counts are new activity this week. For the two collection games, the weekly score is the highest collection size reached during a recorded collection action that week, not necessarily new items. Moto Rush ranks endless scores; games with multiple courses rank by their existing score metric across courses. Maze records are fastest whole seconds on random layouts. All rankings are casual, with no rewards or prizes for publishing.

## Online leaderboard

1. If online mode is not configured, follow your existing ONLINE-SETUP.md and run backend/setup.sql first.
2. In your own Supabase SQL Editor, paste and run the entire new backend/leaderboards.sql. Do not replace the original setup.sql or expose private keys. This migration adds a scores table and two restricted functions; existing profiles/gifts remain intact.
3. Each player opens Online and creates or reconnects their profile. On Scores, select a game and period, then click Publish my record to share that period's personal best. Click Refresh rankings to see the top 50. Weekly and all-time publishing are separate, optional actions. Only generated aliases are displayed, not gift codes, real names or player IDs. Players with a connected profile can view rankings. Local progress stays local.
4. Scores are client-reported and can be altered by players. There is no anti-cheat or live multiplayer. Weekly ranking uses the server's UTC week; local tracking uses the device clock. No sensitive info is collected by the score feature. Keep online access to a trusted group and follow the existing backend setup guidance.

## Maze Escape

An original native JS adaptation of the supplied Scratch project named “maze game by dragon32q1”. Includes a procedural maze, timed completion, arrow/WASD and directional buttons, 25 virtual coins for solving it. Scratch's full graphics, joystick, colour and tile size menus are not reproduced. No external dependencies or original Scratch assets included.
