// Pure display rules for metrics, shared by the UI and tests. The numbers themselves come from SQL views.

export const TRIAL_THRESHOLD_VIEWS = 1000
export const INACTIVE_AFTER_DAYS = 14

export type CreatorStatus = 'pending' | 'unreadable' | 'trial_pending' | 'active' | 'inactive'

export function creatorStatus(c: {
  account_status: 'pending' | 'readable' | 'unreadable'
  trial_pending: boolean
  last_post_at: string | null
}, now: Date = new Date()): CreatorStatus {
  if (c.account_status === 'unreadable') return 'unreadable'
  if (c.account_status === 'pending') return 'pending'
  if (c.trial_pending) return 'trial_pending'
  if (c.last_post_at && now.getTime() - new Date(c.last_post_at).getTime() <= INACTIVE_AFTER_DAYS * 86_400_000) return 'active'
  return 'inactive'
}

export type Badge = '10L' | '1L' | '10k'

/** 10k, 1L (1 lakh = 100,000) and 10L (10 lakh = 1,000,000) milestones. Null views earn no badge. */
export function badgeFor(views: number | null | undefined): Badge | null {
  if (views === null || views === undefined) return null
  if (views >= 1_000_000) return '10L'
  if (views >= 100_000) return '1L'
  if (views >= 10_000) return '10k'
  return null
}

export type Eligibility = 'needs_review' | 'warmup_pending' | 'eligible' | 'removed'

/**
 * Whether a post can be approved for payout (the approval itself is on the Payments screen).
 * A warm-up post (creator's first 2 in a campaign) is eligible only from the threshold, inclusive.
 * An untagged format needs review first.
 */
export function eligibility(r: {
  format: 'reaction' | 'talking_head' | null
  latest_views: number | null
  status: 'active' | 'archived_or_removed'
  warmup: boolean
  warmup_threshold: number | null
}): Eligibility {
  if (r.status === 'archived_or_removed') return 'removed'
  if (r.warmup && (r.latest_views ?? 0) < (r.warmup_threshold ?? TRIAL_THRESHOLD_VIEWS)) return 'warmup_pending'
  return r.format === null ? 'needs_review' : 'eligible'
}

export function consistencyPct(activeDays30: number | null): number | null {
  return activeDays30 === null ? null : Math.round((Math.min(activeDays30, 30) / 30) * 100)
}

export type SuggestedFormat = 'reaction' | 'talking_head'

function matches(caption: string, keyword: string): boolean {
  const k = keyword.trim().toLowerCase()
  if (!k) return false
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // "#reaction" must not match "#reactions"; plain words match whole words or phrases.
  return new RegExp(`(^|[^\\p{L}\\p{N}_#])${esc}(?![\\p{L}\\p{N}_])`, 'iu').test(caption)
}

/**
 * Suggests a format from the caption using the keywords the workspace configured.
 * Returns null when nothing matches or both match (ambiguous). It only suggests: the user confirms.
 */
export function suggestFormat(
  caption: string | null,
  rules: { reaction: string[]; talking_head: string[] },
): SuggestedFormat | null {
  if (!caption) return null
  const r = rules.reaction.some((k) => matches(caption, k))
  const t = rules.talking_head.some((k) => matches(caption, k))
  if (r && !t) return 'reaction'
  if (t && !r) return 'talking_head'
  return null
}

/** Parses "reaction, #react ,  " into clean keywords. */
export function parseKeywords(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map((k) => k.trim().toLowerCase()).filter(Boolean))].slice(0, 30)
}
