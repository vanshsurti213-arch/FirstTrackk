// GENERATED from /shared by scripts/sync-edge.ts. Do not edit here; edit /shared and run `npm run sync:edge`.
// Meta token health. The token checks itself with Graph API debug_token (no app secret needed), at most every 6 hours.
// The token is sent in a header and never logged or returned.
import type { SupabaseClient } from '@supabase/supabase-js'
import { GRAPH_VERSION } from './meta.ts'

export interface TokenInfo {
  valid: boolean
  /** null = the token does not expire (System User tokens). */
  expiresAt: string | null
  dataAccessExpiresAt: string | null
  scopes: string[]
}

export type TokenCheck = { ok: true; info: TokenInfo } | { ok: false; message: string }

export const TOKEN_CHECK_EVERY_MS = 6 * 3_600_000

const iso = (sec: unknown): string | null => (typeof sec === 'number' && sec > 0 ? new Date(sec * 1000).toISOString() : null)

export async function checkToken(token: string, fetchImpl: typeof fetch = fetch): Promise<TokenCheck> {
  try {
    const res = await fetchImpl(`https://graph.facebook.com/${GRAPH_VERSION}/debug_token?input_token=${encodeURIComponent(token)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const body = (await res.json()) as { data?: Record<string, unknown>; error?: { message?: string } }
    if (body.data) {
      const d = body.data
      return {
        ok: true,
        info: {
          valid: d.is_valid === true,
          expiresAt: iso(d.expires_at),
          dataAccessExpiresAt: iso(d.data_access_expires_at),
          scopes: Array.isArray(d.scopes) ? (d.scopes as string[]) : [],
        },
      }
    }
    return { ok: false, message: String(body.error?.message ?? `HTTP ${res.status}`).split(token).join('[token]') }
  } catch (e) {
    return { ok: false, message: String((e as Error).message).split(token).join('[token]') }
  }
}

/** Alert stage for a number of days left: the smallest threshold reached, or null when it is far away. */
export function tokenStage(daysLeft: number): 'expired' | '1' | '3' | '7' | '14' | null {
  if (daysLeft <= 0) return 'expired'
  if (daysLeft <= 1) return '1'
  if (daysLeft <= 3) return '3'
  if (daysLeft <= 7) return '7'
  if (daysLeft <= 14) return '14'
  return null
}

/** Refreshes meta_rate_state with the token's expiry if the last check is older than 6 hours. Never throws. */
export async function refreshTokenInfo(sb: SupabaseClient, token: string, now: Date = new Date(), fetchImpl: typeof fetch = fetch): Promise<'checked' | 'fresh' | 'failed'> {
  try {
    const { data } = await sb.from('meta_rate_state').select('token_checked_at').eq('id', 1).single()
    const last = data?.token_checked_at ? new Date(data.token_checked_at as string).getTime() : 0
    if (now.getTime() - last < TOKEN_CHECK_EVERY_MS) return 'fresh'
    const r = await checkToken(token, fetchImpl)
    if (!r.ok) return 'failed'
    await sb.from('meta_rate_state').update({
      token_checked_at: now.toISOString(), token_valid: r.info.valid, token_expires_at: r.info.expiresAt,
      data_access_expires_at: r.info.dataAccessExpiresAt, token_scopes: r.info.scopes,
    }).eq('id', 1)
    return 'checked'
  } catch {
    return 'failed'
  }
}
