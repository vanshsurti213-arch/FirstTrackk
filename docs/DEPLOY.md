# Deploy (Vercel)

1. Import the GitHub repo in Vercel. Framework: Vite. Build `npm run build`, output `dist`. `vercel.json` handles SPA routing and headers.
2. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optional `VITE_CONTACT_EMAIL`. Nothing secret.
3. Supabase, Authentication, URL Configuration: set Site URL to the Vercel domain and add `https://<domain>/**` to redirect URLs (invites and password resets use `/reset-password`).
4. If the domain is not the current Supabase project URL, update the `connect-src` in `vercel.json`.
5. Enable leaked-password protection in Supabase Auth.
6. Confirm the Supabase `META_ACCESS_TOKEN` secret is the long-lived token (Settings page shows expiry).

## Invite-only access and Google sign-in
- Sign-ups are blocked in the database unless the email is approved (`access_requests`, migration 0015). The owner approves people in the app under **Access requests**. Inviting someone from Team approves them automatically.
- Owner account: `firstframecreators@gmail.com` is the platform admin. Use that same Google account to sign in with Google so it links to the existing account.
- Google setup (by hand, never paste the secret in chat):
  1. Google Cloud Console, APIs and Services, OAuth consent screen: set app name FirstTrackk and your support email. Publish it, or add testers.
  2. Credentials, Create OAuth client ID, type Web application. Authorized redirect URI: `https://hwtcpbpmdtvhakojqmaj.supabase.co/auth/v1/callback`.
  3. Supabase, Authentication, Sign In / Providers, Google: turn on, paste Client ID and Client secret, save.
  4. Supabase, Authentication, URL Configuration: Site URL and redirect URLs must include the app address and `/login` (use `https://<domain>/**`).
