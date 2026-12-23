import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { shortDay } from '@/lib/format'

const BRAND = '#0b3bb5'
const GRID = '#e4dfd0'
const compact = (v: number) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v)

export function ChartBox({ title, note, children, empty }: { title: string; note?: string; children: React.ReactNode; empty?: string | null }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-card">
      <h3 className="font-bold">{title}</h3>
      {note && <p className="text-xs text-muted">{note}</p>}
      <div className="mt-3 h-56">
        {empty ? <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">{empty}</div> : children}
      </div>
    </div>
  )
}

/** Days with no data are gaps (null), not zeros. */
export function LineSeries({ data, xKey, yKey, label }: { data: Record<string, unknown>[]; xKey: string; yKey: string; label: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={(v: string) => (/^\d{4}-/.test(v) ? shortDay(v.slice(0, 10)) : v)} tick={{ fontSize: 11 }} minTickGap={24} />
        <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} width={44} />
        <Tooltip formatter={(v) => [new Intl.NumberFormat('en-IN').format(Number(v)), label]} labelFormatter={(v) => (/^\d{4}-/.test(String(v)) ? shortDay(String(v).slice(0, 10)) : String(v))} />
        <Line type="monotone" dataKey={yKey} stroke={BRAND} strokeWidth={2.5} dot={data.length < 3} connectNulls={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

export function BarSeries({ data, xKey, yKey, label, horizontal }: { data: Record<string, unknown>[]; xKey: string; yKey: string; label: string; horizontal?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: horizontal ? 8 : 0, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" tickFormatter={compact} tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey={xKey} tick={{ fontSize: 11 }} width={96} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} tickFormatter={(v: string) => (/^\d{4}-/.test(v) ? shortDay(v) : v)} tick={{ fontSize: 11 }} minTickGap={16} />
            <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} width={36} allowDecimals={false} />
          </>
        )}
        <Tooltip formatter={(v) => [new Intl.NumberFormat('en-IN').format(Number(v)), label]} labelFormatter={(v) => (/^\d{4}-/.test(String(v)) ? shortDay(String(v)) : String(v))} />
        <Bar dataKey={yKey} fill={BRAND} radius={horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Area chart for the dashboard's centrepiece. Null days are gaps. */
export function AreaSeries({ data, xKey, yKey, label }: { data: Record<string, unknown>[]; xKey: string; yKey: string; label: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
        <defs>
          <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={BRAND} stopOpacity={0.22} />
            <stop offset="100%" stopColor={BRAND} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} strokeDasharray="4 4" vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={(v: string) => shortDay(String(v).slice(0, 10))} tick={{ fontSize: 11 }} minTickGap={24} />
        <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} width={44} />
        <Tooltip formatter={(v) => [new Intl.NumberFormat('en-IN').format(Number(v)), label]} labelFormatter={(v) => shortDay(String(v).slice(0, 10))} />
        <Area type="monotone" dataKey={yKey} stroke={BRAND} strokeWidth={2.5} fill="url(#areaFill)" dot={data.length < 3} connectNulls={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
