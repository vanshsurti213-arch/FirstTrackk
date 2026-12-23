import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { istDay, istDaysAgo } from '@/lib/format'
import { useWorkspace } from './useWorkspace'

export interface DashFilters {
  campaignId: string | null
  creatorId: string | null
  format: 'reaction' | 'talking_head' | 'untagged' | null
}
export const NO_FILTERS: DashFilters = { campaignId: null, creatorId: null, format: null }
export const activeFilterCount = (f: DashFilters) => [f.campaignId, f.creatorId, f.format].filter(Boolean).length

const n = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

const args = (ws: string, f: DashFilters) => ({ p_ws: ws, p_campaign: f.campaignId, p_creator: f.creatorId, p_format: f.format })

export interface DashSummary {
  videos: number; views: number | null; likes: number | null; comments: number | null; avg_views: number | null
  views_24h: number | null; engagement: number | null; comment_rate: number | null
}

export function useDashSummary(f: DashFilters) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['dash-summary', current?.id, f],
    enabled: Boolean(current),
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<DashSummary> => {
      const { data, error } = await supabase.rpc('dashboard_summary', args(current!.id, f))
      if (error) throw error
      const o = data as Record<string, unknown>
      return {
        videos: Number(o.videos), views: n(o.views), likes: n(o.likes), comments: n(o.comments), avg_views: n(o.avg_views),
        views_24h: n(o.views_24h), engagement: n(o.engagement), comment_rate: n(o.comment_rate),
      }
    },
  })
}

export type DayPoint = { day: string; total: number | null; daily: number | null }

/** Total tracked views at the end of each IST day, plus the real day-over-day gain (posts already tracked the day before).
 * The chart starts on the first day we hold a snapshot for the filtered posts, so it adapts per campaign or creator. */
export function useDashSeries(f: DashFilters) {
  const { current } = useWorkspace()
  const to = istDay()
  const from = istDaysAgo(729)
  return useQuery({
    queryKey: ['dash-series', current?.id, f, to],
    enabled: Boolean(current),
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<DayPoint[]> => {
      const { data, error } = await supabase.rpc('views_over_time_filtered', { ...args(current!.id, f), p_from: from, p_to: to })
      if (error) throw error
      return (data as { day: string; views: number | null; gained: number | null }[]).map((r) => ({ day: r.day, total: n(r.views), daily: n(r.gained) }))
    },
  })
}

export type PostDayPoint = { day: string; posts: number; views: number | null }

/** Views of the posts published on each IST day, from the first post ever made. Only days with posts appear. */
export function useViewsByPostDate(f: DashFilters) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['dash-by-post-date', current?.id, f],
    enabled: Boolean(current),
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<PostDayPoint[]> => {
      const { data, error } = await supabase.rpc('views_by_post_date', args(current!.id, f))
      if (error) throw error
      return (data as { day: string; posts: number; views: number | null }[]).map((r) => ({ day: r.day, posts: Number(r.posts), views: n(r.views) }))
    },
  })
}
