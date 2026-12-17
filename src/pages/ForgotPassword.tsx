import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthLayout, FormMessage } from './AuthLayout'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setBusy(false)
    if (error) setError(error.message)
    else setSent(true)
  }

  return (
    <AuthLayout title="Reset your password" subtitle="We'll email you a reset link.">
      <form onSubmit={onSubmit} className="space-y-3">
        <Input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {error && <FormMessage kind="error">{error}</FormMessage>}
        {sent && <FormMessage kind="ok">If that email has an account, a reset link is on its way.</FormMessage>}
        <Button type="submit" className="w-full" disabled={busy}>Send reset link</Button>
      </form>
      <p className="mt-4 text-sm"><Link to="/login" className="text-brand hover:underline">Back to log in</Link></p>
    </AuthLayout>
  )
}
