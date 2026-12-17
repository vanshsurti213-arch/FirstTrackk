// Turns the short-lived Meta token in .env into a long-lived one (about 60 days) and rewrites .env in place.
// The token and app secret are never printed. Needs META_APP_ID, META_APP_SECRET and META_ACCESS_TOKEN in .env.
import { readFileSync, writeFileSync } from 'node:fs'
import { GRAPH_VERSION } from '../shared/meta'

const { META_APP_ID: appId, META_APP_SECRET: secret, META_ACCESS_TOKEN: token } = process.env
if (!appId || !secret || !token) throw new Error('Set META_APP_ID, META_APP_SECRET and META_ACCESS_TOKEN in .env first.')
const base = `https://graph.facebook.com/${GRAPH_VERSION}`

async function post(path: string, body: Record<string, string>) {
  const res = await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
  const j = (await res.json()) as { error?: { message?: string; code?: number }; [k: string]: unknown }
  if (!res.ok || j.error) throw new Error(`Meta said no (code ${j.error?.code ?? res.status}): ${String(j.error?.message ?? 'unknown').replaceAll(token!, '[token]').replaceAll(secret!, '[secret]')}`)
  return j
}

const out = (await post('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: appId, client_secret: secret, fb_exchange_token: token })) as { access_token?: string }
if (!out.access_token) throw new Error('Meta returned no token.')

// Show only the expiry. The app token goes in a header, the user token in the body.
const dbg = await fetch(`${base}/debug_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${appId}|${secret}` }, body: new URLSearchParams({ input_token: out.access_token }) })
const info = ((await dbg.json()) as { data?: { expires_at?: number; data_access_expires_at?: number; is_valid?: boolean; scopes?: string[] } }).data

const file = readFileSync('.env', 'utf8')
if (!/^META_ACCESS_TOKEN=.*$/m.test(file)) throw new Error('.env has no META_ACCESS_TOKEN line.')
writeFileSync('.env', file.replace(/^META_ACCESS_TOKEN=.*$/m, () => `META_ACCESS_TOKEN=${out.access_token}`))

const fmt = (s?: number) => (s ? new Date(s * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'does not expire')
console.log('Long-lived token saved to .env (not printed).')
console.log(`Valid: ${info?.is_valid ?? 'unknown'}   Expires: ${fmt(info?.expires_at)}   Data access expires: ${fmt(info?.data_access_expires_at)}`)
console.log('Next: paste the same token into the Supabase Edge Function secret META_ACCESS_TOKEN yourself (dashboard).')
