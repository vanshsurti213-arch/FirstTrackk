import { Link, Navigate } from 'react-router-dom'
import { ArrowRight, BarChart3, BellRing, CheckCircle2, FileSpreadsheet, Share2, ShieldCheck, Users, Wallet, Clapperboard, Gauge } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/Logo'
import { ProductPreview } from '@/components/landing/ProductPreview'
import { oauthErrorFromUrl } from '@/lib/authErrors'

const FEATURES = [
  { icon: Users, title: 'Every creator in one place', text: 'Add handles one by one or import a list. Followers, posts, total and average views, best reel and last post, always current.' },
  { icon: BarChart3, title: 'Views that match Instagram', text: 'Views, likes and comments for each reel, with views per hour and 24 hour and 7 day growth. Missing numbers show a dash, never a fake zero.' },
  { icon: Clapperboard, title: 'Campaigns with real totals', text: 'Group creators and posts into campaigns with targets, dates and a progress bar. Totals always equal the sum of the posts you assigned.' },
  { icon: Wallet, title: 'Payouts you can defend', text: 'Per format, fixed or CPM rates, bonus tiers and manual TDS. Approving a post freezes its views and amount, so numbers never move after you pay.' },
  { icon: BellRing, title: 'Alerts that do not nag', text: 'New posts, viral spikes, warm-up posts, creators gone quiet and a token warning before anything breaks. Each alert appears once.' },
  { icon: Share2, title: 'Share with the brand', text: 'Give a brand a login for just their campaigns, or an expiring link you can switch off any time. They see results, never payouts.' },
]

const STEPS = [
  { n: '1', title: 'Add your creators', text: 'Paste Instagram handles or import a CSV. We check each one and tell you plainly if an account cannot be read.' },
  { n: '2', title: 'Group them into campaigns', text: 'Set the brand, dates, targets and pay rules. Posts that fit the dates are suggested, you confirm them.' },
  { n: '3', title: 'Watch, approve, pay', text: 'Numbers refresh on their own. Approve posts, add TDS, export a clean CSV for your payout run.' },
]

const FAQ = [
  ['Where do the numbers come from?', 'From Meta\'s official Instagram API, for public Creator and Business accounts. We never ask creators for their passwords.'],
  ['Which accounts can be tracked?', 'Public Creator or Business accounts. Private and personal accounts cannot be read, and we tell you which ones when it happens.'],
  ['What is not shown?', 'Reach, saves, shares, watch time and audience demographics. Instagram does not share these for other people\'s accounts. Views can include paid views, and combined Instagram and Facebook views for crossposted videos.'],
  ['How fresh is the data?', 'Creators refresh on a schedule that favours recent posters and active campaigns, about hourly by default. Instagram limits how many requests we can make, so the app queues them fairly and shows you its status.'],
  ['What is a warm-up post?', 'A creator\'s first two posts in a campaign. They have to cross a view minimum (1,000 by default) before they can be approved for payment, so you only pay creators whose accounts are working.'],
  ['Is my payment data safe?', 'PAN and bank details are encrypted and only Admins can open them. Every workspace is isolated at the database level.'],
]

function Nav() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-cream/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link to="/" aria-label="FirstTrackk home"><Logo /></Link>
        <nav className="ml-6 hidden gap-6 text-sm font-semibold text-muted md:flex" aria-label="Sections">
          <a href="#features" className="hover:text-ink">Features</a>
          <a href="#how" className="hover:text-ink">How it works</a>
          <a href="#payouts" className="hover:text-ink">Payouts</a>
          <a href="#pricing" className="hover:text-ink">Pricing</a>
          <a href="#faq" className="hover:text-ink">FAQ</a>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild variant="ghost" size="sm"><Link to="/login">Log in</Link></Button>
          <Button asChild size="sm"><Link to="/waitlist">Request access</Link></Button>
        </div>
      </div>
    </header>
  )
}

