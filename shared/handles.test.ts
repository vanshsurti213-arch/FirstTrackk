import { describe, expect, it } from 'vitest'
import { normaliseHandle, parseHandles } from './handles'

describe('normaliseHandle', () => {
  it('cleans @, case, urls and quotes', () => {
    expect(normaliseHandle('@Studying.W.Manu')).toBe('studying.w.manu')
    expect(normaliseHandle('https://www.instagram.com/abc_123/?hl=en')).toBe('abc_123')
    expect(normaliseHandle('"foo"')).toBe('foo')
  })
  it('rejects bad handles', () => {
    expect(normaliseHandle('two words')).toBeNull()
    expect(normaliseHandle('a'.repeat(31))).toBeNull()
    expect(normaliseHandle('=cmd|x')).toBeNull()
    expect(normaliseHandle('')).toBeNull()
  })
})

describe('parseHandles', () => {
  it('handles one per line, dedupes, reports invalid', () => {
    const r = parseHandles('@a\nB\n\na\nbad handle\n')
    expect(r.valid).toEqual(['a', 'b'])
    expect(r.duplicates).toBe(1)
    expect(r.invalid).toEqual(['bad handle'])
  })
  it('uses the handle column of a CSV with a header', () => {
    const r = parseHandles('name,instagram,followers\nPriya Sharma,@priya,100\nRaj,raj_k,5')
    expect(r.valid).toEqual(['priya', 'raj_k'])
    expect(r.invalid).toEqual([])
  })
  it('uses the first column without a header and strips a BOM', () => {
    expect(parseHandles('\uFEFFfoo,x\nbar,y').valid).toEqual(['foo', 'bar'])
  })
})
