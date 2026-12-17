// Parse pasted text or CSV into clean Instagram handles. Pure, shared by UI and scripts.

export interface ParsedHandles {
  valid: string[]
  invalid: string[]
  duplicates: number
}

const HANDLE_RE = /^[a-z0-9._]{1,30}$/
const HEADER_NAMES = ['handle', 'handles', 'username', 'instagram', 'ig_handle', 'instagram_handle', 'ig']

/** Returns a normalised handle (lowercase, no @) or null if it is not a valid one. */
export function normaliseHandle(input: string): string | null {
  let v = input.trim().replace(/^["']+|["']+$/g, '').trim()
  const url = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i)
  if (url) v = url[1]
  v = v.replace(/^@/, '').toLowerCase()
  return HANDLE_RE.test(v) ? v : null
}

export function parseHandles(text: string): ParsedHandles {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const splitCells = (l: string) => l.split(/[,\t;]/)
  let column = 0
  if (lines.length > 0) {
    const idx = splitCells(lines[0]).findIndex((c) => HEADER_NAMES.includes(c.trim().toLowerCase().replace(/^["']|["']$/g, '')))
    if (idx >= 0) { column = idx; lines.shift() }
  }
  const valid: string[] = []
  const invalid: string[] = []
  const seen = new Set<string>()
  let duplicates = 0
  for (const line of lines) {
    const raw = (splitCells(line)[column] ?? '').trim()
    if (!raw) continue
    const h = normaliseHandle(raw)
    if (!h) { invalid.push(raw); continue }
    if (seen.has(h)) { duplicates++; continue }
    seen.add(h)
    valid.push(h)
  }
  return { valid, invalid, duplicates }
}
