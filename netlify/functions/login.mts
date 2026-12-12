// POST {username, password} → session tokens. Lets people sign in with their username.
import type { Config } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'
import { loginWithUsername } from './lib/login'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../src/config'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? SUPABASE_URL
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) return json({ error: 'Username sign-in is not set up yet. Sign in with your email.' }, 503)
  const admin = createClient(url, secret, { auth: { persistSession: false } })
  const body = await req.json().catch(() => ({})) as { username?: unknown; password?: unknown }
  const r = await loginWithUsername({
    async emailForUsername(username) {
      const { data } = await admin.from('profiles').select('id').eq('username', username).maybeSingle()
      if (!data) return null
      const { data: u } = await admin.auth.admin.getUserById(data.id)
      return u.user?.email ?? null
    },
    async signIn(email, password) {
      const anon = createClient(url, process.env.VITE_SUPABASE_ANON_KEY ?? SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
      const { data } = await anon.auth.signInWithPassword({ email, password })
      return data.session ? { access_token: data.session.access_token, refresh_token: data.session.refresh_token } : null
    },
  }, body.username, body.password)
  return json(r.body, r.status)
}

export const config: Config = { path: '/api/login' }
