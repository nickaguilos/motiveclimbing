import { createClient } from 'npm:@supabase/supabase-js@2'

function namedKey(variable: string): string | undefined {
	const value = Deno.env.get(variable)
	if (!value) return undefined
	try { return (JSON.parse(value) as Record<string, string>).default } catch { return undefined }
}

async function pinDigest(number: string, pin: string, pepper: string): Promise<string> {
	const bytes = new TextEncoder()
	const key = await crypto.subtle.importKey('raw', bytes.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
	const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes.encode(`pin:${number}:${pin}`)))
	return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
	const origin = request.headers.get('origin') ?? ''
	const allowed = (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((item) => item.trim())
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
	const pepper = Deno.env.get('PIN_PEPPER')
	const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
	if (!url || !publicKey || !pepper || !token) return Response.json({ error: 'Unavailable' }, { status: 503, headers: cors })

	const client = createClient(url, publicKey, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } })
	const { data: { user }, error: userError } = await client.auth.getUser(token)
	if (userError || !user?.is_anonymous) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors })
	let body: Record<string, unknown>
	try { body = await request.json() } catch { return Response.json({ error: 'Invalid request' }, { status: 400, headers: cors }) }
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		return Response.json({ error: 'Invalid request' }, { status: 400, headers: cors })
	}
	const { number, name, category, audience } = body
	if (typeof number !== 'string' || !/^[0-9]{1,12}$/.test(number)
		|| typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100
		|| typeof category !== 'string' || category.trim().length < 2 || category.trim().length > 100
		|| audience !== 'adult' && audience !== 'kids') {
		return Response.json({ error: 'Invalid competitor details' }, { status: 400, headers: cors })
	}
	const random = crypto.getRandomValues(new Uint32Array(1))[0]
	const pin = String(Math.floor(random / 4294967296 * 10000)).padStart(4, '0')
	const digest = await pinDigest(number, pin, pepper)
	const { error } = await client.rpc('organizer_add_walkin', {
		p_number: number,
		p_name: name.trim(),
		p_category: category.trim(),
		p_audience: audience,
		p_pin_digest: digest,
	})
	if (error) return Response.json({ error: 'Could not add competitor. Check the number and your organizer access.' }, { status: 400, headers: cors })
	return Response.json({ number, pin }, { headers: cors })
})
