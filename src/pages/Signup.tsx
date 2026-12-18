import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthLayout, FormMessage } from './AuthLayout'
import { GoogleButton } from '@/components/GoogleButton'
import { friendlyAuthError } from '@/lib/authErrors'

export default function Signup() {
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { data: { full_name: name } },
    })
    setBusy(false)
    if (error) return setError(friendlyAuthError(error.message))
    if (data.session) nav('/app')
    else setNotice('Check your email to confirm your account, then log in.')
  }

  return (
    <AuthLayout title="Create your account" subtitle="For approved emails only. Not approved yet? Join the waitlist.">
      <GoogleButton onError={setError} />
      <p className="my-3 text-center text-xs text-muted">or use your email</p>
      <form onSubmit={onSubmit} className="space-y-3">
        <Input required placeholder="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <Input type="email" required placeholder="Work email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input type="password" required minLength={8} placeholder="Password (8+ characters)" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <FormMessage kind="error">{error}</FormMessage>}
        {error?.includes('not approved') && <Link to="/waitlist" className="block text-sm font-semibold text-brand hover:underline">Request access</Link>}
        {notice && <FormMessage kind="ok">{notice}</FormMessage>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Creating…' : 'Sign up'}</Button>
      </form>
      <p className="mt-4 text-sm">Not approved yet? <Link to="/waitlist" className="text-brand hover:underline">Join the waitlist</Link>. Already have an account? <Link to="/login" className="text-brand hover:underline">Log in</Link></p>
    </AuthLayout>
  )
}
