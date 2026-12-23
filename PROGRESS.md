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

## Phase 5: Queue and cron
- [x] Migrations 0005 to 0007 (applied via MCP): queue columns on creators, `creator_queue` view (tiers), `meta_rate_state` (app-wide Meta quota, service role only), `request_refresh` and `request_refresh_workspace` (10 minute cooldown), `queue_status`, Vault secret and `check_cron_secret`. pg_cron and pg_net enabled.
- [x] Tiers: 0 manual refresh, 1 posted in last 48h or trial pending (under 1,000 views, last 7 days) or never fetched, 2 in an active campaign, 3 everyone else. Re-fetch every 60 min (workspace setting), 3 h, 6 h; unreadable rechecked daily; transient failures retried after 15 min.
- [x] Quota: budget 200 calls/hour (assumption, stored in `meta_rate_state.budget_per_hour`), slows to tier 0 and 1 at 80% of Meta's `x-app-usage` or of our own budget, stops at 95% or when the budget is spent. A page counts as a call.
- [x] 429: the tick stops, pauses with backoff (at least Meta's Retry-After or 10 min, doubling from 1 min, max 1 h), keeps the creator due, never marks it Unreadable, and the next tick after the pause resumes by itself. Token errors pause 30 min and set `token_status = error` (shown in the app).
- [x] `shared/queue.ts` (rules, 8 unit tests) and `shared/worker.ts` (one tick). Edge Function `worker-tick` is deployed (verify_jwt off, authenticates callers with a Vault secret; a call without the secret returns 401, confirmed).
- [x] App: top-bar Refresh (workspace, queued with a cooldown message), per-creator refresh, queue status line on Creators (waiting, calls this hour, Meta usage, paused-until, token error).
- [x] Edge copies in `supabase/functions/worker-tick/` are generated by `npm run sync:edge`; a unit test fails if they drift from `shared/`. Deployed version 2 matches `shared/`.
- [x] **Check passed: `npm run test:queue`, 16 of 16** (fake Meta, own state row id 2, scoped to throwaway workspaces, everything deleted after): a simulated 429 on the 2nd creator stops the tick and saves a pause; the next tick one minute later makes zero calls; a tick after the pause resumes, fetches the creators that were still due, clears the pause and resets the backoff counter. Also: backoff grows with repeated 429s and caps at 1 h; a token error pauses and never marks Unreadable; priority order is manual, then posted in 48h, then active campaign, then inactive; at 80% usage only tier 0 and 1 run; an exhausted budget makes no calls; cooldowns, permissions and browser access to internal state are enforced.
- [x] The test caught a real bug: a 100% usage reading taken during a 429 kept the queue stopped for up to an hour after the pause ended. Fixed (the reading is cleared when a pause starts) and redeployed.
- [ ] **Cron is NOT scheduled yet.** You must first set the `META_ACCESS_TOKEN` Edge Function secret in the Supabase dashboard (Edge Functions, Secrets). Then I run `supabase/cron/schedule-worker.sql` (every 5 minutes). A short-lived Graph Explorer token will expire within hours and the app will then show "Meta rejected the access token". Converting to a long-lived token first is advised.

## Phase 6: Dashboard, creators, posts, leaderboard
- [x] Migration 0008: `reel_metrics`, `creator_stats` views; `workspace_overview`, `views_over_time`, `posts_per_day` functions; format keyword columns in `workspace_settings`.
- [x] `shared/metrics.ts` (status, badges 10k/1L/10L, eligibility, consistency, format suggestion) with unit tests.
- [x] Dashboard (KPIs, 4 charts, latest posts), top-bar date range (7/30/90, IST), Creators stats table, Creator profile, Posts (filters, drawer, bulk tagging, suggestions), Leaderboard.
- [x] `npm run test:metrics` 14/14: figures match a manual sum from the database.
- Decision: format is tagged per post, never per creator. Caption keywords only *suggest*; a person confirms. The campaign-creator format is now just a default ("Varies per post").
- Not done / notes: top-bar global search not wired; Posts payout column shows "—" until phase 7; screens not clicked through in a browser by me.

## Phase 7: Payouts and CSV
- [x] Migration 0009: `payouts` (approved -> paid, views/amount/bonus frozen by trigger, server stamps approver and time, refuses untagged/removed/unassigned posts and trial posts under the threshold, refuses if live views differ from what the user saw); `creator_payment_details` (no table access; Admin-only RPCs; PAN and bank encrypted with a Vault key; UPI/GST/PAN formats validated).
- [x] `shared/payout.ts`: `calcPayout` (per format, fixed, CPM with BigInt, creator override, bonus = highest tier only, trial from the threshold inclusive), `summarizeByCreator`. Unit tests include 999 / 1,000 / 1,001 views.
- [x] Payouts tab in each campaign and a Payments page: pending / approved / paid, bulk approve, mark paid, withdraw approval (not once paid), manual TDS, invoice status, per-creator totals (approved and paid posts only), CSV export (formula-injection safe; Admin export also has UPI and GST, never PAN or bank).
- [x] `npm run test:payouts` 13/13.
- Decisions: bonus tier applies per post by that post's views. A creator's pay rate override replaces the per-video rate (per format and fixed). Format is only required in the per-format model. Deleting a campaign cascades and removes its payouts (even paid): worth blocking before launch.
- Notes: creator profile Earnings still shows a placeholder; the Posts page eligibility pill still asks for a format under fixed/CPM; not clicked through in a browser by me.
- New: `npm run token:extend` (short-lived to ~60 day Meta token; needs META_APP_ID and META_APP_SECRET in `.env`; never prints the token).

## Correction after phase 7: warm-up posts vs trial reels
- "Trial" was wrongly tied to the 1,000-view rule. Now: a creator's **first 2 posts in a campaign** are their **warm-up posts**; each must reach the campaign threshold (default 1,000, inclusive) before it can be approved, then pays the warm-up rate. Computed from posting order (view `warmup_status`, migration 0010), not tagged by hand. The DB approval trigger enforces it.
- A **trial reel** (not on the profile grid) is just a label (`reels.is_trial`, shown as "On grid / Trial (not on grid)"). It no longer affects payouts or "Needs review" (that is now only an untagged format).
- "Trial Pending" creator status and the dashboard KPI now mean: a warm-up post is under the threshold and under 7 days old. The fetch queue uses the same rule.
- Assumption: warm-up is counted per creator per campaign (their first 2 posts assigned to that campaign).
- **Auto-marking trial reels is NOT built.** Business Discovery probably returns only grid posts, so a non-grid reel may never be visible. `npm run probe:grid -- <handle>` tests whether Meta accepts `is_shared_to_feed` once the token is refreshed. Until then trial reels are tagged by hand (bulk tagging on Posts).

## Token and cron (done)
- Long-lived Meta token set in `.env` and the Supabase Edge Function secret by the user. `worker-tick` tested by hand: HTTP 200, 5 real creators fetched ok (usage ~13%). Cron `worker-tick` scheduled every 5 minutes (job 1).
- `probe:grid`: Meta rejects `is_shared_to_feed` through Business Discovery (error 100). Non-grid reels cannot be detected automatically; they are tagged by hand.
- Leftover fake test users from an interrupted queue test were removed from the hosted DB.

## Phase 8: Alerts and token monitoring
- [x] Migrations 0011-0013: `alerts` (unique per workspace + dedupe key, so no repeats; clients can only set `read_at`), `generate_alerts()` run by pg_cron every 5 minutes (service role only), token columns on `meta_rate_state`, `no_post_days` setting, faster `reel_metrics` warm-up flag.
- [x] Alert types: new post (not on a creator's first import), viral spike (workspace threshold, once per post), warm-up post passed threshold, warm-up under threshold after 48h, creator silent for N days in an active campaign, account unreadable, token expiring (14/7/3/1 days, expired; whichever of token or data access ends first), token rejected.
- [x] Token monitoring: `worker-tick` (deployed v6) reads the token's own expiry with `debug_token` at most every 6 hours (no app secret needed) and stores it. Settings shows it. The token is never shown.
- [x] UI: bell with unread count, Alerts page (mark all read for Admin/Manager), Dashboard alerts card, Settings page (Meta connection, API health and queue, refresh frequency, viral threshold, no-post days, notification placeholders).
- [x] `npm run test:alerts` 15 checks; shared `token.ts` unit-tested.
- Not built: email, WhatsApp and Slack delivery (needs a provider; shown as placeholders). The unreadable alert fires once per creator.
- Found by monitoring: the Supabase `META_ACCESS_TOKEN` secret expired at 22:00 UTC on 17 Dec 2026 (the old short-lived token), unlike the long-lived one in `.env`. It must be replaced by the user.

## Phase 9: Brand Viewer access and share link
- [x] Migration 0014. Brand Viewers and share-link visitors never read tables: they get one read-only **campaign report** (totals, creators, posts, 30-day views chart) from security-definer functions. It holds no payouts, payment details, notes, formats or other campaigns.
- [x] `campaign_access` (which Brand Viewer sees which campaign; only users who are Brand Viewers can be assigned). A Brand Viewer can no longer read the team list or workspace settings.
- [x] `share_links`: token shown once, only its SHA-256 hash is stored; 1 to 90 days; revoke at once; max 20 active per campaign; view count and last opened; unknown, revoked and expired tokens all answer the same (nothing).
- [x] A workspace always keeps at least one Admin (database trigger).
- [x] Team page (invite by email through the `invite-member` Edge Function using Supabase's built-in invite; change role; remove), campaign Sharing tab (links, Brand Viewer access), Brand Viewer screens (only Campaigns), public `/share/:token` page (no login, noindex).
- [x] `npm run test:brand` (24 checks).
- Notes: a new invitee's empty personal workspace is removed so they land in the invited one. Supabase's built-in email has a low hourly limit. A deleted campaign deletes its links. Public links need the SPA fallback rewrite on Vercel in phase 10.
- Not tested for real: an actual invite email (it would email a real address).

## Later phases
2 Fetch script · 3 Creators and snapshots · 4 Campaigns · 5 Queue and cron · 6 Dashboard and posts · 7 Payouts · 8 Alerts · 9 Brand Viewer and share link · 10 Landing, security review, deploy. Also: Meta requirements list and System User plan.


## Phase 10: landing, legal, security, deploy prep (DONE)
- Renamed to FirstTrackk. New landing page (only `public/logo.png` as imagery, CSS product preview labeled as illustration).
- Draft /privacy, /terms, /data-deletion (owner review needed, set `VITE_CONTACT_EMAIL`).
- `vercel.json` (SPA rewrite, CSP and security headers). Docs: `docs/SECURITY.md`, `docs/META.md`, `docs/DEPLOY.md`.
- User actions: enable leaked-password protection, confirm Supabase META_ACCESS_TOKEN is the long-lived one, review legal text.

## Invite-only access (DONE)
- Migration 0015: `access_requests` (waitlist), `platform_admins`, trigger `a_enforce_invite_only` on auth.users, RPCs `join_waitlist` (public), `decide_access` (platform admin). `invite-member` v2 auto-approves invitees.
- UI: /waitlist, Google button on Login and Signup, Access requests page for the platform admin. `npm run test:access`.
- Test scripts now pre-approve their throwaway emails. These tables are platform-level, so they have no workspace_id by design.
- User action: set up the Google provider (steps in docs/DEPLOY.md).

## Product tidy-up (DONE)
- Removed: warm-up posts (migration 0016 empties `warmup_status`; tests updated), TDS column and CSV field, the "views gained 24h/7d" tiles, and the workspace switcher (only the role badge remains).
- Added: day-by-day posting calendar (date on each tile), a per-creator dashboard inside each campaign (click a handle on the Creators tab), "Retry unreadable" (migration 0017, `retry_unreadable`), and mobile fixes (compact header, menu backdrop, smaller paddings).
- Test scripts now delete their throwaway access approvals.
- Creator status (Active/Paused/Dropped, Admin and Manager only, table `creator_stage`, migration 0018), remove-creator button (blocked while the creator has payouts), "Views gained, 24h" tile back (7d stays removed).
- Campaign totals keep counting assigned posts after a creator goes inactive or leaves the campaign; new "Creators by status" card on the campaign overview.
- Refresh: top bar is now 'Refresh all'; each campaign has 'Refresh campaign' that queues only its creators (migration 0019, 10 min cooldown per campaign).

## Dashboard v2 (reference-inspired)
- Migration 0020: `dashboard_summary` and `views_over_time_filtered` (filters: campaign, creator, format, grid/trial).
- Dashboard: Filter drawer, one KPI card (videos, views, likes, comments, engagement, comment rate, avg views, 24h gain), Daily Views Aggregate with Daily/Total toggle, sortable Top posts, post detail drawer. Leaderboard gains a Posts column.
- Not built: tier badges, attribution overlays, per-day CSV, velocity strip (Meta gives no shares/saves/downloads; Instagram only).
