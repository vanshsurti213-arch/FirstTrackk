import { describe, expect, it, vi } from 'vitest'
import { checkToken, refreshTokenInfo, tokenStage } from './token'

const T = 'EAAB-secret-token'
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe('checkToken', () => {
  it('reads expiry, data access expiry and scopes', async () => {
    const r = await checkToken(T, reply({ data: { is_valid: true, expires_at: 1802717047, data_access_expires_at: 1805315966, scopes: ['instagram_basic'] } }))
    expect(r).toEqual({ ok: true, info: { valid: true, expiresAt: '2027-02-15T18:44:07.000Z', dataAccessExpiresAt: '2027-03-17T20:39:26.000Z', scopes: ['instagram_basic'] } })
  })
  it('expires_at 0 means the token never expires', async () => {
    const r = await checkToken(T, reply({ data: { is_valid: true, expires_at: 0 } }))
    expect(r).toMatchObject({ ok: true, info: { expiresAt: null } })
  })
  it('sends the token in a header, not the URL path or body, and never returns it', async () => {
    const f = reply({ error: { message: `Invalid token ${T}` } }, 400)
    const r = await checkToken(T, f)
    expect(r.ok).toBe(false)
    expect(JSON.stringify(r)).not.toContain(T)
    const init = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${T}`)
  })
  it('a network error is a failed check, not a crash, and does not leak the token', async () => {
    const r = await checkToken(T, vi.fn(async () => { throw new Error(`boom ${T}`) }) as unknown as typeof fetch)
    expect(r).toEqual({ ok: false, message: 'boom [token]' })
  })
})

describe('tokenStage', () => {
  it('picks the smallest threshold reached', () => {
    expect([30, 15, 14, 8, 7, 4, 3, 2, 1, 0.5, 0, -2].map(tokenStage)).toEqual([null, null, '14', '14', '7', '7', '3', '3', '1', '1', 'expired', 'expired'])
  })
})

describe('refreshTokenInfo', () => {
  const sbWith = (checked: string | null) => {
    const update = vi.fn(() => ({ eq: vi.fn() }))
    const sb = { from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { token_checked_at: checked } }) }) }), update }) }
    return { sb: sb as never, update }
  }
  const now = new Date('2026-12-18T12:00:00Z')
  it('skips when checked less than 6 hours ago', async () => {
    const { sb, update } = sbWith('2026-12-18T09:00:00Z')
    expect(await refreshTokenInfo(sb, T, now, reply({}))).toBe('fresh')
    expect(update).not.toHaveBeenCalled()
  })
  it('checks and stores when stale', async () => {
    const { sb, update } = sbWith('2026-12-18T05:00:00Z')
    expect(await refreshTokenInfo(sb, T, now, reply({ data: { is_valid: true, expires_at: 1802717047, scopes: [] } }))).toBe('checked')
    expect(update).toHaveBeenCalledOnce()
  })
  it('a failed check changes nothing', async () => {
    const { sb, update } = sbWith(null)
    expect(await refreshTokenInfo(sb, T, now, reply({ error: { message: 'x' } }, 500))).toBe('failed')
    expect(update).not.toHaveBeenCalled()
  })
})
