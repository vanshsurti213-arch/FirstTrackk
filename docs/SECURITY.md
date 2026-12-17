# FirstTrackk security review (phase 10)

## Checked
- `npm audit --omit=dev`: 0 vulnerabilities.
- No JWT, Meta token (`EAA...`) or `sb_secret_` pattern in tracked files or git history. Only `.env.example` is tracked among env files.
- Built bundle contains no token or key. The Settings page mentions the secret *name* `META_ACCESS_TOKEN` only.
- RLS is on every public table, with workspace_id scoping through `is_member()` / `has_role()`. Tested by `npm run test:rls`, `test:brand` and the other DB tests.
- Snapshots are append-only. Approved and paid payouts are frozen by triggers.
- Payment details are encrypted with a Vault key and only Admin RPCs can read them.
- Share links store only a hash of the token (256-bit random) and can expire or be revoked.

## Edge Functions
- `worker-tick`: `verify_jwt=false` by design. It is called by pg_cron with an `x-cron-secret` header checked in the database. Never log that secret.
- `invite-member`: `verify_jwt=true`, and the caller must be an Admin.

## Known notes and actions
1. Anonymous RPC `shared_campaign_report` is open to anyone holding a valid token. Tokens are unguessable but there is no rate limit. Revoke links you no longer need.
2. `rls_auto_enable` is a Supabase-provided function that is anon-executable (flagged by advisors, pre-existing).
3. **Your action:** enable "Leaked password protection" in Supabase Auth settings.
4. Deleting a campaign cascades to its campaign links. Check payouts before deleting a campaign with paid payouts and export the CSV first. Consider blocking this in a later change.
5. Vercel env vars must only be `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and optionally `VITE_CONTACT_EMAIL`. Never the service role key or Meta token.
6. CSP, HSTS, frame and referrer headers are set in `vercel.json`.
