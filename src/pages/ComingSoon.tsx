import { Card } from '@/components/ui/card'

export default function ComingSoon({ title }: { title: string }) {
  return (
    <Card className="p-6">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-1 text-sm text-muted">Not built yet. See PROGRESS.md for the phase plan.</p>
    </Card>
  )
}
