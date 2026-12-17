// Payout calculation. Pure, integer paise only. Used by the UI; the amount is frozen in the database at approval.

export type PayoutModel = 'per_format' | 'fixed' | 'cpm'

export interface PayoutRules {
  model: PayoutModel
  reaction_rate_paise: number
  talking_head_rate_paise: number
  trial_rate_paise: number
  trial_threshold_views: number
  fixed_rate_paise: number | null
  cpm_paise: number | null // paise per 1,000 views
  bonus_tiers: { views: number; bonus_paise: number }[]
}

export interface PayoutReel {
  format: 'reaction' | 'talking_head' | null
  latest_views: number | null
  status: 'active' | 'archived_or_removed'
  /** One of the creator's first 2 posts in this campaign (the account warm-up posts). */
  warmup: boolean
}

export type PayoutResult =
  | { ok: true; amount_paise: number; bonus_paise: number; views: number }
  | { ok: false; reason: 'needs_review' | 'warmup_below_threshold' | 'no_views' | 'no_rate' | 'removed' }

/** Highest tier reached. Tiers are never stacked. */
export function bonusFor(views: number, tiers: PayoutRules['bonus_tiers']): number {
  let best = 0
  let bestViews = -1
  for (const t of tiers) if (views >= t.views && t.views > bestViews) { best = t.bonus_paise; bestViews = t.views }
  return best
}

/** paise per 1,000 views, rounded down to a whole paisa. BigInt so large view counts cannot lose precision. */
export function cpmAmount(views: number, cpmPaise: number): number {
  return Number((BigInt(views) * BigInt(cpmPaise)) / 1000n)
}

/**
 * What one reel earns. The creator's first 2 posts in a campaign are warm-up posts: they pay only once they reach
 * trial_threshold_views (inclusive) and then pay the warm-up rate (trial_rate_paise). Whether a post is a trial reel
 * (not on the profile grid) does not change the payout.
 * What one reel earns. creatorRatePaise is the creator's own override (campaign_creators.pay_rate_paise):
 * it replaces the per-video rate in per_format and fixed models.
 * Format is only needed for the per_format model. A removed reel is not payable.
 */
export function calcPayout(reel: PayoutReel, rules: PayoutRules, creatorRatePaise: number | null = null): PayoutResult {
  if (reel.status === 'archived_or_removed') return { ok: false, reason: 'removed' }
  if (reel.latest_views === null) return { ok: false, reason: 'no_views' }
  const views = reel.latest_views
  if (reel.warmup && views < rules.trial_threshold_views) return { ok: false, reason: 'warmup_below_threshold' }

  let base: number | null
  if (rules.model === 'cpm') {
    base = rules.cpm_paise === null ? null : cpmAmount(views, rules.cpm_paise)
  } else if (rules.model === 'fixed') {
    base = creatorRatePaise ?? rules.fixed_rate_paise
  } else if (creatorRatePaise !== null) {
    base = creatorRatePaise
  } else if (reel.warmup) {
    base = rules.trial_rate_paise
  } else if (reel.format === null) {
    return { ok: false, reason: 'needs_review' }
  } else {
    base = reel.format === 'reaction' ? rules.reaction_rate_paise : rules.talking_head_rate_paise
  }
  if (base === null) return { ok: false, reason: 'no_rate' }
  return { ok: true, amount_paise: base, bonus_paise: bonusFor(views, rules.bonus_tiers), views }
}

export const payable = (amount: number, bonus: number, tds: number) => amount + bonus - tds

export const REASON_TEXT: Record<Extract<PayoutResult, { ok: false }>['reason'], string> = {
  needs_review: 'Tag the post first',
  warmup_below_threshold: 'Warm-up post is under the view threshold',
  no_views: 'No view count yet',
  no_rate: 'No rate set in the campaign rules',
  removed: 'Post removed',
}

export interface ApprovedRow {
  creator_id: string
  status: 'approved' | 'paid'
  views_frozen: number
  amount_paise: number
  bonus_paise: number
  tds_paise: number
}
export interface CreatorTotals {
  creator_id: string; videos: number; views: number; earned_paise: number; bonus_paise: number; tds_paise: number
  payable_paise: number; status: 'approved' | 'paid' | 'partly_paid'
}

/** Per-creator totals over APPROVED or PAID rows only. Pending posts never count. */
export function summarizeByCreator(rows: ApprovedRow[]): CreatorTotals[] {
  const m = new Map<string, CreatorTotals & { paid: number }>()
  for (const r of rows) {
    const t = m.get(r.creator_id) ?? { creator_id: r.creator_id, videos: 0, views: 0, earned_paise: 0, bonus_paise: 0, tds_paise: 0, payable_paise: 0, status: 'approved' as const, paid: 0 }
    t.videos += 1; t.views += r.views_frozen; t.earned_paise += r.amount_paise; t.bonus_paise += r.bonus_paise; t.tds_paise += r.tds_paise
    t.payable_paise += payable(r.amount_paise, r.bonus_paise, r.tds_paise)
    if (r.status === 'paid') t.paid += 1
    m.set(r.creator_id, t)
  }
  return [...m.values()].map(({ paid, ...t }) => ({ ...t, status: paid === 0 ? 'approved' : paid === t.videos ? 'paid' : 'partly_paid' }))
}
