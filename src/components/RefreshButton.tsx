import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from './ui/button'
import { friendlyQueueError, useRefreshCampaign, useRefreshWorkspace } from '@/hooks/useQueue'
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
      <Button variant="outline" size="sm" aria-label="Refresh all creators" title="Refresh every creator in the workspace. To refresh one campaign only, use the button on that campaign." disabled={refresh.isPending}
        onClick={async () => {
          setMsg(null)
          try { const n = await refresh.mutateAsync(); setMsg(`Queued ${n} creator${n === 1 ? '' : 's'}. They refresh as Meta's quota allows.`) }
          catch (e) { setMsg(friendlyQueueError(e)) }
        }}>
        <RefreshCw size={14} className={refresh.isPending ? 'animate-spin' : ''} /> <span className="hidden sm:inline">Refresh all</span>
      </Button>
    </div>
  )
}

/** Refreshes only this campaign's creators, so results arrive much sooner than a workspace-wide refresh. */
export function RefreshCampaignButton({ campaignId }: { campaignId: string }) {
  const { current } = useWorkspace()
  const refresh = useRefreshCampaign(campaignId)
  const [msg, setMsg] = useState<string | null>(null)
  if (!canWrite(current?.role)) return null
  return (
    <div className="flex items-center gap-2">
      {msg && <span role="status" className="max-w-60 truncate text-xs text-muted" title={msg}>{msg}</span>}
      <Button variant="outline" disabled={refresh.isPending}
        onClick={async () => {
          setMsg(null)
          try { const n = await refresh.mutateAsync(); setMsg(n === 0 ? 'No readable creators to refresh.' : `Queued ${n} creator${n === 1 ? '' : 's'} from this campaign.`) }
          catch (e) { setMsg(friendlyQueueError(e)) }
        }}>
        <RefreshCw size={16} className={refresh.isPending ? 'animate-spin' : ''} /> Refresh campaign
      </Button>
    </div>
  )
}
