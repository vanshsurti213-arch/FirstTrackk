import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthLayout, FormMessage } from './AuthLayout'
import { GoogleButton } from '@/components/GoogleButton'
import { useAuth } from '@/hooks/useAuth'
import { friendlyAuthError, oauthErrorFromUrl } from '@/lib/authErrors'

export default function Login() {
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { session } = useAuth()
  const [error, setError] = useState<string | null>(oauthErrorFromUrl)
  const [busy, setBusy] = useState(false)

  // Coming back from Google: if the browser could not turn the URL into a session, say why instead of sitting here silently.
  useEffect(() => {
    if (!window.location.hash.includes('access_token')) return
    supabase.auth.initialize().then(({ error: initError }) => {
      if (initError) setError(`Sign-in did not complete: ${initError.message}`)
    })
  }, [])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setError(friendlyAuthError(error.message))
    else nav('/app')
  }

  if (session && !error) return <Navigate to="/app" replace />

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to your FirstTrackk workspace.">
      <GoogleButton onError={setError} />
      <p className="my-3 text-center text-xs text-muted">or use your email</p>
      <form onSubmit={onSubmit} className="space-y-3">
        <Input type="email" required placeholder="Email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input type="password" required placeholder="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <FormMessage kind="error">{error}</FormMessage>}
        {error?.includes('not approved') && <Link to="/waitlist" className="block text-sm font-semibold text-brand hover:underline">Request access</Link>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/forgot-password" className="text-brand hover:underline">Forgot password?</Link>
        <Link to="/waitlist" className="text-brand hover:underline">Request access</Link>
      </div>
    </AuthLayout>
  )
}
