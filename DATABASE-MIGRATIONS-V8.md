# V8.0 database migrations

## V7.0 repository inventory

| Source | Data |
| --- | --- |
| `backend/online-complete.sql`, `admin-moderation.sql` | Profiles, gifts, ranks, moderation log and Pirate Token controls |
| `backend/accounts-and-rooms.sql`, `backend/webgl-stage5.sql` | Usernames, invitations, friendships and room permissions |
| `backend/stage-9.2-friends.sql` | Social settings, blocks, operation limits and invited rooms |
| `backend/stage-9.3-progression.sql` | Reward records, profile styles and score validation |
| `backend/stage-9.4-shop.sql` | Server-verified Pirate Token cosmetic claims |
| `backend/stage-9.5-saves.sql` | Per-account cloud saves with revision checks |

Use a staging copy to verify existing schema and back up the production database before any approved rollout.
