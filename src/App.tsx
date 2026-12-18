import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/hooks/useAuth'
import { WorkspaceProvider, useWorkspace } from '@/hooks/useWorkspace'
import { isSupabaseConfigured } from '@/lib/supabase'
import { AppShell } from '@/components/AppShell'
import Landing from '@/pages/Landing'
import { Privacy, Terms, DataDeletion } from '@/pages/Legal'
import Login from '@/pages/Login'
import Signup from '@/pages/Signup'
import Waitlist from '@/pages/Waitlist'
import Access from '@/pages/Access'
import ForgotPassword from '@/pages/ForgotPassword'
import ResetPassword from '@/pages/ResetPassword'
import Dashboard from '@/pages/Dashboard'
import Posts from '@/pages/Posts'
import Alerts from '@/pages/Alerts'
import SettingsPage from '@/pages/Settings'
import Team from '@/pages/Team'
import SharedReport from '@/pages/SharedReport'
import { BrandCampaignList, BrandCampaignReport } from '@/pages/BrandCampaigns'
import Payments from '@/pages/Payments'
import Leaderboard from '@/pages/Leaderboard'
import CreatorProfile from '@/pages/CreatorProfile'
import { DateRangeProvider } from '@/hooks/useDateRange'
import ComingSoon from '@/pages/ComingSoon'
import Creators from '@/pages/Creators'
import Campaigns from '@/pages/Campaigns'
import CampaignForm from '@/pages/CampaignForm'
import CampaignDetail from '@/pages/CampaignDetail'

const queryClient = new QueryClient()

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth()
  if (loading) return null
  return session ? <>{children}</> : <Navigate to="/login" replace />
}

/** Brand Viewers get a read-only report instead of the staff screens. */
function ByRole({ staff, brand }: { staff: React.ReactNode; brand: React.ReactNode }) {
  const { current } = useWorkspace()
  return <>{current?.role === 'brand_viewer' ? brand : staff}</>
}

const SECTIONS: string[] = []

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-bold">Supabase is not configured</h1>
        <p className="mt-2 text-sm">Copy <code>.env.example</code> to <code>.env.local</code> and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then restart <code>npm run dev</code>.</p>
      </div>
    )
  }
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <WorkspaceProvider>
          <DateRangeProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/data-deletion" element={<DataDeletion />} />
              <Route path="/share/:token" element={<SharedReport />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/waitlist" element={<Waitlist />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
                <Route index element={<Dashboard />} />
                <Route path="posts" element={<Posts />} />
                <Route path="alerts" element={<Alerts />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="payments" element={<Payments />} />
                <Route path="leaderboard" element={<Leaderboard />} />
                <Route path="creators/:id" element={<CreatorProfile />} />
                <Route path="creators" element={<Creators />} />
                <Route path="campaigns" element={<ByRole staff={<Campaigns />} brand={<BrandCampaignList />} />} />
                <Route path="team" element={<Team />} />
                <Route path="access" element={<Access />} />
                <Route path="campaigns/new" element={<CampaignForm />} />
                <Route path="campaigns/:id" element={<ByRole staff={<CampaignDetail />} brand={<BrandCampaignReport />} />} />
                <Route path="campaigns/:id/edit" element={<CampaignForm />} />
                {SECTIONS.map((s) => (
                  <Route key={s} path={s} element={<ComingSoon title={s[0].toUpperCase() + s.slice(1)} />} />
                ))}
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
          </DateRangeProvider>
        </WorkspaceProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
