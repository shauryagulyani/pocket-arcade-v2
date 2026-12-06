# V8.0 rollback

The known V7.0 revision is on `backup/pre-stage-10`. If a future approved release needs a frontend rollback, revert the release on the deployment branch through the normal review process. Retain the Stage 10 preferences table and Auth users so their data can be used again after recovery. V7 can continue reading game saves through its original RPC. Export a backup of preferences before any decision to remove the new table.

For a frontend-only rollback, V7 reads the original browser storage key. On a device where several accounts have signed in under V8, export supported progress for the relevant account before rolling back. The original storage key and V8 account-scoped keys are retained.

If the V8 save endpoint must be disabled after an approved rollout, revoke execute on `public.arcade_v8_save(text,jsonb,integer)` from `authenticated`. Existing game save rows and confirmed Auth identities can remain in place. After verification, the migration can re-enable the endpoint.

For an account-wallet incident, revoke authenticated execution of `public.arcade_v8_wallet(text,text,text)` to stop player wallet writes and retain the ledger, entitlement records and equipment. If coin credits also need to stop, disable `v8_capture_coin_gift` on `public.arcade_gifts` and record the pause interval. Disable spending before pausing credits. After repairing the issue, reconcile gifts issued during the interval before reopening the API. Existing balance entries remain available to V8 after recovery. Rolling back to the V7 UI temporarily hides account coins and account purchases.

To pause parties, revoke authenticated execution of `public.arcade_v8_party(text,uuid,boolean,text)`. Keep the party tables and Stage 9 rooms. Existing ordinary room and friend RPCs continue to operate. The block trigger can remain enabled so blocking continues to remove shared party membership during recovery.

To pause Arcade Origins, revoke authenticated execution of `public.arcade_v8_season(text,text,integer)`. Keep claim rows, wallet entries and gift records to preserve rewards. Reapplying the migration restores the endpoint and leaves the initial start date in place.

To pause report submission and review, revoke authenticated execution of `public.arcade_v8_report(text,uuid,jsonb)`. Retain the report and status-audit tables. Reapplying the migration re-enables the function without resetting report statuses.
