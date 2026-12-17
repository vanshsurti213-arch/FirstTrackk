// GENERATED from /shared by scripts/sync-edge.ts. Do not edit here; edit /shared and run `npm run sync:edge`.
// Meta Graph API Business Discovery client.
// Pure TypeScript with no Node or Deno imports, so scripts, tests and Edge Functions can share it.
// The token is only ever sent in an Authorization header and is redacted from every error string.

export const GRAPH_VERSION = 'v27.0'
export const DEFAULT_IG_BUSINESS_ID = '17841446200596671'

export const MEDIA_FIELDS =
  'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,view_count'

export interface Reel {
  igMediaId: string
  caption: string | null
  mediaType: string | null
  productType: string | null
  permalink: string | null
  postedAt: string | null
  likeCount: number | null
  commentsCount: number | null
  viewCount: number | null
}

export interface CreatorProfile {
  username: string
  followersCount: number | null
  mediaCount: number | null
}

export interface Usage {
  /** Highest percentage across Meta's usage headers, or null if none were sent. */
  maxPercent: number | null
  raw: Record<string, unknown>
}

export type FetchFailureKind =
  | 'unreadable' // private, personal, renamed or deleted account: safe to mark Unreadable
  | 'rate_limited' // NEVER mark Unreadable
  | 'token_error' // NEVER mark Unreadable
  | 'transient' // network or 5xx after retries: NEVER mark Unreadable
  | 'unknown' // unrecognised Meta error: NEVER mark Unreadable, needs a human look

export type FetchResult =
  | {
      ok: true
      profile: CreatorProfile
      reels: Reel[]
      usage: Usage
      rawFieldsSeen: string[]
      pages: number
      /** True when Meta said there are no more pages. False when we stopped early (page cap or a later-page error). */
      complete: boolean
      /** Timestamp of the oldest post fetched. Posts older than this were NOT in the fetched window. */
      oldestPostedAt: string | null
      /** Set when a later page failed; the first page(s) are still returned. */
      partialError: { kind: FetchFailureKind; message: string } | null
    }
  | {
      ok: false
      kind: FetchFailureKind
      message: string
      metaCode: number | null
      metaSubcode: number | null
      retryAfterSec: number | null
      usage: Usage
    }

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80002, 80006])
const TOKEN_CODES = new Set([190, 102, 463, 467])

export function redact(text: string, token: string | undefined): string {
  let out = text.replace(/access_token=[^&\s"']+/gi, 'access_token=[redacted]')
  out = out.replace(/Bearer\s+[A-Za-z0-9_\-.]+/g, 'Bearer [redacted]')
  if (token) out = out.split(token).join('[redacted]')
  return out
}

export function parseUsage(headers: { get(name: string): string | null }): Usage {
  const raw: Record<string, unknown> = {}
  let max: number | null = null
  const take = (v: unknown) => {
    if (typeof v === 'number' && (max === null || v > max)) max = v
  }
  for (const name of ['x-app-usage', 'x-business-use-case-usage']) {
    const value = headers.get(name)
    if (!value) continue
    try {
      const parsed: unknown = JSON.parse(value)
      raw[name] = parsed
      const walk = (o: unknown) => {
        if (Array.isArray(o)) o.forEach(walk)
        else if (o && typeof o === 'object') {
          for (const [k, v] of Object.entries(o)) {
            if (['call_count', 'total_cputime', 'total_time'].includes(k)) take(v)
            else walk(v)
          }
        }
      }
      walk(parsed)
    } catch {
      // ignore unparsable header
    }
  }
  return { maxPercent: max, raw }
}

/** True when usage is close enough to the limit that callers should slow down. */
export function shouldSlowDown(usage: Usage, threshold = 80): boolean {
  return usage.maxPercent !== null && usage.maxPercent >= threshold
}

interface MetaErrorBody {
  error?: { message?: string; code?: number; error_subcode?: number; type?: string }
}

export function classifyError(
  httpStatus: number,
  body: MetaErrorBody | null,
): { kind: FetchFailureKind; code: number | null; subcode: number | null } {
  const code = body?.error?.code ?? null
  const subcode = body?.error?.error_subcode ?? null
  const message = (body?.error?.message ?? '').toLowerCase()

  if (httpStatus === 429 || (code !== null && RATE_LIMIT_CODES.has(code))) {
    return { kind: 'rate_limited', code, subcode }
  }
  if (httpStatus === 401 || (code !== null && TOKEN_CODES.has(code))) {
    return { kind: 'token_error', code, subcode }
  }
  // Business Discovery answers "Invalid user id" (code 110) when the target is not a
  // public Business/Creator account, or does not exist. Only these are treated as unreadable.
  if (
    code === 110 ||
    (code === 100 && /invalid user id|cannot be found|does not exist|not a business/.test(message))
  ) {
    return { kind: 'unreadable', code, subcode }
  }
  if (httpStatus >= 500) return { kind: 'transient', code, subcode }
  return { kind: 'unknown', code, subcode }
}

export interface FetchOptions {
  token: string
  igBusinessId?: string
  limit?: number
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  maxRetries?: number
  /** Pages of `limit` posts to fetch at most. Default 2 (100 posts). Each page costs one API call. */
  maxPages?: number
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}
function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null
}

export function normaliseReel(m: Record<string, unknown>): Reel | null {
  const id = str(m.id)
  if (!id) return null
  return {
    igMediaId: id,
    caption: str(m.caption),
    mediaType: str(m.media_type),
    productType: str(m.media_product_type),
    permalink: str(m.permalink),
    postedAt: str(m.timestamp),
    likeCount: num(m.like_count), // null when hidden or absent, never 0
    commentsCount: num(m.comments_count),
    viewCount: num(m.view_count),
  }
}

type PageResult =
  | { ok: true; bd: Record<string, unknown>; usage: Usage }
  | Extract<FetchResult, { ok: false }>

async function fetchPage(clean: string, after: string | null, opts: FetchOptions): Promise<PageResult> {
  const doFetch = opts.fetchImpl ?? fetch
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const maxRetries = opts.maxRetries ?? 3
  const limit = opts.limit ?? 50
  const afterPart = after ? `.after(${after})` : ''
  const fields =
    `business_discovery.username(${clean}){username,followers_count,media_count,` +
    `media.limit(${limit})${afterPart}{${MEDIA_FIELDS}}}`
  const url =
    `https://graph.facebook.com/${GRAPH_VERSION}/${opts.igBusinessId ?? DEFAULT_IG_BUSINESS_ID}` +
    `?fields=${encodeURIComponent(fields)}`

  let lastUsage: Usage = { maxPercent: null, raw: {} }
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await doFetch(url, { headers: { Authorization: `Bearer ${opts.token}` } })
    } catch (e) {
      if (attempt < maxRetries) {
        await sleep(1000 * 2 ** attempt)
        continue
      }
      return { ok: false, kind: 'transient', message: redact(`Network error: ${(e as Error).message}`, opts.token), metaCode: null, metaSubcode: null, retryAfterSec: null, usage: lastUsage }
    }
    lastUsage = parseUsage(res.headers)
    const text = await res.text()
    let body: unknown = null
    try { body = JSON.parse(text) } catch { /* non-JSON body */ }

    if (res.ok && body && typeof body === 'object' && !(body as MetaErrorBody).error) {
      const bd = (body as { business_discovery?: Record<string, unknown> }).business_discovery
      if (!bd) {
        return { ok: false, kind: 'unknown', message: 'Response had no business_discovery object', metaCode: null, metaSubcode: null, retryAfterSec: null, usage: lastUsage }
      }
      return { ok: true, bd, usage: lastUsage }
    }

    const errBody = (body ?? null) as MetaErrorBody | null
    const { kind, code, subcode } = classifyError(res.status, errBody)
    const message = redact(errBody?.error?.message ?? `HTTP ${res.status}`, opts.token)

    if (kind === 'transient' && attempt < maxRetries) {
      await sleep(1000 * 2 ** attempt)
      continue
    }
    const retryHeader = Number(res.headers.get('retry-after'))
    return {
      ok: false, kind, message, metaCode: code, metaSubcode: subcode,
      retryAfterSec: kind === 'rate_limited' ? (Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 600) : null,
      usage: lastUsage,
    }
  }
}

