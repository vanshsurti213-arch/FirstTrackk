import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useWorkspace } from './useWorkspace'

export interface DashFilters {
  campaignId: string | null
  creatorId: string | null
  format: 'reaction' | 'talking_head' | 'untagged' | null
  kind: 'trial' | 'grid' | 'untagged' | null
}
export const NO_FILTERS: DashFilters = { campaignId: null, creatorId: null, format: null, kind: null }
export const activeFilterCount = (f: DashFilters) => [f.campaignId, f.creatorId, f.format, f.kind].filter(Boolean).length

const n = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

const args = (ws: string, f: DashFilters) => ({ p_ws: ws, p_campaign: f.campaignId, p_creator: f.creatorId, p_format: f.format, p_kind: f.kind })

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

/** Total tracked views at the end of each IST day, plus the day-over-day gain. A day with no snapshot yet is null, never 0. */
export function useDashSeries(f: DashFilters, from: string, to: string) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['dash-series', current?.id, f, from, to],
    enabled: Boolean(current),
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<DayPoint[]> => {
      const { data, error } = await supabase.rpc('views_over_time_filtered', { ...args(current!.id, f), p_from: from, p_to: to })
      if (error) throw error
      const rows = (data as { day: string; views: number | null }[]).map((r) => ({ day: r.day, total: n(r.views) }))
      const first = rows.findIndex((r) => r.total !== null)
      return (first < 0 ? [] : rows.slice(first)).map((r, i, a) => ({
        ...r,
        daily: i > 0 && r.total !== null && a[i - 1].total !== null ? r.total - (a[i - 1].total as number) : null,
      }))
    },
  })
}
