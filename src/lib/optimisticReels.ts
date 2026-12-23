import type { QueryClient, QueryKey } from '@tanstack/react-query'

type Patch = { format?: 'reaction' | 'talking_head' | null; is_trial?: boolean | null }
type Row = { id: string }
const apply = <T extends Row>(rows: T[], ids: Set<string>, patch: Patch) => rows.map((r) => (ids.has(r.id) ? { ...r, ...patch } : r))

/** Shows a tag change on screen at once (every cached list that holds these posts) and returns what is needed to undo it. */
export async function optimisticReelPatch(qc: QueryClient, ids: string[], patch: Patch) {
  await Promise.all([qc.cancelQueries({ queryKey: ['reels'] }), qc.cancelQueries({ queryKey: ['campaign-data'] })])
  const snapshot: [QueryKey, unknown][] = [...qc.getQueriesData({ queryKey: ['reels'] }), ...qc.getQueriesData({ queryKey: ['campaign-data'] })]
  const set = new Set(ids)
  qc.setQueriesData<{ rows: Row[] }>({ queryKey: ['reels'] }, (old) => (old ? { ...old, rows: apply(old.rows, set, patch) } : old))
  qc.setQueriesData<{ reels: Row[] }>({ queryKey: ['campaign-data'] }, (old) => (old ? { ...old, reels: apply(old.reels, set, patch) } : old))
  return snapshot
}

export function undoReelPatch(qc: QueryClient, snapshot: [QueryKey, unknown][] | undefined) {
  for (const [key, data] of snapshot ?? []) qc.setQueryData(key, data)
}
