import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from './ui/button'
import { friendlyQueueError, useRefreshWorkspace } from '@/hooks/useQueue'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'

export function RefreshButton() {
  const { current } = useWorkspace()
  const refresh = useRefreshWorkspace()
  const [msg, setMsg] = useState<string | null>(null)
  if (!canWrite(current?.role)) return null
  return (
    <div className="flex items-center gap-2">
      {msg && <span role="status" className="hidden max-w-60 truncate text-xs text-muted sm:inline" title={msg}>{msg}</span>}
      <Button variant="outline" size="sm" aria-label="Refresh creators" disabled={refresh.isPending}
        onClick={async () => {
          setMsg(null)
          try { const n = await refresh.mutateAsync(); setMsg(`Queued ${n} creator${n === 1 ? '' : 's'}. They refresh as Meta's quota allows.`) }
          catch (e) { setMsg(friendlyQueueError(e)) }
        }}>
        <RefreshCw size={14} className={refresh.isPending ? 'animate-spin' : ''} /> <span className="hidden sm:inline">Refresh</span>
      </Button>
    </div>
  )
}
