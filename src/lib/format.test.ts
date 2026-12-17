import { describe, expect, it } from 'vitest'
import { formatIST, num } from './format'

describe('format', () => {
  it('shows an em dash for missing values, but a real zero as 0', () => {
    expect(num(null)).toBe('—')
    expect(num(undefined)).toBe('—')
    expect(num(0)).toBe('0')
  })
  it('uses Indian digit grouping', () => expect(num(1234567)).toBe('12,34,567'))
  it('formats in IST', () => {
    expect(formatIST('2026-12-17T18:30:00Z')).toContain('18 Dec') // 00:00 IST next day
    expect(formatIST(null)).toBe('—')
  })
})
