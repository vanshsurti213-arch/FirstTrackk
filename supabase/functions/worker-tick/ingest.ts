// GENERATED from /shared by scripts/sync-edge.ts. Do not edit here; edit /shared and run `npm run sync:edge`.
// Writes a fetch result into Postgres. Runs server-side with the service role key
// (scripts now, an Edge Function in phase 5). Never imported by the browser bundle.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FetchResult, Reel } from './meta.ts'

export const MISS_THRESHOLD = 2

export interface CreatorRef {
  id: string
  workspace_id: string
  ig_handle: string
}

export interface ExistingReel {
  id: string
  ig_media_id: string
  status: 'active' | 'archived_or_removed'
  missed_fetches: number
  posted_at: string | null
  latest_views: number | null
  latest_likes: number | null
  latest_comments: number | null
}

export interface MissUpdate {
  id: string
  missed_fetches: number
  status: 'active' | 'archived_or_removed'
}

/**
 * Spec rule: a vanished reel becomes archived_or_removed only after 2 successful fetches miss it,
 * and only if it should have been inside the fetched window. Last views are kept (never touched here).
 */
export function planMisses(
  existing: ExistingReel[],
  seenIds: Set<string>,
  complete: boolean,
  oldestPostedAt: string | null,
  threshold = MISS_THRESHOLD,
): MissUpdate[] {
  const out: MissUpdate[] = []
  for (const r of existing) {
    if (r.status !== 'active' || seenIds.has(r.ig_media_id)) continue
    const inWindow =
      complete || (oldestPostedAt !== null && r.posted_at !== null && r.posted_at >= oldestPostedAt)
    if (!inWindow) continue
    const missed = r.missed_fetches + 1
    out.push({ id: r.id, missed_fetches: missed, status: missed >= threshold ? 'archived_or_removed' : 'active' })
  }
  return out
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}

export async function ingestCreator(
  sb: SupabaseClient,
  creator: CreatorRef,
  result: FetchResult,
  now: Date = new Date(),
): Promise<void> {
  const iso = now.toISOString()

  if (!result.ok) {
    must(await sb.from('fetch_logs').insert({
      workspace_id: creator.workspace_id, creator_id: creator.id, handle: creator.ig_handle,
      started_at: iso, ok: false, kind: result.kind, meta_code: result.metaCode,
      meta_subcode: result.metaSubcode, message: result.message, usage_percent: result.usage.maxPercent,
    }), 'insert fetch_log')
    // Hard rule: only an account-level failure marks Unreadable. Rate limits, token errors,
    // transient and unknown failures leave account_status untouched.
    const patch: Record<string, unknown> = { last_attempt_at: iso, last_fetch_status: result.kind }
    if (result.kind === 'unreadable') {
      patch.account_status = 'unreadable'
      patch.unreadable_reason = result.message
    }
    must(await sb.from('creators').update(patch).eq('id', creator.id), 'update creator')
    return
  }

  const existing = must(
    await sb.from('reels')
      .select('id, ig_media_id, status, missed_fetches, posted_at, latest_views, latest_likes, latest_comments')
      .eq('creator_id', creator.id),
    'load existing reels',
  ) as ExistingReel[]
  const byMedia = new Map(existing.map((r) => [r.ig_media_id, r]))

  // Upsert reel metadata. Tags (format, is_trial) are never in this payload, so user tagging survives.
  // A null metric keeps the previous value instead of overwriting it.
  const rows = result.reels.map((r: Reel) => {
    const prev = byMedia.get(r.igMediaId)
    return {
      workspace_id: creator.workspace_id,
      creator_id: creator.id,
      ig_media_id: r.igMediaId,
      caption: r.caption,
      media_type: r.mediaType,
      product_type: r.productType,
      permalink: r.permalink,
      posted_at: r.postedAt,
      status: 'active',
      missed_fetches: 0,
      last_seen_at: iso,
      latest_views: r.viewCount ?? prev?.latest_views ?? null,
      latest_likes: r.likeCount ?? prev?.latest_likes ?? null,
      latest_comments: r.commentsCount ?? prev?.latest_comments ?? null,
    }
  })
  const saved: { id: string; ig_media_id: string }[] = []
  for (let i = 0; i < rows.length; i += 100) {
    saved.push(...(must(
      await sb.from('reels').upsert(rows.slice(i, i + 100), { onConflict: 'workspace_id,ig_media_id' }).select('id, ig_media_id'),
      'upsert reels',
    ) ?? []))
  }
  const idByMedia = new Map(saved.map((r) => [r.ig_media_id, r.id]))

  // Append-only snapshots: one per fetched reel per run. Null stays null.
  const snaps = result.reels.flatMap((r) => {
    const reelId = idByMedia.get(r.igMediaId)
    return reelId
      ? [{ workspace_id: creator.workspace_id, reel_id: reelId, fetched_at: iso, view_count: r.viewCount, like_count: r.likeCount, comments_count: r.commentsCount }]
      : []
  })
  for (let i = 0; i < snaps.length; i += 200) {
    must(await sb.from('reel_snapshots').insert(snaps.slice(i, i + 200)), 'insert reel snapshots')
  }

  const seen = new Set(result.reels.map((r) => r.igMediaId))
  for (const u of planMisses(existing, seen, result.complete, result.oldestPostedAt)) {
    must(await sb.from('reels').update({ missed_fetches: u.missed_fetches, status: u.status }).eq('id', u.id), 'update missed reel')
  }

  must(await sb.from('creator_snapshots').insert({
    workspace_id: creator.workspace_id, creator_id: creator.id, fetched_at: iso,
    followers_count: result.profile.followersCount, media_count: result.profile.mediaCount,
  }), 'insert creator snapshot')

  must(await sb.from('creators').update({
    followers_count: result.profile.followersCount ?? undefined,
    media_count: result.profile.mediaCount ?? undefined,
    account_status: 'readable', unreadable_reason: null,
    last_fetched_at: iso, last_attempt_at: iso,
    last_fetch_status: result.partialError ? result.partialError.kind : 'ok',
  }).eq('id', creator.id), 'update creator')

  must(await sb.from('fetch_logs').insert({
    workspace_id: creator.workspace_id, creator_id: creator.id, handle: creator.ig_handle,
    started_at: iso, ok: true, kind: result.partialError ? result.partialError.kind : 'ok',
    message: result.partialError?.message ?? null, posts_fetched: result.reels.length,
    pages: result.pages, usage_percent: result.usage.maxPercent,
  }), 'insert fetch_log')
}
