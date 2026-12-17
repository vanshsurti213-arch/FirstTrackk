import { useWorkspace } from '@/hooks/useWorkspace'
import { ROLE_LABEL } from '@/lib/roles'

export function WorkspaceSwitcher() {
  const { workspaces, current, setCurrentId, createWorkspace } = useWorkspace()
  if (!current) return null

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Workspace"
        className="h-9 rounded-xl border border-line bg-surface px-3 text-sm font-semibold"
        value={current.id}
        onChange={async (e) => {
          if (e.target.value === '__new') {
            const name = window.prompt('New workspace name')?.trim()
            if (name) await createWorkspace(name)
          } else setCurrentId(e.target.value)
        }}
      >
        {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        <option value="__new">+ New workspace…</option>
      </select>
      <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">{ROLE_LABEL[current.role]}</span>
    </div>
  )
}
