/** Missing values are null and render as an em dash, never 0. */
export function num(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : new Intl.NumberFormat('en-IN').format(v)
}

/** Dates display in IST. */
export function formatIST(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(new Date(iso))
}

const istFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
/** YYYY-MM-DD for the IST calendar day of a date. */
export const istDay = (d: Date | string = new Date()) => istFmt.format(new Date(d))
export const istDaysAgo = (n: number) => istDay(new Date(Date.now() - n * 86_400_000))

/** "—" for null, otherwise a rate with one decimal. */
export function rate(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(Number(v))
}

export function signed(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—'
  const n = Number(v)
  return `${n > 0 ? '+' : ''}${new Intl.NumberFormat('en-IN').format(n)}`
}

export function shortDay(d: string): string {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`))
}
