export type MemberRole = 'admin' | 'manager' | 'viewer' | 'brand_viewer'

export const ROLE_LABEL: Record<MemberRole, string> = {
  admin: 'Admin',
  manager: 'Manager',
  viewer: 'Viewer',
  brand_viewer: 'Brand Viewer',
}

/** Roles that can change data. Viewers and Brand Viewers are read-only. */
export function canWrite(role: MemberRole | null | undefined): boolean {
  return role === 'admin' || role === 'manager'
}

export function isAdmin(role: MemberRole | null | undefined): boolean {
  return role === 'admin'
}
