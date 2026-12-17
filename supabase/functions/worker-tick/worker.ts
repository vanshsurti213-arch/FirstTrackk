// GENERATED from /shared by scripts/sync-edge.ts. Do not edit here; edit /shared and run `npm run sync:edge`.
// One tick of the fetch queue. Called by a cron-triggered Edge Function (and by tests with a fake fetcher).
// Picks due creators by priority, respects the quota, pauses on 429 / token errors, resumes by itself.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FetchResult } from './meta.ts'
import { ingestCreator } from './ingest.ts'
import { backoffSeconds, decideMode, nextDelayMinutes, type Mode, type Outcome, type RateState } from './queue.ts'

export interface TickDeps {
  sb: SupabaseClient
  fetchHandle: (handle: string) => Promise<FetchResult>
  now?: () => Date
  batchSize?: number
  /** Row of meta_rate_state to use. 1 is the live app-wide row; tests use their own row. */
  stateId?: number
  /** Only process these workspaces. Used by tests so a fake fetcher can never touch real creators. */
  workspaceIds?: string[]
}

export interface TickResult {
  outcome: 'paused' | 'idle' | 'ran'
  mode: Mode
  reason: string
  processed: number
  ok: number
  failed: number
  pausedUntil: string | null
  stoppedBecause: string | null
}

interface StateRow extends RateState {
  consecutive_rate_limits: number
  token_status: 'unknown' | 'ok' | 'error'
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}

export async function runTick(deps: TickDeps): Promise<TickResult> {
  const { sb } = deps
  const clock = deps.now ?? (() => new Date())
  const start = clock()
  const stateId = deps.stateId ?? 1

  const state = must(await sb.from('meta_rate_state').select('*').eq('id', stateId).single(), 'load rate state') as StateRow
  let calls = Number(must(await sb.rpc('meta_calls_last_hour'), 'count calls'))
  let usage = state.usage_percent
  let usageAt = state.usage_at
  let consecutive = state.consecutive_rate_limits
  let tokenStatus = state.token_status
  let pausedUntil: string | null = state.paused_until
  let tokenErrorAt: string | null = null

  const decide = () => decideMode({ paused_until: pausedUntil, usage_percent: usage, usage_at: usageAt, budget_per_hour: state.budget_per_hour }, calls, clock())
  const finish = async (r: TickResult, extra: Record<string, unknown> = {}) => {
    must(await sb.from('meta_rate_state').update({
      usage_percent: usage, usage_at: usageAt, paused_until: pausedUntil, consecutive_rate_limits: consecutive, token_status: tokenStatus,
      last_tick_at: start.toISOString(), last_tick_summary: { outcome: r.outcome, mode: r.mode, reason: r.reason, processed: r.processed, ok: r.ok, failed: r.failed, stoppedBecause: r.stoppedBecause },
      ...extra,
    }).eq('id', stateId), 'save rate state')
    return r
  }
  const result = (p: Partial<TickResult>): TickResult => ({
    outcome: 'ran', mode: 'normal', reason: 'ok', processed: 0, ok: 0, failed: 0, pausedUntil: null, stoppedBecause: null, ...p,
  })

  let decision = decide()
  if (decision.mode === 'stop') {
    return finish(result({ outcome: 'paused', mode: 'stop', reason: decision.reason, pausedUntil }))
  }

  let dueQuery = sb.from('creator_queue')
    .select('id, workspace_id, ig_handle, tier, refresh_minutes')
    .or(`next_fetch_at.is.null,next_fetch_at.lte.${start.toISOString()}`)
  if (deps.workspaceIds) dueQuery = dueQuery.in('workspace_id', deps.workspaceIds)
  const due = must(
    await dueQuery
      .order('tier', { ascending: true })
      .order('next_fetch_at', { ascending: true, nullsFirst: true })
      .limit(deps.batchSize ?? 25),
    'load due creators',
  ) as { id: string; workspace_id: string; ig_handle: string; tier: number; refresh_minutes: number }[]

  if (due.length === 0) return finish(result({ outcome: 'idle', reason: 'nothing due' }))

  let processed = 0, okCount = 0, failed = 0
  let stoppedBecause: string | null = null

  for (const c of due) {
    decision = decide()
    if (decision.mode === 'stop') { stoppedBecause = decision.reason; break }
    if (decision.mode === 'priority_only' && c.tier > 1) { stoppedBecause = `slowing down (${decision.reason}): lower tiers wait`; break }

    const res = await deps.fetchHandle(c.ig_handle)
    const at = clock()
    await ingestCreator(sb, c, res, at)
    processed++
    calls += res.ok ? Math.max(res.pages, 1) : 1
    if (res.usage.maxPercent !== null) { usage = res.usage.maxPercent; usageAt = at.toISOString() }

    let outcome: Outcome
    let rateLimited = false
    if (res.ok) {
      okCount++; outcome = 'ok'; tokenStatus = 'ok'
      if (res.partialError?.kind === 'rate_limited') rateLimited = true
      else consecutive = 0
    } else {
      failed++
      if (res.kind === 'rate_limited') { rateLimited = true; outcome = 'transient' }
      else if (res.kind === 'token_error') {
        tokenStatus = 'error'; tokenErrorAt = at.toISOString()
        pausedUntil = new Date(at.getTime() + 30 * 60_000).toISOString() // do not hammer with a bad token
        stoppedBecause = 'token error: fix the token'
        break // creator stays due and is NOT marked unreadable (ingestCreator enforces that)
      } else outcome = res.kind === 'unreadable' ? 'unreadable' : res.kind === 'transient' ? 'transient' : 'unknown'
    }

    if (!(!res.ok && res.kind === 'rate_limited')) {
      // Schedule the next fetch from the creator's natural tier (manual priority clears once attempted).
      const q = must(await sb.from('creator_queue').select('tier, refresh_minutes').eq('id', c.id).single(), 'reload tier') as { tier: number; refresh_minutes: number }
      const mins = nextDelayMinutes(outcome!, q.tier, q.refresh_minutes)
      must(await sb.from('creators').update({ next_fetch_at: new Date(at.getTime() + mins * 60_000).toISOString(), priority_tier: q.tier }).eq('id', c.id), 'schedule next fetch')
    }

    if (rateLimited) {
      consecutive += 1
      // The pause governs now. A 100% reading taken while throttled must not keep the queue stopped after the pause ends.
      usage = null; usageAt = null
      const retry = res.ok ? 600 : res.retryAfterSec
      pausedUntil = new Date(at.getTime() + backoffSeconds(consecutive, retry) * 1000).toISOString()
      stoppedBecause = `rate limited: paused until ${pausedUntil}`
      break // remaining creators, and the limited one, stay due and resume after the pause
    }
  }

  if (!stoppedBecause) pausedUntil = pausedUntil && new Date(pausedUntil) > clock() ? pausedUntil : null
  return finish(
    result({ outcome: 'ran', mode: decision.mode, reason: decision.reason, processed, ok: okCount, failed, pausedUntil: pausedUntil && new Date(pausedUntil) > clock() ? pausedUntil : null, stoppedBecause }),
    tokenErrorAt ? { token_error_at: tokenErrorAt } : {},
  )
}
