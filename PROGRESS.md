# Progress

## Decisions
- Hosted Supabase only, no local Docker. Migrations in `supabase/migrations/`, applied by pasting into the SQL editor.
- UI: Tailwind v4 + shadcn-style components, TanStack Query, React Router, Recharts, Inter.
- **Brand changed from dark green to cobalt blue `#0B3BB5` on cream grid paper, matching the logo (`public/logo.png`).** Tokens in `src/index.css`.
- Viral spike threshold and refresh frequency live in `workspace_settings` (one row per workspace); Alerts and Settings both read it.
- Open signup: each new user gets their own workspace as Admin (DB trigger, ignores user-supplied metadata).
- Extra workspaces are created only via the `create_workspace` RPC. There is no direct INSERT policy on workspaces.
- Invites by email use Supabase's built-in email for now; Resend if rate-limited. Invite flow itself is built with the Team screen (not phase 1).
- Meta token: short-lived now; convert to long-lived, then System User token. Token expiry alert in phase 8.
- Vercel and Git remote: held until phase 10.

## What you must do by hand
- [x] Hosted Supabase project exists (ref hwtcpbpmdtvhakojqmaj).
- [x] `.env.local` created with the project URL and publishable key (public, safe in the browser).
- [x] Service role key added to `.env` by you.
- [x] Migrations 0001 and 0002 applied via the Supabase MCP (done by Claude).
- [ ] Supabase dashboard, Auth, URL configuration: add `http://localhost:5173` as Site URL and redirect URL (for password reset).
- [ ] For quick local testing, you may turn off "Confirm email" in Auth providers. Turn it back on before real use.

## Phase 1: Auth, workspaces, RLS
- [x] Scaffold (Vite, React, TS, Tailwind, lint, vitest)
- [x] Migration: profiles, workspaces, team_members, workspace_settings, helper functions, signup trigger, RLS
- [x] Login, signup, forgot/reset password, route guard
- [x] App shell: sidebar, top bar, workspace switcher
- [x] `scripts/rls-test.ts` (cross-workspace isolation, role limits, anon access)
- [x] typecheck, lint, unit tests, build pass
- [x] `npm run test:rls`: 12 of 12 checks passed against the hosted project; test data cleaned up (0 leftover rows).

## Phase 2: Fetch script for one handle
- [x] `shared/meta.ts`: Business Discovery client (pure TS, reusable in Edge Functions), error classification, usage-header parsing, retry with backoff, token redaction
- [x] `npm run fetch -- <handle>` prints a table in IST; missing values show "—"
- [x] 15 unit tests (429 and token errors are never `unreadable`; 5xx retried then `transient`; token never in output)
- [x] Live run on @studyingwmanu: 50 posts, all fields returned, `media_product_type` = REELS (works, as the spec asked to test)
- [ ] **Your check: compare 3 to 5 reels' views in the output with the Instagram grid.**

### Findings (API vs spec)
- `Authorization: Bearer` header works for Graph calls, so the token never goes in a URL.
- A nonexistent or non-business handle returns Meta code 110, subcode 2207013, "Invalid user id". Only that is classed `unreadable`. A private account probably returns the same, which has not been tested. Treat the exact private/personal codes as unconfirmed until seen.
- `x-app-usage` reads about 12% after only a few calls, so the 200/hour assumption needs measuring in phase 5, not trusting.
- 69 posts exist and one call returns 50. Older posts need pagination (not built, matters for phase 3 and the 2-miss archive rule).
- Reel views are for the creator's whole grid item (can include paid and cross-posted views), as the product copy says.

