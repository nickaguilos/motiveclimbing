import { createClient } from 'npm:@supabase/supabase-js@2'

function namedKey(variable: string): string | undefined {
  const value = Deno.env.get(variable)
  if (!value) return undefined
  try { return (JSON.parse(value) as Record<string, string>).default } catch { return undefined }
}

async function hmac(value: string, pepper: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  const allowed = (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((item) => item.trim()).filter(Boolean)
  const cors = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
  if (!origin || !allowed.includes(origin)) return Response.json({ error: 'Origin not allowed' }, { status: 403 })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors })

  const url = Deno.env.get('SUPABASE_URL')
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? namedKey('SUPABASE_PUBLISHABLE_KEYS')
  const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? namedKey('SUPABASE_SECRET_KEYS')
  const pepper = Deno.env.get('PIN_PEPPER')
  if (!url || !publicKey || !secretKey || !pepper || pepper.length < 32) {
    return Response.json({ error: 'Login is not configured' }, { status: 503, headers: cors })
  }

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors })
  const publicClient = createClient(url, publicKey, { auth: { persistSession: false } })
  const { data: { user }, error: userError } = await publicClient.auth.getUser(token)
  if (userError || !user?.is_anonymous) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors })

  let body: { number?: unknown; pin?: unknown }
  try { body = await request.json() } catch { return Response.json({ error: 'Invalid request' }, { status: 400, headers: cors }) }
  const number = body.number
  const pin = body.pin
  if (typeof number !== 'string' || !/^[0-9]{1,12}$/.test(number) || typeof pin !== 'string' || !/^[0-9]{4}$/.test(pin)) {
    return Response.json({ error: 'Invalid request' }, { status: 400, headers: cors })
  }

  // Network throttling is supplementary; the database also limits attempts per competitor number.
  const network = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'unknown'
  const [pinDigest, networkHash] = await Promise.all([
    hmac(`pin:${number}:${pin}`, pepper),
    hmac(`network:${network}`, pepper),
  ])
  const admin = createClient(url, secretKey, { auth: { persistSession: false } })
  const { data: competitorId, error } = await admin.rpc('claim_competitor', {
    p_competitor_number: number,
    p_pin_digest: pinDigest,
    p_auth_user_id: user.id,
    p_network_hash: networkHash,
  })
  if (error) return Response.json({ error: 'Login unavailable' }, { status: 503, headers: cors })
  if (!competitorId) return Response.json({ error: 'Invalid number or PIN. Try again or ask the organizer.' }, { status: 401, headers: cors })
  return Response.json({ ok: true }, { headers: cors })
})
