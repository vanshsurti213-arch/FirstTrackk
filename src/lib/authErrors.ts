// Supabase reports a blocked sign-up as a generic database error. In this app that means "not approved yet".
export function friendlyAuthError(msg: string): string {
  return /database error|access_not_approved|not approved/i.test(msg)
    ? 'This email is not approved yet. Request access and we will let you in once approved.'
    : msg
}

// Errors from an OAuth round trip come back in the URL hash (or query).
export function oauthErrorFromUrl(): string | null {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, '') || window.location.search)
  const d = params.get('error_description') ?? params.get('error')
  return d ? friendlyAuthError(d.replace(/\+/g, ' ')) : null
}
