import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { CampaignStatus } from './useCampaigns'

export interface CampaignReport {
  campaign: { id: string; name: string; brand_name: string | null; brand_instagram: string | null; status: CampaignStatus; start_date: string | null; end_date: string | null; target_views: number | null; target_posts: number | null }
  totals: { posts: number; views: number | null; creators: number; updated_at: string | null }
  creators: { handle: string; followers: number | null; posts: number; views: number | null }[]
  posts: { handle: string; caption: string | null; permalink: string | null; posted_at: string | null; views: number | null; likes: number | null; comments: number | null; removed: boolean }[]
  series: { day: string; views: number | null }[]
  link_expires_at?: string
}

export interface BrandCampaign {
  id: string; name: string; brand_name: string | null; status: CampaignStatus; start_date: string | null; end_date: string | null
  target_views: number | null; posts: number | null; views: number | null
}

export function useBrandCampaigns() {
  return useQuery({
    queryKey: ['brand-campaigns'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('brand_campaigns')
      if (error) throw error
      return (data ?? []) as BrandCampaign[]
    },
  })
}

export function useCampaignReport(campaignId: string | undefined) {
  return useQuery({
    queryKey: ['campaign-report', campaignId],
    enabled: Boolean(campaignId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('campaign_report', { p_campaign: campaignId! })
      if (error) throw error
      return data as CampaignReport
    },
  })
}

/** Public: no login. Returns null for an unknown, revoked or expired link (the same answer for all three). */
export function useSharedReport(token: string | undefined) {
  return useQuery({
    queryKey: ['shared-report', token],
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('shared_campaign_report', { p_token: token! })
      if (error) throw error
      return (data ?? null) as CampaignReport | null
    },
  })
}
