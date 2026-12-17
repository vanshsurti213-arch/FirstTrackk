import { describe, expect, it } from 'vitest'
import { canWrite, isAdmin } from './roles'

describe('roles', () => {
  it('only admin and manager can write', () => {
    expect(canWrite('admin')).toBe(true)
    expect(canWrite('manager')).toBe(true)
    expect(canWrite('viewer')).toBe(false)
    expect(canWrite('brand_viewer')).toBe(false)
    expect(canWrite(null)).toBe(false)
  })
  it('only admin is admin', () => {
    expect(isAdmin('admin')).toBe(true)
    expect(isAdmin('manager')).toBe(false)
  })
})
