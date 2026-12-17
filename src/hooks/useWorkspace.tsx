import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { MemberRole } from '@/lib/roles'
import { useAuth } from './useAuth'

export interface WorkspaceMembership {
  id: string
  name: string
  role: MemberRole
}

interface WorkspaceState {
  loading: boolean
  workspaces: WorkspaceMembership[]
  current: WorkspaceMembership | null
  setCurrentId: (id: string) => void
  createWorkspace: (name: string) => Promise<void>
}

const WorkspaceContext = createContext<WorkspaceState | null>(null)
const STORAGE_KEY = 'ff.workspace'

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const [currentId, setId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY))

  const { data, isLoading } = useQuery({
    queryKey: ['memberships', session?.user.id],
    enabled: Boolean(session),
    queryFn: async (): Promise<WorkspaceMembership[]> => {
      const { data, error } = await supabase
        .from('team_members')
        .select('role, workspaces ( id, name )')
        .order('created_at')
      if (error) throw error
      return (data ?? []).flatMap((row) => {
        const ws = Array.isArray(row.workspaces) ? row.workspaces[0] : row.workspaces
        return ws ? [{ id: ws.id, name: ws.name, role: row.role as MemberRole }] : []
      })
    },
  })

  const workspaces = data ?? []
  const current = workspaces.find((w) => w.id === currentId) ?? workspaces[0] ?? null

  const value: WorkspaceState = {
    loading: isLoading,
    workspaces,
    current,
    setCurrentId: (id) => {
      localStorage.setItem(STORAGE_KEY, id)
      setId(id)
    },
    createWorkspace: async (name) => {
      const { data: id, error } = await supabase.rpc('create_workspace', { ws_name: name })
      if (error) throw error
      await qc.invalidateQueries({ queryKey: ['memberships'] })
      localStorage.setItem(STORAGE_KEY, id as string)
      setId(id as string)
    },
  }
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace outside WorkspaceProvider')
  return ctx
}
