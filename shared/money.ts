// Money is stored as integer paise. These helpers never use floating point for the conversion.

/** "300", "300.5", "₹1,250.75" -> paise. Returns null for anything that is not a plain rupee amount. */
export function parseRupeesToPaise(input: string): number | null {
  const v = input.replace(/[₹,\s]/g, '')
  const m = v.match(/^(\d{1,12})(?:\.(\d{1,2}))?$/)
  if (!m) return null
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0')
}

/** Paise -> "₹300" or "₹300.50" with Indian digit grouping. Null shows an em dash. */
export function formatPaise(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '—'
  const rupees = Math.trunc(paise / 100)
  const rem = Math.abs(paise % 100)
  const whole = new Intl.NumberFormat('en-IN').format(rupees)
  return `${paise < 0 && rupees === 0 ? '-' : ''}₹${whole}${rem ? '.' + String(rem).padStart(2, '0') : ''}`
}

/** Paise -> editable rupee string for form inputs ("300" or "300.50"). */
export function paiseToInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return ''
  const rem = paise % 100
  return `${Math.trunc(paise / 100)}${rem ? '.' + String(rem).padStart(2, '0') : ''}`
}
