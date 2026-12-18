import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'
import { useWorkspace } from './useWorkspace'

export interface CreatorRow {
  id: string
  ig_handle: string
  followers_count: number | null
  media_count: number | null
  account_status: 'pending' | 'readable' | 'unreadable'
  unreadable_reason: string | null
  last_fetched_at: string | null
  last_fetch_status: string | null
  reels: { count: number }[]
}

export function useCreators() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['creators', current?.id],
    enabled: Boolean(current),
    queryFn: async (): Promise<CreatorRow[]> => {
      const { data, error } = await supabase
        .from('creators')
        .select('id, ig_handle, followers_count, media_count, account_status, unreadable_reason, last_fetched_at, last_fetch_status, reels(count)')
        .eq('workspace_id', current!.id)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as CreatorRow[]
    },
  })
}

/** Adds handles to the workspace. Handles already present are skipped, not duplicated. */
export function useAddCreators() {
  const { current } = useWorkspace()
  const { session } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (handles: string[]) => {
      if (!current || !session) throw new Error('No workspace')
      const rows = handles.map((ig_handle) => ({ workspace_id: current.id, ig_handle, created_by: session.user.id }))
      let added = 0
      for (let i = 0; i < rows.length; i += 200) {
        const { data, error } = await supabase
          .from('creators')
          .upsert(rows.slice(i, i + 200), { onConflict: 'workspace_id,ig_handle', ignoreDuplicates: true })
          .select('id')
        if (error) throw error
        added += data?.length ?? 0
      }
      return { added, skipped: handles.length - added }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['creators'] }),
  })
}

export type CreatorStage = 'active' | 'paused' | 'dropped'

/** Manual status. Only Admins and Managers can read it (database rule), so it is not even requested for anyone else. */
export function useCreatorStages(enabled: boolean) {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['creator-stages', current?.id],
    enabled: enabled && Boolean(current),
    queryFn: async () => {
      const { data, error } = await supabase.from('creator_stage').select('creator_id, stage').eq('workspace_id', current!.id)
      if (error) throw error
      return new Map((data ?? []).map((r) => [r.creator_id as string, r.stage as CreatorStage]))
    },
  })
}

export function useSetCreatorStage() {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ creatorId, stage }: { creatorId: string; stage: CreatorStage | 'auto' }) => {
      if (stage === 'auto') {
        const { error } = await supabase.from('creator_stage').delete().eq('creator_id', creatorId)
        if (error) throw error
      } else {
        const { error } = await supabase.from('creator_stage').upsert({ creator_id: creatorId, workspace_id: current!.id, stage, updated_at: new Date().toISOString() }, { onConflict: 'creator_id' })
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['creator-stages'] }),
  })
}

export function useDeleteCreator() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (creatorId: string) => {
      const { error } = await supabase.from('creators').delete().eq('id', creatorId)
      if (error) throw error
    },
    onSuccess: () => { for (const k of ['creator-stats', 'creators', 'creator-stages', 'campaign-data', 'queue-status']) qc.invalidateQueries({ queryKey: [k] }) },
  })
}
