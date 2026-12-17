# Deploy (Vercel)

1. Import the GitHub repo in Vercel. Framework: Vite. Build `npm run build`, output `dist`. `vercel.json` handles SPA routing and headers.
2. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optional `VITE_CONTACT_EMAIL`. Nothing secret.
3. Supabase, Authentication, URL Configuration: set Site URL to the Vercel domain and add `https://<domain>/**` to redirect URLs (invites and password resets use `/reset-password`).
4. If the domain is not the current Supabase project URL, update the `connect-src` in `vercel.json`.
5. Enable leaked-password protection in Supabase Auth.
6. Confirm the Supabase `META_ACCESS_TOKEN` secret is the long-lived token (Settings page shows expiry).
