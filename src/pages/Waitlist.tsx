import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { joinWaitlist } from '@/hooks/useAccess'
import { AuthLayout, FormMessage } from './AuthLayout'

export default function Waitlist() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await joinWaitlist(email, name, note); setDone(true) } catch (err) { setError((err as Error).message) }
    setBusy(false)
  }

  return (
    <AuthLayout title="Request access" subtitle="FirstTrackk is invite-only while we are in early access.">
      {done ? (
        <div className="space-y-3">
          <FormMessage kind="ok">You are on the list. We will approve your email soon. Once approved, come back and sign in with Google or your email.</FormMessage>
          <Link to="/login" className="text-sm text-brand hover:underline">Back to log in</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <Input required maxLength={120} placeholder="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input type="email" required placeholder="Work email (use the one you will sign in with)" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input maxLength={500} placeholder="Company, and how you will use it (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <FormMessage kind="error">{error}</FormMessage>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Sending…' : 'Join the waitlist'}</Button>
          <p className="text-sm">Already approved? <Link to="/login" className="text-brand hover:underline">Log in</Link></p>
        </form>
      )}
    </AuthLayout>
  )
}
