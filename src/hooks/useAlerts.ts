import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useWorkspace } from './useWorkspace'

export interface AlertRow {
  id: string
  type: 'new_post' | 'viral_spike' | 'warmup_crossed' | 'warmup_low' | 'no_post' | 'unreadable' | 'token_expiring' | 'token_error'
  severity: 'info' | 'warning' | 'critical'
  title: string
  body: string | null
  creator_id: string | null
  reel_id: string | null
  created_at: string
  read_at: string | null
}

export function useAlerts(limit = 50) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['alerts', current?.id, limit],
    enabled: Boolean(current),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('alerts').select('id, type, severity, title, body, creator_id, reel_id, created_at, read_at')
        .eq('workspace_id', current!.id).order('created_at', { ascending: false }).limit(limit)
      if (error) throw error
      return (data ?? []) as AlertRow[]
    },
  })
}

export function useUnreadAlertCount() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['alerts-unread', current?.id],
    enabled: Boolean(current),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase.from('alerts').select('id', { count: 'exact', head: true }).eq('workspace_id', current!.id).is('read_at', null)
      if (error) throw error
      return count ?? 0
    },
  })
}

export function useMarkAlertsRead() {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[] | 'all') => {
      let q = supabase.from('alerts').update({ read_at: new Date().toISOString() }).eq('workspace_id', current!.id).is('read_at', null)
      if (ids !== 'all') q = q.in('id', ids)
      const { error } = await q
      if (error) throw error
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['alerts'] }), qc.invalidateQueries({ queryKey: ['alerts-unread'] })]),
  })
}

export function useWorkspaceSettings() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['workspace-settings', current?.id],
    enabled: Boolean(current),
    queryFn: async () => {
      const { data, error } = await supabase.from('workspace_settings')
        .select('refresh_frequency_minutes, viral_spike_views_per_hour, no_post_days, notify_email').eq('workspace_id', current!.id).single()
      if (error) throw error
      return data as { refresh_frequency_minutes: number; viral_spike_views_per_hour: number; no_post_days: number; notify_email: boolean }
    },
  })
}

export function useSaveSettings() {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (patch: Partial<{ refresh_frequency_minutes: number; viral_spike_views_per_hour: number; no_post_days: number; notify_email: boolean }>) => {
      const { error } = await supabase.from('workspace_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('workspace_id', current!.id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workspace-settings'] }),
  })
}