## Phase 3: Creators, import, snapshots, pagination
- [x] Migration 0003 (applied via MCP): creators, reels, reel_snapshots, creator_snapshots, fetch_logs. RLS on all. Brand Viewer excluded until phase 9.
- [x] Snapshots append-only: trigger rejects UPDATE and direct DELETE (cascade deletes still work); browsers have SELECT only.
- [x] Column grants: browsers can only add a handle, edit notes, delete a creator and tag reels (format, is_trial). Metrics, status and snapshots are written by the service role only.
- [x] Pagination in `shared/meta.ts` (default 2 pages = 100 posts, `maxPages` configurable). Reports `complete` and `oldestPostedAt`; stops near 80% quota; keeps page 1 if page 2 fails.
- [x] `shared/ingest.ts`: upserts reels (user tags never overwritten, null metrics keep last value), appends snapshots, 2-miss archive rule limited to the fetched window, Unreadable only on account-level errors.
- [x] `shared/handles.ts`: paste or CSV parsing (header detection, @, URLs, dedupe, invalid report).
- [x] Creators page: add by handle, paste or CSV import with preview, table, empty state, skeleton, "—" for missing, IST.
- [x] `npm run test:ingest` (real Meta + hosted DB): all 10 checks passed, including 2 runs = 2 snapshots per reel, no duplicate reels, 2-miss archive keeps last views, tags survive, rate-limit and token errors do not mark Unreadable, append-only enforced.
- [x] `npm run test:rls` extended to the new tables: 19 checks passed.
- [ ] **Your check in the browser:** see below.
- Not built yet (by design): the Refresh button, queue and cron are phase 5. Until then, data is pulled by `npm run ingest`.

### Findings (API vs docs)
- Business Discovery pagination returns `paging.cursors.after` but **no `paging.next` link**. The cursor alone signals another page. Verified live: 69 posts took 2 pages.
- Cost: `npm run ingest` fetches 2 calls per creator with more than 50 posts, so quota use is per page, not per creator.

## Phase 4: Campaigns and reel assignment
- [x] Migration 0004 (applied via MCP): campaigns, payout_rules (1:1, defaults 300/500/300 after 1,000 views, all in paise), campaign_creators (own format, cohort, pay rate), campaign_reels (assigned/excluded), `campaign_stats` totals view. RLS on all; composite keys stop links across workspaces.
- [x] Totals = sum of last-known views of reels **assigned** to that campaign, computed in the database (`campaign_stats`) and by the same rule in the UI. Null views are skipped; nothing known gives "—", not 0.
- [x] Campaigns list (status pills, views and posts progress bars), create/edit form (dates, targets, payout model, rates in rupees converted to paise, bonus tiers), detail with Overview, Creators, Posts, Leaderboard, Payouts (placeholder for phase 7), CSV export.
- [x] Reel assignment: suggestions by the campaign's creators within the date range (IST days, end date inclusive). Nothing counts until assigned. Remove = "excluded" so it is not suggested again. Needs-review filter for untagged format or trial.
- [x] Bulk-add handles inside a campaign (adds to the workspace too), and add existing creators.
- [x] CSV export is protected against formula injection (`shared/csv.ts`, tested).
- [x] `npm run test:campaigns`: 17 of 17 passed against the hosted DB, including the manual-sum check: 1,000 + 2,500 + 40,000 + 123 = 43,623 over 5 posts, and the total moving by exactly +500 when a reel's views change.
- [x] Unit tests: 44 pass. `npm run test:rls`: 19 pass.
- [ ] **Your check in the browser:** see the message. I have not clicked through the new screens myself.

### Decisions to confirm
- Archived (removed) reels still count toward campaign views, since their last views are kept. Say if you want them excluded.
- Brand Viewer sees no campaign data yet (phase 9).
- The Posts tab loads up to 1,000 reels per campaign. Fine for now; paging comes with the Posts screen in phase 6.
- Payout bonus tiers apply on top of any model (highest tier only). Payout calculation itself is phase 7.

## Later phases
2 Fetch script · 3 Creators and snapshots · 4 Campaigns · 5 Queue and cron · 6 Dashboard and posts · 7 Payouts · 8 Alerts · 9 Brand Viewer and share link · 10 Landing, security review, deploy. Also: Meta requirements list and System User plan.
