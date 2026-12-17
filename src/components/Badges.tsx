import { badgeFor } from '../../shared/metrics'
import { Pill } from './ui/pill'

export function ViewBadge({ views }: { views: number | null | undefined }) {
  const b = badgeFor(views)
  return b ? <Pill tone="brand">{b}</Pill> : null
}
