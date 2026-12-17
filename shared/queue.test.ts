import { describe, expect, it } from 'vitest'
import { backoffSeconds, decideMode, nextDelayMinutes, type RateState } from './queue'

const now = new Date('2026-12-18T10:00:00Z')
const base: RateState = { paused_until: null, usage_percent: null, usage_at: null, budget_per_hour: 200 }
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString()

describe('decideMode', () => {
  it('runs normally with plenty of headroom', () => expect(decideMode(base, 10, now).mode).toBe('normal'))
  it('stops while paused, resumes once the pause has passed', () => {
    expect(decideMode({ ...base, paused_until: new Date(now.getTime() + 60_000).toISOString() }, 0, now).mode).toBe('stop')
    expect(decideMode({ ...base, paused_until: ago(1) }, 0, now).mode).toBe('normal')
  })
  it('slows down at 80% of Meta usage and stops at 95%', () => {
    expect(decideMode({ ...base, usage_percent: 79, usage_at: ago(1) }, 0, now).mode).toBe('normal')
    expect(decideMode({ ...base, usage_percent: 80, usage_at: ago(1) }, 0, now).mode).toBe('priority_only')
    expect(decideMode({ ...base, usage_percent: 95, usage_at: ago(1) }, 0, now).mode).toBe('stop')
  })
  it('ignores a stale usage reading', () => expect(decideMode({ ...base, usage_percent: 99, usage_at: ago(90) }, 0, now).mode).toBe('normal'))
  it('slows down at 80% of our own budget and stops at 100%', () => {
    expect(decideMode(base, 160, now).mode).toBe('priority_only')
    expect(decideMode(base, 200, now).mode).toBe('stop')
  })
})

describe('backoffSeconds', () => {
  it('doubles from a minute, honours Retry-After, caps at an hour', () => {
    expect(backoffSeconds(1, null)).toBe(60)
    expect(backoffSeconds(3, null)).toBe(240)
    expect(backoffSeconds(1, 600)).toBe(600)
    expect(backoffSeconds(20, null)).toBe(3600)
  })
})

describe('nextDelayMinutes', () => {
  it('uses the workspace frequency for tier 1, slower for lower tiers', () => {
    expect(nextDelayMinutes('ok', 1, 60)).toBe(60)
    expect(nextDelayMinutes('ok', 2, 60)).toBe(180)
    expect(nextDelayMinutes('ok', 3, 60)).toBe(360)
    expect(nextDelayMinutes('ok', 3, 120)).toBe(720)
  })
  it('rechecks unreadable daily and retries transient failures soon', () => {
    expect(nextDelayMinutes('unreadable', 1, 60)).toBe(1440)
    expect(nextDelayMinutes('transient', 3, 60)).toBe(15)
  })
})
