# Pocket Arcade V8.0 — The Ultimate Arcade Update

## Development preview

- Email-code account creation, sign-in and access recovery through Supabase Auth. Existing browser profiles can add a verified email from their current session.
- Device sign-out and browser wallet separation when switching online accounts.
- Versioned cloud backups and local files for four supported games, appearance, library preferences and Build Battle keyboard and controller bindings.
- Manual conflict resolution. A stale cloud write fails. Refresh to inspect the current backup, then restore it or confirm a replacement.

See [migration and Auth setup](DATABASE-MIGRATIONS-V8.md), [verification](TEST-RESULTS-V8.md) and [outstanding work](KNOWN-ISSUES-V8.md).

The draft also includes the account wallet and the first Stage 11 party increment. Read the migration, verification and rollback notes before connecting a staging project.

Mini Golf Courses includes 18 playable holes in three environments. The original Mini Golf remains in the library.
