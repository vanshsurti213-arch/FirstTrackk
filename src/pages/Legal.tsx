import { Link } from 'react-router-dom'
import { Logo } from '@/components/Logo'

const CONTACT = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined) || ''

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link to="/" aria-label="FirstTrackk home"><Logo /></Link>
      <h1 className="mt-8 text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-1 text-xs text-muted">Draft for owner review before launch. Last updated 18 December 2026.</p>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-muted [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink [&_ul]:list-disc [&_ul]:pl-5">{children}</div>
    </div>
  )
}

function Contact() {
  return CONTACT ? <a className="font-semibold text-brand underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> : <span>the contact address shown in your workspace Settings</span>
}

export function Privacy() {
  return (
    <Page title="Privacy Policy">
      <p>FirstTrackk helps brands and agencies track the public Instagram performance of the creators they work with and manage payouts. This page explains what we collect and why.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account data: your email, name and workspace details.</li>
        <li>Creator data you add: Instagram handles, and public profile and post data returned by Meta&rsquo;s official Instagram API (followers, captions, posting dates, views, likes, comments).</li>
        <li>Payout data you enter: rates, amounts, TDS, and payment details such as PAN or bank details. Payment details are encrypted and visible only to workspace Admins.</li>
      </ul>
      <h2>What we do not do</h2>
      <ul>
        <li>We never ask for or store Instagram passwords.</li>
        <li>We do not sell personal data or use it for advertising.</li>
        <li>We do not collect reach, saves, shares, watch time or audience demographics.</li>
      </ul>
      <h2>How it is used and protected</h2>
      <p>Data is used only to provide the service to your workspace. Each workspace is isolated at the database level, and access depends on the role you assign (Admin, Manager, Viewer, Brand Viewer). Data is stored with Supabase. Share links expire and can be revoked.</p>
      <h2>Retention and deletion</h2>
      <p>Your data stays until you delete it or ask us to. See <Link className="font-semibold text-brand underline" to="/data-deletion">Data deletion</Link>.</p>
      <h2>Contact</h2>
      <p>Questions: <Contact />.</p>
    </Page>
  )
}

export function Terms() {
  return (
    <Page title="Terms of Service">
      <p>By creating a workspace you agree to these terms.</p>
      <h2>Using FirstTrackk</h2>
      <ul>
        <li>Track only creators who have agreed to be tracked, and only public data.</li>
        <li>You are responsible for your team&rsquo;s access and for the payout decisions you make. FirstTrackk calculates amounts from rules you set; check them before paying.</li>
        <li>Instagram figures come from Meta&rsquo;s API and may include paid views or combined Instagram and Facebook views. They can be delayed or change.</li>
      </ul>
      <h2>Availability</h2>
      <p>The service is in early access and provided as is. Features, limits and pricing may change, with notice before any charge.</p>
      <h2>Not affiliated</h2>
      <p>FirstTrackk is not affiliated with or endorsed by Instagram or Meta.</p>
      <h2>Contact</h2>
      <p><Contact />.</p>
    </Page>
  )
}

export function DataDeletion() {
  return (
    <Page title="Data deletion">
      <p>You can have your data removed at any time.</p>
      <h2>Workspace owners</h2>
      <p>Admins can delete creators, campaigns and posts in the app. To delete your whole workspace and account, email us from your signup address and we will confirm and complete it.</p>
      <h2>Creators who were tracked</h2>
      <p>If you are a creator and want your public Instagram data removed from a workspace, email us with your Instagram handle. We will delete the stored profile, posts and snapshots for that handle.</p>
      <h2>What gets deleted</h2>
      <ul><li>Profile, post and view history for the handle or workspace.</li><li>Payout records and payment details for a deleted workspace. Keep your own export first if you need it for accounts.</li></ul>
      <p>Requests are handled within 30 days. Contact: <Contact />.</p>
    </Page>
  )
}
