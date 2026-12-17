import { describe, expect, it } from 'vitest'
import { badgeFor, consistencyPct, creatorStatus, eligibility, parseKeywords, suggestFormat } from './metrics'

const now = new Date('2026-12-18T10:00:00Z')
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString()

describe('creatorStatus', () => {
  it('unreadable and pending win; trial pending beats active', () => {
    expect(creatorStatus({ account_status: 'unreadable', trial_pending: true, last_post_at: daysAgo(1) }, now)).toBe('unreadable')
    expect(creatorStatus({ account_status: 'pending', trial_pending: false, last_post_at: null }, now)).toBe('pending')
    expect(creatorStatus({ account_status: 'readable', trial_pending: true, last_post_at: daysAgo(1) }, now)).toBe('trial_pending')
  })
  it('active within 14 days, inactive after', () => {
    expect(creatorStatus({ account_status: 'readable', trial_pending: false, last_post_at: daysAgo(14) }, now)).toBe('active')
    expect(creatorStatus({ account_status: 'readable', trial_pending: false, last_post_at: daysAgo(15) }, now)).toBe('inactive')
    expect(creatorStatus({ account_status: 'readable', trial_pending: false, last_post_at: null }, now)).toBe('inactive')
  })
})

describe('badgeFor', () => {
  it('awards the highest milestone', () => {
    expect(badgeFor(9_999)).toBeNull()
    expect(badgeFor(10_000)).toBe('10k')
    expect(badgeFor(99_999)).toBe('10k')
    expect(badgeFor(100_000)).toBe('1L')
    expect(badgeFor(1_000_000)).toBe('10L')
    expect(badgeFor(null)).toBeNull()
  })
})

describe('eligibility', () => {
  const base = { format: 'reaction' as const, latest_views: 500, status: 'active' as const, warmup: false, warmup_threshold: null }
  it('an untagged format needs review; a trial-reel flag changes nothing', () => {
    expect(eligibility({ ...base, format: null })).toBe('needs_review')
    expect(eligibility(base)).toBe('eligible')
  })
  it('a warm-up post (creator\'s first 2) is eligible only from 1,000 views (999 no, 1,000 yes, 1,001 yes)', () => {
    const w = { ...base, warmup: true, warmup_threshold: 1000 }
    expect(eligibility({ ...w, latest_views: 999 })).toBe('warmup_pending')
    expect(eligibility({ ...w, latest_views: 1000 })).toBe('eligible')
    expect(eligibility({ ...w, latest_views: 1001 })).toBe('eligible')
    expect(eligibility({ ...w, latest_views: null })).toBe('warmup_pending')
  })
  it('removed posts are not eligible', () => expect(eligibility({ ...base, status: 'archived_or_removed' })).toBe('removed'))
})

describe('suggestFormat', () => {
  const rules = { reaction: ['#reaction', 'reacting to'], talking_head: ['#talkinghead', 'talking head'] }
  it('matches hashtags and phrases, case-insensitively', () => {
    expect(suggestFormat('Loved this! #Reaction #ad', rules)).toBe('reaction')
    expect(suggestFormat('My TALKING HEAD take', rules)).toBe('talking_head')
    expect(suggestFormat('so I am reacting to the trailer', rules)).toBe('reaction')
  })
  it('does not match longer words, and is null when ambiguous or empty', () => {
    expect(suggestFormat('#reactions all day', rules)).toBeNull()
    expect(suggestFormat('#reaction and #talkinghead', rules)).toBeNull()
    expect(suggestFormat(null, rules)).toBeNull()
    expect(suggestFormat('hello', { reaction: [], talking_head: [] })).toBeNull()
  })
  it('parses a keyword list', () => expect(parseKeywords('Reaction, #react ,\n,reaction')).toEqual(['reaction', '#react']))
})

describe('consistencyPct', () => {
  it('is share of the last 30 days with a post', () => {
    expect(consistencyPct(15)).toBe(50)
    expect(consistencyPct(0)).toBe(0)
    expect(consistencyPct(null)).toBeNull()
  })
})
