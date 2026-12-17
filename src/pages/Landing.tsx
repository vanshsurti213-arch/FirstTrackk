import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/Logo'

// Placeholder. The full landing page is built in phase 10.
export default function Landing() {
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-6 px-4 text-center">
      <Logo size={56} />
      <h1 className="text-4xl font-extrabold tracking-tight">Track every creator, view and payout.</h1>
      <p className="text-muted">Built for Indian D2C brands, agencies and creator managers.</p>
      <div className="flex gap-3">
        <Button asChild size="lg"><Link to="/signup">Get started</Link></Button>
        <Button asChild size="lg" variant="outline"><Link to="/login">Log in</Link></Button>
      </div>
    </div>
  )
}
