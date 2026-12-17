// GENERATED from /shared by scripts/sync-edge.ts. Do not edit here; edit /shared and run `npm run sync:edge`.
// Pure scheduling and quota rules for the fetch queue. No I/O, fully unit-tested.

export const SLOW_DOWN_PERCENT = 80 // spec: slow down near 80%
export const STOP_PERCENT = 95
export const DEFAULT_BUDGET_PER_HOUR = 200 // assumption until measured

export type Mode = 'stop' | 'priority_only' | 'normal'

export interface RateState {
  paused_until: string | null
  usage_percent: number | null
  usage_at: string | null
  budget_per_hour: number
}

export interface ModeDecision { mode: Mode; reason: string }

/**
 * stop: paused after a 429 / token error, or the hourly call budget is used up.
 * priority_only: at 80% of Meta's reported usage or of our own budget, only tier 0 and 1 creators run.
 * normal: everything due runs.
 */
export function decideMode(state: RateState, callsLastHour: number, now: Date): ModeDecision {
  if (state.paused_until && new Date(state.paused_until).getTime() > now.getTime()) {
    return { mode: 'stop', reason: `paused until ${state.paused_until}` }
  }
  if (callsLastHour >= state.budget_per_hour) {
    return { mode: 'stop', reason: `hourly budget used (${callsLastHour}/${state.budget_per_hour})` }
  }
  // Meta's usage figure is a rolling window, so a reading older than an hour is stale and ignored.
  const fresh = state.usage_percent !== null && state.usage_at !== null && now.getTime() - new Date(state.usage_at).getTime() < 3_600_000
  const usage = fresh ? (state.usage_percent as number) : null
  if (usage !== null && usage >= STOP_PERCENT) return { mode: 'stop', reason: `Meta usage ${usage}%` }
  if (usage !== null && usage >= SLOW_DOWN_PERCENT) return { mode: 'priority_only', reason: `Meta usage ${usage}%` }
  if (callsLastHour >= state.budget_per_hour * 0.8) return { mode: 'priority_only', reason: `budget ${callsLastHour}/${state.budget_per_hour}` }
  return { mode: 'normal', reason: 'ok' }
}

/** Seconds to pause after the nth consecutive rate limit: at least what Meta asked for, doubling from 1 minute, max 1 hour. */
export function backoffSeconds(consecutive: number, retryAfterSec: number | null): number {
  const n = Math.max(1, consecutive)
  return Math.max(retryAfterSec ?? 0, Math.min(3600, 60 * 2 ** (n - 1)))
}

export type Outcome = 'ok' | 'unreadable' | 'transient' | 'unknown'

/** Minutes until a creator is due again. Tier 1 uses the workspace refresh frequency (default 60). */
export function nextDelayMinutes(outcome: Outcome, tier: number, refreshMinutes: number): number {
  if (outcome === 'unreadable') return 24 * 60
  if (outcome === 'transient' || outcome === 'unknown') return 15
  if (tier <= 1) return refreshMinutes
  if (tier === 2) return Math.max(refreshMinutes * 3, 180)
  return Math.max(refreshMinutes * 6, 360) // inactive: every 6h or slower
}
