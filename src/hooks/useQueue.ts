import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useWorkspace } from './useWorkspace'

export interface QueueStatus {
  waiting: number
  paused_until: string | null
  usage_percent: number | null
  calls_last_hour: number
  budget_per_hour: number
  token_status: 'unknown' | 'ok' | 'error'
  last_tick_at: string | null
  token_checked_at: string | null
  token_valid: boolean | null
  token_expires_at: string | null
  data_access_expires_at: string | null
}

export function useQueueStatus() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['queue-status', current?.id],
    enabled: Boolean(current),
    refetchInterval: 30_000,
    queryFn: async (): Promise<QueueStatus> => {
      const { data, error } = await supabase.rpc('queue_status', { p_ws: current!.id })
      if (error) throw error
      return data as QueueStatus
    },
  })
}

/** Refresh requests join the same queue as scheduled fetches. The database enforces a 10 minute cooldown. */
export function useRefreshWorkspace() {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (): Promise<number> => {
      const { data, error } = await supabase.rpc('request_refresh_workspace', { p_ws: current!.id })
      if (error) throw error
      return data as number
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['queue-status'] }); qc.invalidateQueries({ queryKey: ['creators'] }) },
  })
}

/** Refresh only the creators in one campaign. Joins the same queue, with its own 10 minute cooldown per campaign. */
export function useRefreshCampaign(campaignId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (): Promise<number> => {
      const { data, error } = await supabase.rpc('request_refresh_campaign', { p_campaign: campaignId })
      if (error) throw error
      return data as number
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['queue-status'] }); qc.invalidateQueries({ queryKey: ['creators'] }); qc.invalidateQueries({ queryKey: ['campaign-data', campaignId] }) },
  })
}

/** Re-check accounts marked Unreadable (for example a private account that went public). A success makes them readable again. */
export function useRetryUnreadable() {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (): Promise<number> => {
      const { data, error } = await supabase.rpc('retry_unreadable', { p_ws: current!.id })
      if (error) throw error
      return data as number
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['queue-status'] }); qc.invalidateQueries({ queryKey: ['creators'] }) },
  })
}

export function useRefreshCreator() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (creatorId: string) => {
      const { error } = await supabase.rpc('request_refresh', { p_creator: creatorId })
      if (error) throw error
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['queue-status'] }) },
  })
}

/** Strips the Postgres prefix so users see "try again in 7 minutes". */
export function friendlyQueueError(e: unknown): string {
  const m = (e as Error).message ?? 'Something went wrong'
  return m.startsWith('cooldown: ') ? m.slice('cooldown: '.length) : m
}
