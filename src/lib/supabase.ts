import { createClient } from '@supabase/supabase-js'

// Trim stray spaces, slashes and a trailing dot, which a copy-paste can add and which break the browser's security policy.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/[./\s]+$/, '')
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && anon)

// Anon key only. The service role key and Meta token never reach the browser.
export const supabase = createClient(url ?? 'http://localhost', anon ?? 'missing')
