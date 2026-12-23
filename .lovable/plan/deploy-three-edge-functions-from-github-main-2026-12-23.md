# Deploy three edge functions from GitHub main

## Verification result

- GitHub `karrolcia/bin-there` currently has `main` at `6593ad9017f474cc3cb98069cd90e026ab14ddec` (`6593ad90`).
- This project's `main` and current HEAD are at `34189481543dfa41d75e726666fd06fc1c2dd7d4` (`3418948`, "Add PostHog analytics (EU cloud)").
- Commit `6593ad90` is not present in this project's repository, so this copy cannot be used for the requested deployment. The requested revision's use of `SUPABASE_SERVICE_ROLE_KEY` has therefore not been verified here.
- Nothing has been deployed or rewritten, and no migration or database change has been made.

## Sync required before deployment

1. In **Project settings → Git**, confirm that the project is connected to `karrolcia/bin-there` and that `main` is the synced branch.
2. Because this project has not received the existing GitHub commit, trigger a new notification by pushing another commit to `main` from an up-to-date local clone. An empty commit preserves the exact code:

   ```bash
   git switch main
   git pull origin main
   git commit --allow-empty -m "Trigger Lovable sync"
   git push origin main
   ```

   Reconnecting or selecting Re-check alone does not pull commits that Lovable missed.
3. Wait for the new commit to appear in this project. Approval of this plan does not authorize deploying the current older copy.

## Exact deployment steps after sync and approval

1. Verify that `6593ad90` is an ancestor of this project's current HEAD. If it is still absent, stop and deploy nothing.
2. Read the synced `track-bin-event` and `track-activity` source and confirm that both use `SUPABASE_SERVICE_ROLE_KEY`. If either does not, stop and deploy nothing; do not rewrite either function.
3. Deploy exactly these three functions and no others:
   - `track-bin-event`
   - `track-activity`
   - `get-user-stats`
4. Report the deployment result. Do not invoke the tracking functions, because that could write event data.

## Technical details

Use the deployment tool with this exact allowlist:

```json
{
  "function_names": [
    "track-bin-event",
    "track-activity",
    "get-user-stats"
  ]
}
```

No migrations, SQL queries, database changes, function rewrites, or deployments of other functions are included.
