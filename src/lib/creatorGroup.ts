import { creatorStatus } from '../../shared/metrics'
import type { CreatorStage } from '@/hooks/useCreators'

export type Group = 'active' | 'inactive' | 'paused' | 'dropped' | 'unreadable' | 'pending'
export const GROUP_LABEL: Record<Group, string> = { active: 'Active', inactive: 'Inactive', paused: 'Paused', dropped: 'Dropped', unreadable: 'Unreadable', pending: 'Pending' }

/** The one status a creator is shown under: the manual status if an Admin or Manager set one, otherwise the automatic one. */
export function groupOf(c: { account_status: string; trial_pending?: boolean; last_post_at: string | null }, stage: CreatorStage | undefined): Group {
  if (stage) return stage
  if (c.account_status === 'unreadable') return 'unreadable'
  if (c.account_status === 'pending') return 'pending'
  return creatorStatus({ account_status: c.account_status as never, trial_pending: c.trial_pending ?? false, last_post_at: c.last_post_at }) === 'inactive' ? 'inactive' : 'active'
}
