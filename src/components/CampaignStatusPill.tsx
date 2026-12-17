import { Pill } from './ui/pill'
import type { CampaignStatus } from '@/hooks/useCampaigns'

const MAP: Record<CampaignStatus, { label: string; tone: 'neutral' | 'brand' | 'warn' | 'danger' }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  active: { label: 'Active', tone: 'brand' },
  paused: { label: 'Paused', tone: 'warn' },
  ended: { label: 'Ended', tone: 'danger' },
}
export function CampaignStatusPill({ status }: { status: CampaignStatus }) {
  return <Pill tone={MAP[status].tone}>{MAP[status].label}</Pill>
}
