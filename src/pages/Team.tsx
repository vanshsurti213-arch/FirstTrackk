import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pill } from '@/components/ui/pill'
import { useInvite, useRemoveMember, useSetRole, useTeam } from '@/hooks/useTeam'
import { useAuth } from '@/hooks/useAuth'
import { useWorkspace } from '@/hooks/useWorkspace'
import { isAdmin, ROLE_LABEL, type MemberRole } from '@/lib/roles'

const ROLES: MemberRole[] = ['admin', 'manager', 'viewer', 'brand_viewer']
const ROLE_HELP: Record<MemberRole, string> = {
  admin: 'Everything, including team, payment details and settings.',
  manager: 'Creators, campaigns, posts and payouts. No team or payment details.',
  viewer: 'Read only, all campaigns. No payment details.',
  brand_viewer: 'Read only, only the campaigns you assign. No payouts.',
}

export default function Team() {
  const { current } = useWorkspace()
  const { session } = useAuth()
  const admin = isAdmin(current?.role)
  const team = useTeam()
  const invite = useInvite()
  const setRole = useSetRole()
  const remove = useRemoveMember()
  const [email, setEmail] = useState('')
  const [role, setRoleState] = useState<MemberRole>('viewer')
  const [msg, setMsg] = useState<string | null>(null)
  const me = session?.user.id

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Team</h1>
      {admin && (
        <Card className="space-y-3 p-4">
          <h2 className="font-bold">Invite someone</h2>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setMsg(null)
            invite.mutate({ email, role }, { onSuccess: (r) => { setMsg(r.invited ? `Invite email sent to ${email}.` : `${email} already has an account and was added to this workspace.`); setEmail('') } }) }}>
            <label className="text-sm">Email<Input className="mt-1 w-72" type="email" required placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="text-sm">Role<select className="mt-1 block h-10 rounded-xl border border-line bg-surface px-3 text-sm" value={role} onChange={(e) => setRoleState(e.target.value as MemberRole)}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
            <Button type="submit" disabled={invite.isPending || !email}>{invite.isPending ? 'Sending…' : 'Send invite'}</Button>
          </form>
          <p className="text-xs text-muted">{ROLE_HELP[role]}{role === 'brand_viewer' && ' After they join, open a campaign, then the Sharing tab, and tick the campaigns they can see.'}</p>
          {msg && <p role="status" className="text-sm text-brand">{msg}</p>}
          {invite.error && <p role="alert" className="text-sm text-danger">{(invite.error as Error).message}</p>}
        </Card>
      )}

      <Card className="overflow-x-auto">
        {team.isLoading && <div className="m-4 h-16 animate-pulse rounded-xl bg-line/60" />}
        {team.error && <p role="alert" className="p-4 text-danger">{(team.error as Error).message}</p>}
        {team.data && (
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Person</th><th className="p-3">Role</th><th className="p-3" /></tr></thead>
            <tbody>{team.data.map((m) => (
              <tr key={m.id} className="border-t border-line/60">
                <td className="p-3"><span className="font-semibold">{m.full_name || m.email || 'Invited user'}</span>{m.user_id === me && <Pill tone="brand">You</Pill>}<div className="text-xs text-muted">{m.full_name ? m.email : ''}</div></td>
                <td className="p-3">{admin ? (
                  <select aria-label={`Role of ${m.email ?? 'member'}`} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" value={m.role} disabled={setRole.isPending} onChange={(e) => setRole.mutate({ id: m.id, role: e.target.value as MemberRole })}>
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                ) : ROLE_LABEL[m.role]}</td>
                <td className="p-3 text-right">{admin && <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => { if (confirm(`Remove ${m.email ?? 'this person'} from the workspace?`)) remove.mutate(m.id) }}>Remove</Button>}</td>
              </tr>))}</tbody>
          </table>
        )}
        {(setRole.error || remove.error) && <p role="alert" className="p-4 text-sm text-danger">{((setRole.error ?? remove.error) as Error).message}</p>}
      </Card>
      <p className="text-xs text-muted">Invites use Supabase's built-in email, which has a low hourly limit. If an invite does not arrive, wait a little and try again.</p>
    </div>
  )
}