export default function Landing() {
  // Supabase sends failed sign-ins back to the site root. Show the explanation on the login page.
  if (oauthErrorFromUrl()) return <Navigate to={{ pathname: '/login', search: window.location.search, hash: window.location.hash }} replace />
  return (
    <div>
      <Nav />
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-xs font-bold text-brand"><Gauge size={14} /> Built for Indian D2C brands and creator agencies</p>
            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">Know every creator&rsquo;s numbers. <span className="text-brand">Pay with confidence.</span></h1>
            <p className="mt-5 max-w-xl text-lg text-muted">FirstTrackk follows your creators&rsquo; Instagram reels, rolls them up into campaigns, and turns approved posts into a payout sheet. No spreadsheets, no screenshots, no guessing.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg"><Link to="/waitlist">Request access <ArrowRight size={18} /></Link></Button>
              <Button asChild size="lg" variant="outline"><a href="#how">See how it works</a></Button>
            </div>
            <ul className="mt-8 grid gap-2 text-sm text-muted sm:grid-cols-2">
              {['Official Instagram API, no passwords', 'Amounts in rupees, dates in IST', 'Each workspace fully isolated', 'Invite-only early access, free to use'].map((t) => (
                <li key={t} className="flex items-center gap-2"><CheckCircle2 size={16} className="shrink-0 text-brand" /> {t}</li>
              ))}
            </ul>
          </div>
          <ProductPreview />
        </section>

        <section className="border-y border-line bg-surface/70">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-center sm:grid-cols-3">
            {[['Views you can trust', 'Last known value is kept even if a post disappears'], ['Payouts you can audit', 'Approved amounts are frozen and logged'], ['Access you control', 'Admin, Manager, Viewer and Brand Viewer roles']].map(([a, b]) => (
              <div key={a}><p className="font-extrabold text-brand">{a}</p><p className="text-sm text-muted">{b}</p></div>
            ))}
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Everything between &ldquo;posted&rdquo; and &ldquo;paid&rdquo;</h2>
          <p className="mt-3 max-w-2xl text-muted">One tool for the whole loop: who posted, how it performed, what you owe, and what to show the brand.</p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <article key={title} className="rounded-2xl border border-line bg-surface p-6 shadow-card transition hover:-translate-y-0.5 hover:border-brand/40">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><Icon size={20} /></span>
                <h3 className="mt-4 text-lg font-bold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how" className="scroll-mt-20 bg-brand text-white">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Up and running in an afternoon</h2>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {STEPS.map((s) => (
                <div key={s.n} className="rounded-2xl border border-white/15 bg-white/5 p-6">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-white text-sm font-extrabold text-brand">{s.n}</span>
                  <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-white/80">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="payouts" className="mx-auto grid max-w-6xl scroll-mt-20 items-center gap-12 px-4 py-20 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Pay only for what is real</h2>
            <p className="mt-3 text-muted">Rules you set per campaign, applied the same way every time.</p>
            <ul className="mt-6 space-y-4">
              {[
                [ShieldCheck, 'Warm-up check', 'A creator\'s first two posts must reach 1,000 views before they can be approved. You decide the minimum.'],
                [Wallet, 'Rates that fit the deal', 'Reaction and Talking Head rates, a fixed fee per video, or CPM. Add bonus tiers, and a rate per creator when one is special.'],
                [FileSpreadsheet, 'A payout sheet in one click', 'Views, earned, bonus, TDS and payable per creator, as a safe CSV your finance team can open anywhere.'],
              ].map(([Icon, t, d]) => {
                const I = Icon as typeof Wallet
                return (
                  <li key={t as string} className="flex gap-4">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><I size={18} /></span>
                    <div><h3 className="font-bold">{t as string}</h3><p className="text-sm text-muted">{d as string}</p></div>
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-card">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Approval flow</p>
            <ol className="mt-4 space-y-3">
              {[['Pending', 'Post is tagged and eligible'], ['Approved', 'Views and amount are frozen'], ['Paid', 'Locked for good, with who and when']].map(([a, b], i) => (
                <li key={a} className="flex items-center gap-4 rounded-xl border border-line p-4">
                  <span className={`grid h-9 w-9 place-items-center rounded-full text-sm font-extrabold ${i === 2 ? 'bg-brand text-white' : 'bg-brand-soft text-brand'}`}>{i + 1}</span>
                  <div><p className="font-bold">{a}</p><p className="text-sm text-muted">{b}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-y border-line bg-surface/70">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight">Honest about what Instagram shares</h2>
              <p className="mt-3 text-muted">We would rather tell you the limits than overpromise.</p>
            </div>
            <ul className="grid gap-3 text-sm sm:grid-cols-2">
              {[['Shown', 'Views, likes, comments, followers, posting dates'], ['Not available', 'Reach, saves, shares, watch time, demographics'], ['Needs', 'A public Creator or Business account'], ['Note', 'Views can include paid views and combined Instagram and Facebook views']].map(([k, v]) => (
                <li key={k} className="rounded-xl border border-line bg-surface p-4"><p className="text-xs font-bold uppercase tracking-wide text-brand">{k}</p><p className="mt-1 text-muted">{v}</p></li>
              ))}
            </ul>
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-20 text-center">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Simple pricing, coming soon</h2>
          <p className="mt-3 text-muted">FirstTrackk is invite-only early access, free to use while we build with our first teams. Request access and we will approve you. Pricing will be announced well before it changes, and you will never be charged without asking.</p>
          <div className="mx-auto mt-8 max-w-sm rounded-2xl border-2 border-brand bg-surface p-7 text-left shadow-card">
            <p className="text-sm font-bold text-brand">Early access</p>
            <p className="mt-1 text-4xl font-extrabold">Free</p>
            <ul className="mt-5 space-y-2 text-sm text-muted">
              {['Unlimited campaigns', 'Creators, posts and payouts', 'Team roles and brand sharing', 'Alerts and CSV export'].map((t) => <li key={t} className="flex items-center gap-2"><CheckCircle2 size={16} className="text-brand" /> {t}</li>)}
            </ul>
            <Button asChild size="lg" className="mt-6 w-full"><Link to="/waitlist">Request access</Link></Button>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 pb-20">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Questions, answered</h2>
          <div className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">{q}<span aria-hidden className="text-brand transition group-open:rotate-45">+</span></summary>
                <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20">
          <div className="rounded-3xl bg-brand px-6 py-14 text-center text-white sm:px-12">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Stop chasing screenshots.</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/80">Set up your workspace, add your first creators, and see real numbers today.</p>
            <Button asChild size="lg" variant="outline" className="mt-7 border-white bg-white text-brand hover:bg-brand-soft"><Link to="/waitlist">Request access</Link></Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-muted">
          <Logo size={28} />
          <nav className="flex flex-wrap gap-5" aria-label="Legal">
            <Link to="/privacy" className="hover:text-ink">Privacy</Link>
            <Link to="/terms" className="hover:text-ink">Terms</Link>
            <Link to="/data-deletion" className="hover:text-ink">Data deletion</Link>
            <Link to="/login" className="hover:text-ink">Log in</Link>
          </nav>
          <p>&copy; {new Date().getFullYear()} FirstTrackk. Not affiliated with Instagram or Meta.</p>
        </div>
      </footer>
    </div>
  )
}