export async function fetchBusinessDiscovery(handle: string, opts: FetchOptions): Promise<FetchResult> {
  const clean = handle.trim().replace(/^@/, '').toLowerCase()
  const emptyUsage: Usage = { maxPercent: null, raw: {} }
  if (!/^[a-z0-9._]{1,30}$/.test(clean)) {
    return { ok: false, kind: 'unknown', message: 'Invalid Instagram handle format', metaCode: null, metaSubcode: null, retryAfterSec: null, usage: emptyUsage }
  }
  const maxPages = Math.max(1, opts.maxPages ?? 2)

  const first = await fetchPage(clean, null, opts)
  if (!first.ok) return first

  const bd0 = first.bd
  const profile: CreatorProfile = {
    username: str(bd0.username) ?? clean,
    followersCount: num(bd0.followers_count),
    mediaCount: num(bd0.media_count),
  }
  const reels: Reel[] = []
  const seenIds = new Set<string>()
  const seenFields = new Set<string>()
  let usage = first.usage
  let pages = 0
  let complete = false
  let partialError: { kind: FetchFailureKind; message: string } | null = null
  let current: PageResult = first

  for (;;) {
    if (!current.ok) {
      partialError = { kind: current.kind, message: current.message }
      break
    }
    pages++
    usage = current.usage
    const media = current.bd.media as { data?: unknown[]; paging?: { next?: string; cursors?: { after?: string } } } | undefined
    const data = (media?.data ?? []) as Record<string, unknown>[]
    for (const m of data) {
      for (const [k, v] of Object.entries(m)) if (v !== null && v !== undefined) seenFields.add(k)
      const r = normaliseReel(m)
      if (r && !seenIds.has(r.igMediaId)) { seenIds.add(r.igMediaId); reels.push(r) }
    }
    // Business Discovery returns paging.cursors.after but no paging.next link (verified live),
    // so the cursor itself signals more pages. An empty page also ends the walk.
    const cursor = data.length > 0 ? media?.paging?.cursors?.after ?? null : null
    if (!cursor) { complete = true; break }
    if (pages >= maxPages) break
    if (shouldSlowDown(usage)) break // near the quota: stop paging, the window is reported as incomplete
    current = await fetchPage(clean, cursor, opts)
  }

  const times = reels.map((r) => r.postedAt).filter((t): t is string => t !== null).sort()
  return {
    ok: true, profile, reels, usage, pages, complete, partialError,
    rawFieldsSeen: [...seenFields].sort(),
    oldestPostedAt: times[0] ?? null,
  }
}
