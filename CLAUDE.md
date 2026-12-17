# FirstTrackk (creator tracker)

Full spec: `docs/SPEC.md`. Status and decisions: `PROGRESS.md`. Read both before working.

## Stack
React + TS (Vite), Tailwind v4 + shadcn-style components, TanStack Query, React Router, Recharts, Supabase (hosted, no local Docker), Vercel (deploy in phase 10).

## Commands
`npm run dev` · `npm run typecheck` · `npm run lint` · `npm test` · `npm run test:rls` · `npm run test:ingest` (real Meta + hosted Supabase) · `npm run ingest` · `npm run fetch -- <handle>`. Hosted-DB commands need .env.local + .env.

Shared server/browser-safe code lives in `shared/`. Migrations are applied through the Supabase MCP and also saved in `supabase/migrations/`.

## Rules
- Never put, print or log the Meta token or service role key. Server secrets only. Never ask the user to paste keys in chat.
- Every table: workspace_id + RLS. Snapshots append-only. Money in paise (integers). Show IST.
- Missing value = null, rendered "—", never 0.
- No mock data in production paths; seeds live in `scripts/seed*`.
- One phase at a time: typecheck, lint, tests, commit, update PROGRESS.md, give browser verify steps, stop.
- If Meta's API differs from spec, tell the user.
- Theme: cobalt blue from logo (`public/logo.png`), cream grid background, Inter. Tokens in `src/index.css`.
