import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { MemberRole } from '@/lib/roles'
import { useWorkspace } from './useWorkspace'

export interface Member { id: string; user_id: string; role: MemberRole; email: string | null; full_name: string | null; created_at: string }

export function useTeam() {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['team', current?.id],
    enabled: Boolean(current),
    queryFn: async (): Promise<Member[]> => {
      const { data, error } = await supabase.from('team_members').select('id, user_id, role, created_at').eq('workspace_id', current!.id).order('created_at')
      if (error) throw error
      const ids = (data ?? []).map((m) => m.user_id as string)
      const p = ids.length ? await supabase.from('profiles').select('id, email, full_name').in('id', ids) : { data: [], error: null }
      if (p.error) throw p.error
      const prof = new Map((p.data ?? []).map((x) => [x.id as string, x]))
      return (data ?? []).map((m) => ({ ...(m as { id: string; user_id: string; role: MemberRole; created_at: string }), email: (prof.get(m.user_id as string)?.email as string) ?? null, full_name: (prof.get(m.user_id as string)?.full_name as string) ?? null }))
    },
  })
}

export function useSetRole() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, role }: { id: string; role: MemberRole }) => {
      const { error } = await supabase.from('team_members').update({ role }).eq('id', id)
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['team'] }),
  })
}

export function useRemoveMember() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('team_members').delete().eq('id', id)
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['team'] }),
  })
}

export function useInvite() {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ email, role }: { email: string; role: MemberRole }) => {
      const { data, error } = await supabase.functions.invoke('invite-member', {
        body: { workspace_id: current!.id, email, role, redirect_to: `${window.location.origin}/reset-password` },
      })
      if (error) {
        // The function answers with a readable message in the body; show it instead of a generic failure.
        const res = (error as { context?: Response }).context
        const msg = res ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null
        throw new Error(msg ?? 'The invite could not be sent.')
      }
      return data as { ok: boolean; invited: boolean }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['team'] }),
  })
}

export interface ShareLink { id: string; label: string | null; expires_at: string; revoked_at: string | null; created_at: string; last_viewed_at: string | null; view_count: number }

export function useShareLinks(campaignId: string) {
  return useQuery({
    queryKey: ['share-links', campaignId],
    queryFn: async () => {
      const { data, error } = await supabase.from('share_links').select('id, label, expires_at, revoked_at, created_at, last_viewed_at, view_count')
        .eq('campaign_id', campaignId).order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as ShareLink[]
    },
  })
}

export function useCreateShareLink(campaignId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ days, label }: { days: number; label: string }) => {
      const { data, error } = await supabase.rpc('create_share_link', { p_campaign: campaignId, p_days: days, p_label: label })
      if (error) throw error
      return data as { id: string; token: string; expires_at: string }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['share-links', campaignId] }),
  })
}

export function useRevokeShareLink(campaignId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('revoke_share_link', { p_id: id })
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['share-links', campaignId] }),
  })
}

export function useCampaignAccess(campaignId: string) {
  return useQuery({
    queryKey: ['campaign-access', campaignId],
    queryFn: async () => {
      const { data, error } = await supabase.from('campaign_access').select('user_id').eq('campaign_id', campaignId)
      if (error) throw error
      return new Set((data ?? []).map((r) => r.user_id as string))
    },
  })
}

export function useToggleAccess(campaignId: string) {
  const { current } = useWorkspace()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, on }: { userId: string; on: boolean }) => {
      const q = on
        ? supabase.from('campaign_access').insert({ workspace_id: current!.id, campaign_id: campaignId, user_id: userId })
        : supabase.from('campaign_access').delete().eq('campaign_id', campaignId).eq('user_id', userId)
      const { error } = await q
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['campaign-access', campaignId] }),
  })
}
