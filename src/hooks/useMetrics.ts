import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { ReelFormat } from './useCampaignData'
import { optimisticReelPatch, undoReelPatch } from '@/lib/optimisticReels'
import { useWorkspace } from './useWorkspace'

export interface Overview {
  campaigns: number; creators: number; posts: number; views: number | null; views_24h: number | null; views_7d: number | null
  active_creators_today: number; trial_pending: number; needs_review: number
}
export interface ReelMetric {
  id: string; workspace_id: string; creator_id: string; ig_handle: string; ig_media_id: string; caption: string | null
  media_type: string | null; product_type: string | null; permalink: string | null; posted_at: string | null
  format: ReelFormat | null; is_trial: boolean | null; status: 'active' | 'archived_or_removed'
  latest_views: number | null; latest_likes: number | null; latest_comments: number | null
  warmup: boolean; warmup_threshold: number | null
  last_snapshot_at: string | null; views_per_hour: number | null; delta_24h: number | null; delta_7d: number | null; campaign_ids: string[]
}
export interface CreatorStat {
  creator_id: string; ig_handle: string; followers_count: number | null; media_count: number | null
  account_status: 'pending' | 'readable' | 'unreadable'; unreadable_reason: string | null; last_fetched_at: string | null
  last_fetch_status: string | null; notes: string | null; posts: number; total_views: number | null; avg_views: number | null
  best_views: number | null; last_post_at: string | null; views_24h: number | null; views_7d: number | null
  active_days_30: number; trial_pending: boolean
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

export function useOverview() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['overview', current?.id],
    enabled: Boolean(current),
    queryFn: async (): Promise<Overview> => {
      const { data, error } = await supabase.rpc('workspace_overview', { p_ws: current!.id })
      if (error) throw error
      const o = data as Record<string, unknown>
      return {
        campaigns: Number(o.campaigns), creators: Number(o.creators), posts: Number(o.posts), views: num(o.views),
        views_24h: num(o.views_24h), views_7d: num(o.views_7d), active_creators_today: Number(o.active_creators_today),
        trial_pending: Number(o.trial_pending), needs_review: Number(o.needs_review),
      }
    },
  })
}

export function useViewsSeries(from: string, to: string) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['views-series', current?.id, from, to],
    enabled: Boolean(current),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('views_over_time', { p_ws: current!.id, p_from: from, p_to: to })
      if (error) throw error
      return (data as { day: string; views: number | null }[]).map((r) => ({ day: r.day, views: num(r.views) }))
    },
  })
}

export function usePostsSeries(from: string, to: string) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['posts-series', current?.id, from, to],
    enabled: Boolean(current),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('posts_per_day', { p_ws: current!.id, p_from: from, p_to: to })
      if (error) throw error
      return (data as { day: string; posts: number }[]).map((r) => ({ day: r.day, posts: Number(r.posts) }))
    },
  })
}

export function useCreatorStats() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['creator-stats', current?.id],
    enabled: Boolean(current),
    queryFn: async (): Promise<CreatorStat[]> => {
      const { data, error } = await supabase.from('creator_stats').select('*').eq('workspace_id', current!.id).limit(2000)
      if (error) throw error
      return (data ?? []).map((r) => ({
        ...r, posts: Number(r.posts), total_views: num(r.total_views), avg_views: num(r.avg_views), best_views: num(r.best_views),
        views_24h: num(r.views_24h), views_7d: num(r.views_7d), followers_count: num(r.followers_count), media_count: num(r.media_count),
        active_days_30: Number(r.active_days_30),
      })) as CreatorStat[]
    },
  })
}

export interface ReelFilters {
  campaignId?: string; creatorId?: string; from?: string; to?: string; format?: 'any' | 'untagged' | ReelFormat
  minViews?: number; kind?: 'any' | 'untagged' | 'trial' | 'grid'; status?: 'any' | 'active' | 'removed'
}
export const PAGE_SIZE = 50

type ReelSort = 'posted_at' | 'latest_views' | 'views_per_hour' | 'latest_likes' | 'latest_comments'

