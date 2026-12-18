// Phase 7 check: payout approval freezes views and amount; paid is final; payment details are Admin-only and encrypted.
// Hosted Supabase only, no Meta calls. Creates throwaway users and data, deletes them afterwards.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env
if (!url || !anon || !service) throw new Error('Need VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY')
const admin = createClient(url, service, { auth: { persistSession: false } })
const stamp = Date.now()
const password = `Pw-${stamp}-${Math.random().toString(36).slice(2)}`
const users: string[] = []

async function makeUser(tag: string) {
  const email = `payout-${tag}-${stamp}@example.com`
  await admin.from('access_requests').upsert({ email, status: 'approved' }, { onConflict: 'email' })
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  users.push(data.user.id)
  const client: SupabaseClient = createClient(url!, anon!, { auth: { persistSession: false } })
  const { error: e2 } = await client.auth.signInWithPassword({ email, password })
  if (e2) throw e2
  const { data: m } = await client.from('team_members').select('workspace_id').single()
  return { id: data.user.id, client, ws: m!.workspace_id as string }
}
let failures = 0
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`PASS  ${name}`) } catch (e) { failures++; console.error(`FAIL  ${name}\n      ${(e as Error).message}`) }
}
const ok = <T>(r: { data: T; error: { message: string } | null }) => { assert.ifError(r.error); return r.data as NonNullable<T> }


