# FirstFrame Creator Tracker: build spec

> Saved verbatim from the original brief. Decisions that changed it are in PROGRESS.md ("Decisions").
> Note: UI accent was changed from dark green to the cobalt blue of the FirstFrame logo (see PROGRESS.md).

## How we work
1. Read this whole file, inspect the repo, reply with a plan and open questions. No code until approved. (Done)
2. Spec lives in `docs/SPEC.md`. `CLAUDE.md` stays short.
3. `PROGRESS.md`: checklist per phase, done, blocked, decisions, what the user must do by hand.
4. One phase at a time. After each: typecheck, lint, tests, commit, update PROGRESS.md, say how to verify in the browser, then stop.
5. No mock data in production code paths. Seed data goes in a separate seed script.
6. If the API behaves differently from this spec, say so. Do not work around it silently.

## Product
A dashboard where Indian D2C brands, agencies and creator managers track creators, posts, views, campaign progress and payouts. Users need no technical knowledge.

## Stack
React + TypeScript, Supabase (Postgres, Auth, RLS, Edge Functions, cron), Vercel.

## Meta setup (done)
- App: FirstFrame Creator Tracker, ID 1443364484545261 (unpublished)
- Facebook Page ID: 1433524409853937
- Instagram @_firstframe, business account ID 17841446200596671
- Permissions working: pages_show_list, business_management, instagram_basic, instagram_manage_insights, pages_read_engagement, public_profile
- Business Discovery verified on @studyingwmanu; view counts matched the grid

```
GET https://graph.facebook.com/v27.0/17841446200596671
  ?fields=business_discovery.username(HANDLE){username,followers_count,media_count,
    media.limit(50){id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,view_count}}
```
`media_product_type` is new here: test that it returns before relying on it.

## Hard rules
- The token lives only in server secrets. Never in frontend, logs, errors, Git or chat.
- Every table has a workspace_id and RLS. Test that one workspace cannot read another, and that a Brand Viewer sees only assigned campaigns.
- Snapshots are append-only.
- A missing value is null and shown as "—", never 0.
- An unreadable account (private, personal, renamed, deleted) is marked Unreadable. A rate limit or token error must NOT mark it Unreadable.
- A vanished reel is marked `archived_or_removed` only after 2 successful fetches miss it, and only if it should be inside the fetched window. Keep its last views.
- Money is stored in paise as integers. Dates display in IST.

## Rate limits (design around this first)
- Assume a budget of 200 calls/hour until measured. Read Meta's usage headers, slow down near 80%, stop on 429, back off and retry.
- 1,000 creators cannot all refresh hourly on that budget. Use a priority queue:
  - posted in last 48h, or trial pending: most often
  - other active-campaign creators: next
  - inactive: every 6h or slower
- Show "last updated" on every creator and figure.
- Manual refresh goes into the same queue, with a cooldown.

## Data model
users, workspaces, team_members, campaigns, creators, campaign_creators, reels (unique by workspace + IG media id), reel_snapshots, creator_snapshots, payout_rules, payouts, alerts, fetch_logs.

Each campaign_creator has its own format, cohort and pay rate.

## Metric definitions
- Views/hour: change between the last two snapshots ÷ hours between them.
- 24h delta: latest views minus the snapshot nearest 24h ago. Show "—" if none exists.
- Campaign views: only reels assigned to that campaign (auto-suggest by date range, user can add or remove).

## Format and trial tagging
Format (Reaction, Talking Head) and Trial Reel are tagged by the user. Do not infer trial status from the API unless a documented field exists. Untagged reels appear in a "Needs review" queue.

## Payouts
- Defaults, editable per campaign: Reaction ₹300, Talking Head ₹500, Trial ₹300 once it passes 1,000 views.
- Also support fixed per video, CPM and bonus tiers (highest tier only, not stacked).
- Flow: Pending → Approved → Paid. Only approved videos count. Freeze views and amount at approval.
- Fields: UPI ID, bank account, PAN, GST, TDS (entered manually), invoice status. Encrypt PAN and bank details and limit them to Admin.
- CSV export, protected against formula injection.

## Screens
Public: landing (hero, features, how it works, pricing placeholder), login, signup, forgot password.

App: left sidebar; top bar with workspace switcher, search, date range, refresh and profile.

- **Dashboard:** total campaigns, creators, posts, views; views 24h and 7d; active creators today; trial reels pending. Charts: views over time, posts per day, top creators, campaign comparison. Latest posts feed and alerts.
- **Campaigns:** create form (name, brand, Instagram, dates, target views and posts, payout model, pay and format rules); list with status (Draft, Active, Paused, Ended) and progress bar; detail with overview, leaderboard, posts, payouts, bulk-add handles, CSV export.
- **Creators:** add by handle, CSV import, assign; table with followers, media count, posts, total and average views, best reel, last post, status (Active, Inactive, Unreadable, Trial Pending); profile with growth charts, reels, posting calendar, earnings, notes.
- **Posts:** feed with filters (campaign, creator, date, format, min views, trial/grid, status); shows caption, views, likes, comments, views/hour, 24h delta, eligibility and payout status; detail drawer with view history.
- **Leaderboard:** creators by total views, average, growth, consistency; reels by views, views/hour, likes, comments; 10k, 1L and 10L badges.
- **Payments:** rules, payout table (approved videos, views, earned, bonus, TDS, payable, status), export.
- **Team:** email invites; Admin, Manager, Viewer, Brand Viewer (read only, assigned campaigns).
- **Settings:** workspace name, Meta connection, account ID, token expiry, API health, queue and quota usage, refresh frequency, notifications (email; WhatsApp and Slack as placeholders).

## Alerts
New post, viral spike (configurable threshold), trial crossed 1,000, trial under 1,000 after 48h, creator did not post, account unreadable, token expiring. Do not repeat the same alert.

## UI
Original FirstFrame design using familiar tracker layouts. (Original palette: white, light grey, dark green. Now: cream and white, cobalt blue from the logo.) Rounded cards, soft shadows, status pills, sticky filters, numbers first. Mobile responsive. Loading skeletons, and empty states with a clear action (Add Creator, Create Campaign, Import Handles).

## Say this in the product
- Only public Creator or Business accounts can be tracked without their login.
- No reach, saves, shares, watch time or demographics.
- Views can include paid views, and combined Instagram and Facebook views for crossposted videos.

## Phases (each done only when its check passes)
1. Auth, workspaces, RLS. *Check: two workspaces cannot see each other.*
2. Fetch script for one handle, with error handling. *Check: views match the Instagram grid.*
3. Creator add and bulk import, snapshots. *Check: two runs give two snapshots and no duplicate reels.*
4. Campaign CRUD and reel assignment. *Check: totals match a manual sum.*
5. Queue and cron. *Check: a simulated 429 pauses and resumes.*
6. Dashboard, creators, posts, leaderboard. *Check: figures match the database.*
7. Payouts and CSV. *Check: tests for 999, 1,000 and 1,001 views.*
8. Alerts and token monitoring.
9. Brand Viewer access and share link (expiring, revocable).
10. Landing page, security review, deploy.

## Before outside customers use it
List what Meta requires (Advanced Access, App Review, Business Verification, privacy policy, data deletion) for our exact setup, checked against current Meta docs. Plan the move to a System User token. Later, optional: creator-authorised Instagram Insights.
