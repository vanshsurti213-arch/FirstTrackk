// Cron-triggered worker. Deployed with verify_jwt = false because the caller is pg_cron, which has no user JWT;
// the function authenticates the caller itself with a shared secret held in Supabase Vault.
// meta.ts, ingest.ts, queue.ts and worker.ts here are GENERATED copies of /shared (run `npm run sync:edge`).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { fetchBusinessDiscovery } from './meta.ts'
import { runTick } from './worker.ts'
import { refreshTokenInfo } from './token.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  const { data: allowed } = await sb.rpc('check_cron_secret', { s: req.headers.get('x-cron-secret') ?? '' })
  if (allowed !== true) return json({ error: 'unauthorized' }, 401)

  const token = Deno.env.get('META_ACCESS_TOKEN')
  if (!token) return json({ error: 'META_ACCESS_TOKEN secret is not set' }, 500)

  try {
    const result = await runTick({ sb, fetchHandle: (handle) => fetchBusinessDiscovery(handle, { token }) })
    // At most every 6 hours: read the token's own expiry so the app can warn before it runs out.
    const tokenCheck = await refreshTokenInfo(sb, token)
    return json({ ...result, tokenCheck })
  } catch (e) {
    // Messages never contain the token: the Meta client redacts it, and it is not used anywhere else.
    return json({ error: (e as Error).message }, 500)
  }
})
