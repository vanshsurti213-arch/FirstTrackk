import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { PayoutRules } from '../../shared/payout'
import { useWorkspace } from './useWorkspace'

export interface PayoutRow {
  id: string; reel_id: string; creator_id: string; status: 'approved' | 'paid'; views_frozen: number; amount_paise: number
  bonus_paise: number; tds_paise: number; invoice_status: 'none' | 'requested' | 'received'; approved_at: string; paid_at: string | null
}
export interface PayoutReel {
  id: string; creator_id: string; ig_handle: string; caption: string | null; permalink: string | null; posted_at: string | null
  latest_views: number | null; format: 'reaction' | 'talking_head' | null; status: 'active' | 'archived_or_removed'
  warmup: boolean; post_no: number | null
}
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))

export function usePayoutData(campaignId: string | undefined) {
  return useQuery({
    queryKey: ['payout-data', campaignId],
    enabled: Boolean(campaignId),
    queryFn: async () => {
      const [rules, cc, reels, pay, wu] = await Promise.all([
        supabase.from('payout_rules').select('*').eq('campaign_id', campaignId!).single(),
        supabase.from('campaign_creators').select('creator_id, pay_rate_paise').eq('campaign_id', campaignId!),
        supabase.from('reel_metrics').select('id, creator_id, ig_handle, caption, permalink, posted_at, latest_views, format, status')
          .contains('campaign_ids', [campaignId!]).order('posted_at', { ascending: false }).limit(1000),
        supabase.from('payouts').select('*').eq('campaign_id', campaignId!).order('approved_at', { ascending: false }),
        supabase.from('warmup_status').select('reel_id, post_no').eq('campaign_id', campaignId!),
      ])
      for (const r of [rules, cc, reels, pay, wu]) if (r.error) throw r.error
      const rr = rules.data!
      const postNo = new Map((wu.data ?? []).map((w) => [w.reel_id as string, Number(w.post_no)]))
      return {
        rules: {
          model: rr.model, reaction_rate_paise: Number(rr.reaction_rate_paise), talking_head_rate_paise: Number(rr.talking_head_rate_paise),
          trial_rate_paise: Number(rr.trial_rate_paise), trial_threshold_views: Number(rr.trial_threshold_views),
          fixed_rate_paise: n(rr.fixed_rate_paise), cpm_paise: n(rr.cpm_paise),
          bonus_tiers: (rr.bonus_tiers ?? []) as PayoutRules['bonus_tiers'],
        } as PayoutRules,
        creatorRates: new Map((cc.data ?? []).map((c) => [c.creator_id as string, n(c.pay_rate_paise)])),
        reels: (reels.data ?? []).map((r) => { const post_no = postNo.get(r.id as string) ?? null; return { ...r, latest_views: n(r.latest_views), warmup: post_no !== null, post_no } }) as PayoutReel[],
        payouts: (pay.data ?? []).map((p) => ({ ...p, views_frozen: Number(p.views_frozen), amount_paise: Number(p.amount_paise), bonus_paise: Number(p.bonus_paise), tds_paise: Number(p.tds_paise) })) as PayoutRow[],
      }
    },
  })
}

function useDone() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['payout-data'] })
}

export function useApprove(campaignId: string) {
  const { current } = useWorkspace()
  const done = useDone()
  return useMutation({
    mutationFn: async (items: { reel_id: string; creator_id: string; views: number; amount_paise: number; bonus_paise: number }[]) => {
      const rows = items.map((i) => ({ workspace_id: current!.id, campaign_id: campaignId, reel_id: i.reel_id, creator_id: i.creator_id,
        views_frozen: i.views, amount_paise: i.amount_paise, bonus_paise: i.bonus_paise }))
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await supabase.from('payouts').insert(rows.slice(i, i + 100))
        if (error) throw error
      }
    },
    onSettled: done,
  })
}

export function usePayoutEdit() {
  const done = useDone()
  return useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: { tds_paise?: number; invoice_status?: PayoutRow['invoice_status']; status?: 'paid' } }) => {
      const { error } = await supabase.from('payouts').update(patch).in('id', ids)
      if (error) throw error
    },
    onSettled: done,
  })
}

export function useWithdraw() {
  const done = useDone()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from('payouts').delete().in('id', ids)
      if (error) throw error
    },
    onSettled: done,
  })
}

export interface PaymentDetails { upi_id: string | null; gst: string | null; bank: string | null; pan: string | null }
export function usePaymentDetails(creatorId: string | null) {
  return useQuery({
    queryKey: ['payment-details', creatorId],
    enabled: Boolean(creatorId),
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_payment_details', { p_creator: creatorId! })
      if (error) throw error
      return data as PaymentDetails
    },
  })
}
export function useSavePaymentDetails() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ creatorId, d }: { creatorId: string; d: PaymentDetails }) => {
      const { error } = await supabase.rpc('set_payment_details', { p_creator: creatorId, p_upi: d.upi_id ?? '', p_gst: d.gst ?? '', p_bank: d.bank ?? '', p_pan: d.pan ?? '' })
      if (error) throw error
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['payment-details', v.creatorId] }),
  })
}
export function usePaymentContacts(enabled: boolean) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['payment-contacts', current?.id],
    enabled: enabled && Boolean(current),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('payment_contacts', { p_ws: current!.id })
      if (error) throw error
      return new Map((data as { creator_id: string; upi_id: string | null; gst: string | null }[]).map((r) => [r.creator_id, r]))
    },
  })
}
