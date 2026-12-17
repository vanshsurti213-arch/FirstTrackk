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
- [ ] **Paste `SUPABASE_SERVICE_ROLE_KEY` into `.env` yourself** (file exists, value empty). Used only by `npm run test:rls`.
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
- [ ] **Blocked: `npm run test:rls` and browser check not yet run.** They need your Supabase project and keys.

## Later phases
2 Fetch script · 3 Creators and snapshots · 4 Campaigns · 5 Queue and cron · 6 Dashboard and posts · 7 Payouts · 8 Alerts · 9 Brand Viewer and share link · 10 Landing, security review, deploy. Also: Meta requirements list and System User plan.
