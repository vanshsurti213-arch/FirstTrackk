import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { optimisticReelPatch, undoReelPatch } from '@/lib/optimisticReels'
import { useWorkspace } from './useWorkspace'

export type ReelFormat = 'reaction' | 'talking_head'

export interface CampaignCreatorRow {
  id: string
  creator_id: string
  format: ReelFormat | null
  cohort: string | null
  pay_rate_paise: number | null
  creators: { ig_handle: string } | null
}
export interface CampaignReel {
  id: string
  creator_id: string
  ig_media_id: string
  caption: string | null
  product_type: string | null
  permalink: string | null
  posted_at: string | null
  latest_views: number | null
  latest_likes: number | null
  latest_comments: number | null
  format: ReelFormat | null
  is_trial: boolean | null
  status: 'active' | 'archived_or_removed'
  creators: { ig_handle: string } | null
}
export interface Assignment { reel_id: string; state: 'assigned' | 'excluded' }

const REEL_COLS = 'id, creator_id, ig_media_id, caption, product_type, permalink, posted_at, latest_views, latest_likes, latest_comments, format, is_trial, status, creators(ig_handle)'

export function useCampaignData(campaignId: string | undefined) {
  return useQuery({
    queryKey: ['campaign-data', campaignId],
    enabled: Boolean(campaignId),
    queryFn: async () => {
      const cc = await supabase.from('campaign_creators')
        .select('id, creator_id, format, cohort, pay_rate_paise, creators(ig_handle)').eq('campaign_id', campaignId!).order('created_at')
      if (cc.error) throw cc.error
      const creators = (cc.data ?? []) as unknown as CampaignCreatorRow[]
      const ids = creators.map((c) => c.creator_id)
      const [reels, asg] = await Promise.all([
        ids.length
          ? supabase.from('reels').select(REEL_COLS).in('creator_id', ids).order('posted_at', { ascending: false }).limit(1000)
          : Promise.resolve({ data: [], error: null }),
        supabase.from('campaign_reels').select('reel_id, state').eq('campaign_id', campaignId!),
      ])
      if (reels.error) throw reels.error
      if (asg.error) throw asg.error
      // Posts stay in the campaign after their creator leaves it, so load every assigned post too, not only the current creators' posts.
      const have = new Set((reels.data ?? []).map((r) => r.id as string))
      const missing = (asg.data ?? []).filter((a) => a.state === 'assigned' && !have.has(a.reel_id as string)).map((a) => a.reel_id as string)
      const extra = missing.length ? await supabase.from('reels').select(REEL_COLS).in('id', missing.slice(0, 1000)) : { data: [], error: null }
      if (extra.error) throw extra.error
      return { creators, reels: [...(reels.data ?? []), ...(extra.data ?? [])] as unknown as CampaignReel[], assignments: (asg.data ?? []) as Assignment[] }
    },
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ['campaign-data'] }),
    qc.invalidateQueries({ queryKey: ['campaigns'] }),
  ])
}

export function useAssignReels(campaignId: string) {
  const { current } = useWorkspace()
  const done = useInvalidate()
  return useMutation({
    mutationFn: async ({ reelIds, source }: { reelIds: string[]; source: 'auto' | 'manual' }) => {
      const rows = reelIds.map((reel_id) => ({ workspace_id: current!.id, campaign_id: campaignId, reel_id, state: 'assigned', source }))
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await supabase.from('campaign_reels').upsert(rows.slice(i, i + 200), { onConflict: 'campaign_id,reel_id' })
        if (error) throw error
      }
    },
    onSuccess: done,
  })
}

/** Removing is remembered as 'excluded' so the reel is not suggested again. */
export function useExcludeReel(campaignId: string) {
  const { current } = useWorkspace()
  const done = useInvalidate()
  return useMutation({
    mutationFn: async (reelId: string) => {
      const { error } = await supabase.from('campaign_reels')
        .upsert({ workspace_id: current!.id, campaign_id: campaignId, reel_id: reelId, state: 'excluded', source: 'manual' }, { onConflict: 'campaign_id,reel_id' })
      if (error) throw error
    },
    onSuccess: done,
  })
}

export function useTagReel() {
  const qc = useQueryClient()
  const done = useInvalidate()
  return useMutation({
    mutationFn: async ({ reelId, patch }: { reelId: string; patch: { format?: ReelFormat | null; is_trial?: boolean | null } }) => {
      const { error } = await supabase.from('reels').update(patch).eq('id', reelId)
      if (error) throw error
    },
    onMutate: ({ reelId, patch }) => optimisticReelPatch(qc, [reelId], patch),
    onError: (_e, _v, snap) => undoReelPatch(qc, snap),
    onSettled: done,
  })
}

export function useAddCampaignCreators(campaignId: string) {
  const { current } = useWorkspace()
  const done = useInvalidate()
  return useMutation({
    mutationFn: async (rows: { creator_id: string; format?: ReelFormat | null; cohort?: string | null; pay_rate_paise?: number | null }[]) => {
      const payload = rows.map((r) => ({ workspace_id: current!.id, campaign_id: campaignId, ...r }))
      const { data, error } = await supabase.from('campaign_creators')
        .upsert(payload, { onConflict: 'campaign_id,creator_id', ignoreDuplicates: true }).select('id')
      if (error) throw error
      return { added: data?.length ?? 0, skipped: rows.length - (data?.length ?? 0) }
    },
    onSuccess: done,
  })
}

export function useUpdateCampaignCreator() {
  const done = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { format?: ReelFormat | null; cohort?: string | null; pay_rate_paise?: number | null } }) => {
      const { error } = await supabase.from('campaign_creators').update(patch).eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
}

export function useRemoveCampaignCreator() {
  const done = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('campaign_creators').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
}
