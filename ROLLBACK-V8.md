# V8.0 rollback

The known V7.0 revision is on `backup/pre-stage-10`. If a future approved release needs a frontend rollback, revert the release on the deployment branch through the normal review process. Retain the Stage 10 preferences table and Auth users so their data can be used again after recovery. V7 can continue reading game saves through its original RPC. Export a backup of preferences before any decision to remove the new table.

For a frontend-only rollback, V7 reads the original browser storage key. On a device where several accounts have signed in under V8, export supported progress for the relevant account before rolling back. The original storage key and V8 account-scoped keys are retained.

If the V8 save endpoint must be disabled after an approved rollout, revoke execute on `public.arcade_v8_save(text,jsonb,integer)` from `authenticated`. Existing game save rows and confirmed Auth identities can remain in place. After verification, the migration can re-enable the endpoint.