export function useReels(f: ReelFilters, page: number, sort: ReelSort = 'posted_at', limit = PAGE_SIZE) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['reels', current?.id, f, page, sort, limit],
    enabled: Boolean(current),
    placeholderData: (prev) => prev,
    queryFn: async () => {
      let q = supabase.from('reel_metrics').select('*', { count: 'exact' }).eq('workspace_id', current!.id)
      if (f.campaignId) q = q.contains('campaign_ids', [f.campaignId])
      if (f.creatorId) q = q.eq('creator_id', f.creatorId)
      if (f.from) q = q.gte('posted_at', `${f.from}T00:00:00+05:30`)
      if (f.to) q = q.lte('posted_at', `${f.to}T23:59:59.999+05:30`)
      if (f.format === 'untagged') q = q.is('format', null)
      else if (f.format && f.format !== 'any') q = q.eq('format', f.format)
      if (f.minViews) q = q.gte('latest_views', f.minViews)
      if (f.kind === 'untagged') q = q.is('is_trial', null)
      else if (f.kind === 'trial') q = q.eq('is_trial', true)
      else if (f.kind === 'grid') q = q.eq('is_trial', false)
      if (f.status === 'active') q = q.eq('status', 'active')
      else if (f.status === 'removed') q = q.eq('status', 'archived_or_removed')
      const { data, count, error } = await q
        .order(sort, { ascending: false, nullsFirst: false })
        .range(page * limit, page * limit + limit - 1)
      if (error) throw error
      return {
        rows: (data ?? []).map((r) => ({ ...r, latest_views: num(r.latest_views), latest_likes: num(r.latest_likes), latest_comments: num(r.latest_comments),
          views_per_hour: num(r.views_per_hour), warmup_threshold: num(r.warmup_threshold), delta_24h: num(r.delta_24h), delta_7d: num(r.delta_7d) })) as ReelMetric[],
        total: count ?? 0,
      }
    },
  })
}

export function useReelHistory(reelId: string | null) {
  return useQuery({
    queryKey: ['reel-history', reelId],
    enabled: Boolean(reelId),
    queryFn: async () => {
      const { data, error } = await supabase.from('reel_snapshots').select('fetched_at, view_count, like_count, comments_count')
        .eq('reel_id', reelId!).order('fetched_at', { ascending: true }).limit(1000)
      if (error) throw error
      return (data ?? []).map((r) => ({ fetched_at: r.fetched_at as string, views: num(r.view_count), likes: num(r.like_count), comments: num(r.comments_count) }))
    },
  })
}

export function useCreatorFollowers(creatorId: string | undefined) {
  return useQuery({
    queryKey: ['creator-followers', creatorId],
    enabled: Boolean(creatorId),
    queryFn: async () => {
      const { data, error } = await supabase.from('creator_snapshots').select('fetched_at, followers_count')
        .eq('creator_id', creatorId!).order('fetched_at', { ascending: true }).limit(1000)
      if (error) throw error
      return (data ?? []).map((r) => ({ fetched_at: r.fetched_at as string, followers: num(r.followers_count) }))
    },
  })
}

function useAfterReelEdit() {
  const qc = useQueryClient()
  return () => Promise.all(['reels', 'overview', 'creator-stats', 'campaign-data'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

/** Tags one or many posts. Format and trial/grid are always the user's decision. */
export function useTagReels() {
  const qc = useQueryClient()
  const done = useAfterReelEdit()
  return useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: { format?: ReelFormat | null; is_trial?: boolean | null } }) => {
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from('reels').update(patch).in('id', ids.slice(i, i + 200))
        if (error) throw error
      }
    },
    onMutate: ({ ids, patch }) => optimisticReelPatch(qc, ids, patch),
    onError: (_e, _v, snap) => undoReelPatch(qc, snap),
    onSettled: done,
  })
}

export function useCreatorNotes() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, notes }: { id: string; notes: string }) => {
      const { error } = await supabase.from('creators').update({ notes: notes.trim() || null }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['creator-stats'] }),
  })
}

export interface FormatRules { reaction_keywords: string[]; talking_head_keywords: string[] }
export function useFormatRules() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['format-rules', current?.id],
    enabled: Boolean(current),
    queryFn: async (): Promise<FormatRules> => {
      const { data, error } = await supabase.from('workspace_settings').select('reaction_keywords, talking_head_keywords').eq('workspace_id', current!.id).single()
      if (error) throw error
      return data as FormatRules
    },
  })
}
export function useSaveFormatRules() {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (r: FormatRules) => {
      const { error } = await supabase.from('workspace_settings').update({ ...r, updated_at: new Date().toISOString() }).eq('workspace_id', current!.id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['format-rules'] }),
  })
}
