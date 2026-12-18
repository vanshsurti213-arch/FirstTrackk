import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'

export interface AccessRequest {
  id: string
  email: string
  full_name: string | null
  note: string | null
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
  decided_at: string | null
}

// True only for the platform owner(s) who approve access to FirstTrackk.
export function useIsPlatformAdmin() {
  const { session } = useAuth()
  const uid = session?.user.id
  return useQuery({
    queryKey: ['platform-admin', uid],
    enabled: Boolean(uid),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { count, error } = await supabase.from('platform_admins').select('user_id', { count: 'exact', head: true }).eq('user_id', uid!)
      if (error) throw error
      return (count ?? 0) > 0
    },
  })
}

export function useAccessRequests() {
  return useQuery({
    queryKey: ['access-requests'],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('access_requests').select('id, email, full_name, note, status, created_at, decided_at').order('created_at', { ascending: false }).limit(500)
      if (error) throw error
      return (data ?? []) as AccessRequest[]
    },
  })
}

export function useDecideAccess() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { id: string; status: AccessRequest['status'] }) => {
      const { error } = await supabase.rpc('decide_access', { p_id: v.id, p_status: v.status })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['access-requests'] }),
  })
}

export async function joinWaitlist(email: string, name: string, note: string) {
  const { error } = await supabase.rpc('join_waitlist', { p_email: email, p_name: name, p_note: note })
  if (error) throw new Error(error.message)
}
