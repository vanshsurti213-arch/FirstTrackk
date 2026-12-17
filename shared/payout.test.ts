import { describe, expect, it } from 'vitest'
import { bonusFor, calcPayout, cpmAmount, payable, type PayoutRules } from './payout'

const rules: PayoutRules = {
  model: 'per_format', reaction_rate_paise: 30000, talking_head_rate_paise: 50000, trial_rate_paise: 30000,
  trial_threshold_views: 1000, fixed_rate_paise: 40000, cpm_paise: 5000, bonus_tiers: [],
}
const reel = (o: Partial<Parameters<typeof calcPayout>[0]> = {}) => ({ format: 'reaction' as const, warmup: false, latest_views: 5000, status: 'active' as const, ...o })

describe('warm-up posts (first 2) need 1,000 views: 999, 1,000 and 1,001', () => {
  it('999 views on a warm-up post is not payable', () => {
    expect(calcPayout(reel({ warmup: true, latest_views: 999 }), rules)).toEqual({ ok: false, reason: 'warmup_below_threshold' })
  })
  it('1,000 views is payable (inclusive)', () => {
    expect(calcPayout(reel({ warmup: true, latest_views: 1000 }), rules)).toMatchObject({ ok: true, amount_paise: 30000 })
  })
  it('1,001 views is payable', () => {
    expect(calcPayout(reel({ warmup: true, latest_views: 1001 }), rules)).toMatchObject({ ok: true, amount_paise: 30000 })
  })
  it('a regular post under 1,000 views is still payable', () => {
    expect(calcPayout(reel({ latest_views: 999 }), rules)).toMatchObject({ ok: true, amount_paise: 30000 })
  })
})

describe('per_format', () => {
  it('pays by format', () => {
    expect(calcPayout(reel({ format: 'talking_head' }), rules)).toMatchObject({ ok: true, amount_paise: 50000 })
  })
  it('an untagged format needs review', () => {
    expect(calcPayout(reel({ format: null }), rules)).toEqual({ ok: false, reason: 'needs_review' })
  })
  it('a warm-up post pays the warm-up rate and does not need a format', () => {
    expect(calcPayout(reel({ warmup: true, format: null }), rules)).toMatchObject({ ok: true, amount_paise: 30000 })
  })
  it('creator override replaces the format rate', () => {
    expect(calcPayout(reel({ format: 'talking_head' }), rules, 42000)).toMatchObject({ amount_paise: 42000 })
  })
})

describe('warm-up under other models', () => {
  it('also needs the threshold under fixed and CPM', () => {
    expect(calcPayout(reel({ warmup: true, latest_views: 999 }), { ...rules, model: 'fixed' })).toEqual({ ok: false, reason: 'warmup_below_threshold' })
    expect(calcPayout(reel({ warmup: true, latest_views: 1000 }), { ...rules, model: 'cpm' })).toMatchObject({ ok: true, amount_paise: 5000 })
  })
})

describe('other models', () => {
  it('fixed pays the same for any format, and does not need one', () => {
    expect(calcPayout(reel({ format: null }), { ...rules, model: 'fixed' })).toMatchObject({ ok: true, amount_paise: 40000 })
  })
  it('fixed with no rate set is not payable', () => {
    expect(calcPayout(reel(), { ...rules, model: 'fixed', fixed_rate_paise: null })).toEqual({ ok: false, reason: 'no_rate' })
  })
  it('cpm is per 1,000 views, rounded down', () => {
    expect(calcPayout(reel({ latest_views: 12345 }), { ...rules, model: 'cpm' })).toMatchObject({ amount_paise: 61725 })
    expect(cpmAmount(999, 5000)).toBe(4995)
    expect(cpmAmount(1, 5000)).toBe(5)
    expect(cpmAmount(1, 1)).toBe(0)
  })
  it('cpm stays exact for very large numbers', () => {
    expect(cpmAmount(2_000_000_000, 9_000_000)).toBe(18_000_000_000_000)
  })
})

describe('bonus tiers and states', () => {
  const tiers = [{ views: 100000, bonus_paise: 100000 }, { views: 1000000, bonus_paise: 500000 }, { views: 10000, bonus_paise: 20000 }]
  it('takes only the highest tier reached, not stacked', () => {
    expect(bonusFor(9999, tiers)).toBe(0)
    expect(bonusFor(10000, tiers)).toBe(20000)
    expect(bonusFor(150000, tiers)).toBe(100000)
    expect(bonusFor(1000000, tiers)).toBe(500000)
  })
  it('adds the bonus to a payout', () => {
    expect(calcPayout(reel({ latest_views: 100000 }), { ...rules, bonus_tiers: tiers })).toMatchObject({ amount_paise: 30000, bonus_paise: 100000 })
  })
  it('removed and no-views reels are not payable; null is never treated as 0', () => {
    expect(calcPayout(reel({ status: 'archived_or_removed' }), rules)).toEqual({ ok: false, reason: 'removed' })
    expect(calcPayout(reel({ latest_views: null }), rules)).toEqual({ ok: false, reason: 'no_views' })
  })
  it('payable subtracts TDS', () => {
    expect(payable(30000, 20000, 5000)).toBe(45000)
  })
})

import { summarizeByCreator } from './payout'
describe('summarizeByCreator', () => {
  it('totals approved rows per creator and derives status', () => {
    const rows = [
      { creator_id: 'a', status: 'paid' as const, views_frozen: 1000, amount_paise: 30000, bonus_paise: 0, tds_paise: 3000 },
      { creator_id: 'a', status: 'approved' as const, views_frozen: 2000, amount_paise: 50000, bonus_paise: 20000, tds_paise: 0 },
      { creator_id: 'b', status: 'paid' as const, views_frozen: 500, amount_paise: 30000, bonus_paise: 0, tds_paise: 0 },
    ]
    const [a, b] = summarizeByCreator(rows)
    expect(a).toEqual({ creator_id: 'a', videos: 2, views: 3000, earned_paise: 80000, bonus_paise: 20000, tds_paise: 3000, payable_paise: 97000, status: 'partly_paid' })
    expect(b.status).toBe('paid')
    expect(summarizeByCreator([])).toEqual([])
  })
})
