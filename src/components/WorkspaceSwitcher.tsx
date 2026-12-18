import { useWorkspace } from '@/hooks/useWorkspace'
import { ROLE_LABEL } from '@/lib/roles'

// Switching workspaces is hidden for now: each person works in one workspace. Only their role is shown.
export function WorkspaceSwitcher() {
  const { current } = useWorkspace()
  if (!current) return null
  return <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">{ROLE_LABEL[current.role]}</span>
}