try {
  const a = await makeUser('a')
  const m = await makeUser('m')   // manager in A
  const v = await makeUser('v')   // viewer in A
  const b = await makeUser('b')
  await admin.from('team_members').insert([{ workspace_id: a.ws, user_id: m.id, role: 'manager' }, { workspace_id: a.ws, user_id: v.id, role: 'viewer' }])

  const cr = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: 'pay_c1', account_status: 'readable' }).select('id').single()).id as string
  const camp = ok(await admin.from('campaigns').insert({ workspace_id: a.ws, name: 'P', status: 'active' }).select('id').single()).id as string
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
  const mk = async (k: string, daysAgo: number, views: number | null, fmt: string | null, status = 'active', assigned = true) => {
    const id = ok(await admin.from('reels').insert({ workspace_id: a.ws, creator_id: cr, ig_media_id: `pay_${k}`, posted_at: day(daysAgo), latest_views: views, format: fmt, status }).select('id').single()).id as string
    if (assigned) ok(await admin.from('campaign_reels').insert({ workspace_id: a.ws, campaign_id: camp, reel_id: id, state: 'assigned' }))
    return id
  }
  // posting order decides warm-up: w1 and w2 are the creator's first two posts in this campaign
  const r1000 = await mk('w1', 10, 1000, null)
  const r999 = await mk('w2', 9, 999, null)
  const rGrid = await mk('later', 5, 5000, 'reaction')
  const rLow = await mk('low', 4, 100, null)            // not a warm-up post: no minimum
  const rGone = await mk('gone', 3, 100, 'reaction', 'archived_or_removed')
  const rOff = await mk('off', 2, 5000, 'reaction', 'active', false) // not assigned
  const row = (reel: string, views: number, amount = 30000, extra: object = {}) => ({ workspace_id: a.ws, campaign_id: camp, reel_id: reel, creator_id: cr, views_frozen: views, amount_paise: amount, ...extra })

  await check('no warm-up rule: first posts are approved like any other, with no view minimum', async () => {
    ok(await m.client.from('payouts').insert(row(r999, 999)).select())
    ok(await m.client.from('payouts').insert(row(r1000, 1000)).select())
  })
  await check('the third post and later have no view minimum, and need no format at the database level', async () => {
    ok(await m.client.from('payouts').insert(row(rLow, 100)).select())
    ok(await m.client.from('payouts').delete().eq('reel_id', rLow))
  })
  await check('nothing is flagged as a warm-up post', async () => {
    const w = ok(await m.client.from('warmup_status').select('reel_id').eq('campaign_id', camp))
    assert.equal(w.length, 0)
  })
  await check('removed and unassigned posts cannot be approved', async () => {
    assert.match((await m.client.from('payouts').insert(row(rGone, 100)).select()).error?.message ?? '', /removed/)
    assert.match((await m.client.from('payouts').insert(row(rOff, 5000)).select()).error?.message ?? '', /not assigned/)
  })
  await check('approval is refused if the views changed since the user looked', async () => {
    assert.match((await m.client.from('payouts').insert(row(rGrid, 4000)).select()).error?.message ?? '', /views changed/)
  })
  await check('the server records who approved, and the client cannot fake it', async () => {
    const p = ok(await m.client.from('payouts').insert(row(rGrid, 5000, 30000, { approved_by: a.id, status: 'paid' })).select().single())
    assert.equal(p.approved_by, m.id); assert.equal(p.status, 'approved'); assert.equal(p.paid_at, null)
  })
  await check('views and amount are frozen after approval, even if the live views move', async () => {
    await admin.from('reels').update({ latest_views: 9999 }).eq('id', rGrid)
    const p = ok(await m.client.from('payouts').select('*').eq('reel_id', rGrid).single())
    assert.equal(Number(p.views_frozen), 5000); assert.equal(Number(p.amount_paise), 30000)
    const up = await m.client.from('payouts').update({ amount_paise: 99999 }).eq('id', p.id).select()
    assert.ok(up.error || (up.data ?? []).length === 0)
    const direct = await admin.from('payouts').update({ amount_paise: 99999 }).eq('id', p.id)
    assert.match(direct.error?.message ?? '', /frozen/)
  })
  await check('TDS can be entered while approved, but cannot exceed the total', async () => {
    const p = ok(await m.client.from('payouts').select('id').eq('reel_id', rGrid).single())
    ok(await m.client.from('payouts').update({ tds_paise: 3000 }).eq('id', p.id).select())
    assert.ok((await m.client.from('payouts').update({ tds_paise: 31000 }).eq('id', p.id).select()).error)
  })
  await check('mark paid: sets paid time and user; then it is final and cannot be removed', async () => {
    const p = ok(await m.client.from('payouts').select('id').eq('reel_id', rGrid).single())
    const paid = ok(await m.client.from('payouts').update({ status: 'paid' }).eq('id', p.id).select().single())
    assert.equal(paid.status, 'paid'); assert.ok(paid.paid_at); assert.equal(paid.paid_by, m.id)
    assert.match((await admin.from('payouts').update({ status: 'approved' }).eq('id', p.id)).error?.message ?? '', /paid/)
    assert.match((await admin.from('payouts').update({ tds_paise: 0 }).eq('id', p.id)).error?.message ?? '', /paid/)
    assert.match((await m.client.from('payouts').delete().eq('id', p.id)).error?.message ?? '', /paid|cannot/)
    assert.equal(ok(await admin.from('payouts').select('id').eq('id', p.id)).length, 1)
  })
  await check('an approval (not yet paid) can be withdrawn', async () => {
    const p = ok(await m.client.from('payouts').select('id').eq('reel_id', r1000).single())
    ok(await m.client.from('payouts').delete().eq('id', p.id).select())
    assert.equal(ok(await admin.from('payouts').select('id').eq('reel_id', r1000)).length, 0)
  })
  await check('viewer can read payouts but not write; another workspace sees nothing; anon sees nothing', async () => {
    assert.equal(ok(await v.client.from('payouts').select('id').eq('workspace_id', a.ws)).length, 2)
    assert.ok((await v.client.from('payouts').insert(row(r1000, 1000)).select()).error)
    assert.equal((await b.client.from('payouts').select('id').eq('workspace_id', a.ws)).data?.length ?? 0, 0)
    assert.equal((await createClient(url!, anon!, { auth: { persistSession: false } }).from('payouts').select('id')).data?.length ?? 0, 0)
  })

  // ---------------- payment details
  await check('Admin can save and read payment details; invalid PAN/UPI/GST are refused', async () => {
    ok(await a.client.rpc('set_payment_details', { p_creator: cr, p_upi: 'priya@okaxis', p_gst: '', p_bank: 'HDFC 50100123456789 IFSC HDFC0001234', p_pan: 'abcde1234f' }))
    const d = ok(await a.client.rpc('get_payment_details', { p_creator: cr })) as Record<string, string>
    assert.equal(d.upi_id, 'priya@okaxis'); assert.equal(d.pan, 'ABCDE1234F'); assert.match(d.bank, /HDFC0001234/)
    assert.match((await a.client.rpc('set_payment_details', { p_creator: cr, p_upi: 'x', p_gst: '', p_bank: '', p_pan: '' })).error?.message ?? '', /UPI/)
    assert.match((await a.client.rpc('set_payment_details', { p_creator: cr, p_upi: '', p_gst: '', p_bank: '', p_pan: '12345' })).error?.message ?? '', /PAN/)
    assert.match((await a.client.rpc('set_payment_details', { p_creator: cr, p_upi: '', p_gst: 'bad', p_bank: '', p_pan: '' })).error?.message ?? '', /GST/)
  })
  await check('PAN and bank are stored encrypted, not as text', async () => {
    const raw = ok(await admin.from('creator_payment_details').select('pan_enc, bank_enc').eq('creator_id', cr).single())
    assert.ok(raw.pan_enc && !String(raw.pan_enc).includes('ABCDE1234F'))
    assert.ok(!Buffer.from(String(raw.bank_enc).replace(/^\\x/, ''), 'hex').toString('latin1').includes('50100123456789'))
  })
  await check('manager, viewer, other workspace and anon cannot read or write payment details', async () => {
    for (const u of [m, v, b]) {
      assert.ok((await u.client.rpc('get_payment_details', { p_creator: cr })).error)
      assert.ok((await u.client.rpc('set_payment_details', { p_creator: cr, p_upi: 'a@b', p_gst: '', p_bank: '', p_pan: '' })).error)
      assert.ok((await u.client.rpc('payment_contacts', { p_ws: a.ws })).error)
      assert.equal((await u.client.from('creator_payment_details').select('*')).data?.length ?? 0, 0)
    }
    const anonC = createClient(url!, anon!, { auth: { persistSession: false } })
    assert.ok((await anonC.rpc('get_payment_details', { p_creator: cr })).error)
    assert.equal((await anonC.from('creator_payment_details').select('*')).data?.length ?? 0, 0)
  })
  await check('payment_contacts returns UPI and GST only (no PAN or bank) to Admin', async () => {
    const rows = ok(await a.client.rpc('payment_contacts', { p_ws: a.ws })) as Record<string, unknown>[]
    assert.equal(rows.length, 1); assert.deepEqual(Object.keys(rows[0]).sort(), ['creator_id', 'gst', 'upi_id'])
  })
  await check('a creator with payouts cannot be removed by hand', async () => {
    const del = await m.client.from('creators').delete().eq('id', cr).select()
    assert.match(del.error?.message ?? '', /payouts/)
  })
} finally {
  await admin.from('workspaces').delete().in('created_by', users)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  await admin.from('access_requests').delete().like('email', `%-${stamp}@example.com`) // remove this run's throwaway approvals
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll payout checks passed')
process.exitCode = failures ? 1 : 0
