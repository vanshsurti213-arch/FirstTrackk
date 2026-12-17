// CSV writer protected against formula injection (CWE-1236).
// Any text cell starting with = + - @ tab or CR gets a leading apostrophe so spreadsheets read it as text.
// Real numbers are written as numbers and are not altered.

export type CsvCell = string | number | null | undefined

export function escapeCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) return ''
  if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell) : ''
  let s = cell
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: CsvCell[][]): string {
  return rows.map((r) => r.map(escapeCell).join(',')).join('\r\n') + '\r\n'
}
