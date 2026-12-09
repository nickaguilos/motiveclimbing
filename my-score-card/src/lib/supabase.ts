import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// A configured project enables server-backed login, profile setup, and pending scores.
export function createSupabaseClient(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL
  const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
  return url && publicKey ? createClient(url, publicKey) : null
}

export const supabase = createSupabaseClient()
