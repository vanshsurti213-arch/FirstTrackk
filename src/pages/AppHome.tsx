import { Card } from '@/components/ui/card'
import { useWorkspace } from '@/hooks/useWorkspace'

// Phase 1 landing inside the app. The real dashboard arrives in phase 6.
export default function AppHome() {
  const { current, loading } = useWorkspace()
  if (loading) return <div className="h-24 animate-pulse rounded-2xl bg-line/60" />
  return (
    <Card className="p-6">
      <h1 className="text-2xl font-bold">{current?.name ?? 'No workspace'}</h1>
      <p className="mt-1 text-sm text-muted">
        You are signed in. Campaigns, creators and posts arrive in the next phases.
      </p>
    </Card>
  )
}
