import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'
import { useWorkspace } from './useWorkspace'

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'ended'
export type PayoutModel = 'per_format' | 'fixed' | 'cpm'
export interface BonusTier { views: number; bonus_paise: number }

export interface Campaign {
  id: string
  name: string
  brand_name: string | null
  brand_instagram: string | null
  status: CampaignStatus
  start_date: string | null
  end_date: string | null
  target_views: number | null
  target_posts: number | null
}
export interface PayoutRules {
  campaign_id: string
  model: PayoutModel
  reaction_rate_paise: number
  talking_head_rate_paise: number
  trial_rate_paise: number
  trial_threshold_views: number
  fixed_rate_paise: number | null
  cpm_paise: number | null
  bonus_tiers: BonusTier[]
}
export interface CampaignStats { campaign_id: string; posts: number; views: number | null; creators: number }

const CAMPAIGN_COLS = 'id, name, brand_name, brand_instagram, status, start_date, end_date, target_views, target_posts'

export function useCampaigns() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['campaigns', current?.id],
    enabled: Boolean(current),
    queryFn: async () => {
      const [c, s] = await Promise.all([
        supabase.from('campaigns').select(CAMPAIGN_COLS).eq('workspace_id', current!.id).order('created_at', { ascending: false }),
        supabase.from('campaign_stats').select('campaign_id, posts, views, creators').eq('workspace_id', current!.id),
      ])
      if (c.error) throw c.error
      if (s.error) throw s.error
      const stats = new Map((s.data ?? []).map((x) => [x.campaign_id as string, x as CampaignStats]))
      return ((c.data ?? []) as Campaign[]).map((camp) => ({ campaign: camp, stats: stats.get(camp.id) ?? null }))
    },
  })
}

export function useCampaignWithRules(id: string | undefined) {
  return useQuery({
    queryKey: ['campaign', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const [c, r] = await Promise.all([
        supabase.from('campaigns').select(CAMPAIGN_COLS).eq('id', id!).single(),
        supabase.from('payout_rules').select('*').eq('campaign_id', id!).single(),
      ])
      if (c.error) throw c.error
      if (r.error) throw r.error
      return { campaign: c.data as Campaign, rules: r.data as PayoutRules }
    },
  })
}

export type CampaignInput = Omit<Campaign, 'id'>
export type RulesInput = Omit<PayoutRules, 'campaign_id'>

export function useSaveCampaign(id?: string) {
  const { current } = useWorkspace()
  const { session } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ campaign, rules }: { campaign: CampaignInput; rules: RulesInput }): Promise<string> => {
      if (!current || !session) throw new Error('No workspace')
      let campaignId = id
      if (id) {
        const { error } = await supabase.from('campaigns').update(campaign).eq('id', id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('campaigns')
          .insert({ ...campaign, workspace_id: current.id, created_by: session.user.id }).select('id').single()
        if (error) throw error
        campaignId = data.id as string
      }
      // A database trigger creates the default rules row; here we apply the user's values.
      const { error: re } = await supabase.from('payout_rules')
        .update({ ...rules, updated_at: new Date().toISOString() }).eq('campaign_id', campaignId!)
      if (re) throw re
      return campaignId!
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['campaigns'] })
      qc.invalidateQueries({ queryKey: ['campaign'] })
    },
  })
}

export function useDeleteCampaign() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('campaigns').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['campaigns'] }),
  })
}
