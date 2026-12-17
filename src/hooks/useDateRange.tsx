import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { istDay, istDaysAgo } from '@/lib/format'

export type RangeDays = 7 | 30 | 90
interface DateRangeState { days: RangeDays; setDays: (d: RangeDays) => void; from: string; to: string }

const Ctx = createContext<DateRangeState | null>(null)

/** The top-bar date range. Dates are IST calendar days. */
export function DateRangeProvider({ children }: { children: ReactNode }) {
  const [days, setDays] = useState<RangeDays>(30)
  const value = useMemo(() => ({ days, setDays, from: istDaysAgo(days - 1), to: istDay() }), [days])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useDateRange() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useDateRange outside DateRangeProvider')
  return v
}
