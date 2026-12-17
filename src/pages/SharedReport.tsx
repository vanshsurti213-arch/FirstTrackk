import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { CampaignReportView } from '@/components/CampaignReportView'
import { useSharedReport } from '@/hooks/useReport'
import { formatIST } from '@/lib/format'

/** Public, read-only page for a share link. No login. */
export default function SharedReport() {
  const { token } = useParams()
  const { data, isLoading, isError } = useSharedReport(token)
  useEffect(() => {
    const m = document.createElement('meta')
    m.name = 'robots'; m.content = 'noindex, nofollow'
    document.head.appendChild(m)
    return () => { document.head.removeChild(m) }
  }, [])
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface px-4 py-3"><Logo /></header>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        {isLoading && <div className="h-40 animate-pulse rounded-2xl bg-line/60" />}
        {(isError || (!isLoading && !data)) && (
          <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
            <h1 className="text-xl font-bold">This link is not available</h1>
            <p className="mt-2 text-sm text-muted">It may have expired or been turned off. Ask whoever sent it for a new link.</p>
          </div>
        )}
        {data && (<>
          <CampaignReportView report={data} />
          {data.link_expires_at && <p className="mt-4 text-xs text-muted">This link works until {formatIST(data.link_expires_at)} IST.</p>}
        </>)}
      </main>
    </div>
  )
}
