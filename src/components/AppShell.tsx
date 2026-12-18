import { useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Megaphone, Users, Film, Trophy, Wallet, UsersRound, Settings, LogOut, Menu, Bell, UserCheck } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { Logo } from './Logo'
import { Button } from './ui/button'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'
import { useDateRange, type RangeDays } from '@/hooks/useDateRange'
import { RefreshButton } from './RefreshButton'
import { useWorkspace } from '@/hooks/useWorkspace'
import { useUnreadAlertCount } from '@/hooks/useAlerts'
import { useIsPlatformAdmin } from '@/hooks/useAccess'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/campaigns', label: 'Campaigns', icon: Megaphone },
  { to: '/app/creators', label: 'Creators', icon: Users },
  { to: '/app/posts', label: 'Posts', icon: Film },
  { to: '/app/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/app/payments', label: 'Payments', icon: Wallet },
  { to: '/app/team', label: 'Team', icon: UsersRound },
  { to: '/app/settings', label: 'Settings', icon: Settings },
]

export function AppShell() {
  const nav = useNavigate()
  const { current } = useWorkspace()
  const loc = useLocation()
  const brand = current?.role === 'brand_viewer'
  const platform = useIsPlatformAdmin()
  const items = brand ? NAV.filter((n) => n.to === '/app/campaigns') : platform.data ? [...NAV, { to: '/app/access', label: 'Access requests', icon: UserCheck }] : NAV
  const [open, setOpen] = useState(false)
  if (brand && !loc.pathname.startsWith('/app/campaigns')) return <Navigate to="/app/campaigns" replace />

  return (
    <div className="min-h-screen lg:flex">
      {open && <button aria-label="Close menu" className="fixed inset-0 z-20 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-30 w-64 max-w-[85vw] overflow-y-auto border-r border-line bg-surface p-4 transition-transform lg:static lg:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className="mb-6 px-2"><Logo /></div>
        <nav className="space-y-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
              className={({ isActive }) => cn(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold',
                isActive ? 'bg-brand text-white' : 'text-ink hover:bg-brand-soft',
              )}>
              <Icon size={18} /> {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[57px] items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur sm:gap-3 sm:px-4">
          <Button variant="ghost" size="sm" className="lg:hidden" aria-label="Menu" onClick={() => setOpen(!open)}><Menu size={18} /></Button>
          <WorkspaceSwitcher />
          <div className="ml-auto flex items-center gap-2">
            {!brand && <><AlertBell />
            <RangeSelect />
            <RefreshButton /></>}
            <Button variant="ghost" size="sm" aria-label="Log out" onClick={async () => { await supabase.auth.signOut(); nav('/login') }}>
              <LogOut size={16} /> <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </header>
        <main className="flex-1 p-3 sm:p-6"><Outlet /></main>
      </div>
    </div>
  )
}

function RangeSelect() {
  const { days, setDays } = useDateRange()
  return (
    <select aria-label="Date range" className="h-8 max-w-[7.5rem] rounded-lg border border-line bg-surface px-1.5 text-sm sm:max-w-none sm:px-2" value={days}
      onChange={(e) => setDays(Number(e.target.value) as RangeDays)}>
      <option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option>
    </select>
  )
}

function AlertBell() {
  const { data } = useUnreadAlertCount()
  return (
    <NavLink to="/app/alerts" aria-label={data ? `Alerts, ${data} unread` : 'Alerts'} className="relative grid h-8 w-8 place-items-center rounded-lg text-ink hover:bg-brand-soft">
      <Bell size={18} />
      {!!data && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-bold leading-4 text-white">{data > 99 ? '99+' : data}</span>}
    </NavLink>
  )
}
