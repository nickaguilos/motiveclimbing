import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Prepared connection only. Screens deliberately use the local demo store until
// authentication, RLS policies, and synchronized writes are implemented.
export function createSupabaseClient(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  return url && anonKey ? createClient(url, anonKey) : null
}
