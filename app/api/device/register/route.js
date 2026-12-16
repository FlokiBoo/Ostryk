import { supabaseAdmin } from '@/lib/supabase-admin'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { enregistrerAppareil } from '@/lib/appareils'

// Validation d'un nouvel appareil (/verify-device) : le code reçu par email est vérifié ICI, pas
// dans le navigateur. Sans ça, n'importe quelle session connectée (lien magique intercepté, compte
// prêté) enregistrait son appareil sans jamais voir le code.
export async function POST(request) {
  const { deviceId, code } = await request.json().catch(() => ({}))
  if (!deviceId) return NextResponse.json({ error: 'deviceId requis' }, { status: 400 })
  if (!String(code || '').trim()) return NextResponse.json({ error: 'code requis' }, { status: 400 })

  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return cookieStore.getAll() }, setAll(cookiesToSet) { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { data: athlete } = await supabaseAdmin.from('athletes').select('id, max_devices').eq('auth_user_id', user.id).single()
  if (!athlete) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  // Client anonyme jetable, sans persistance : la vérification consomme le code et ouvre une
  // session qu'on jette aussitôt, sans toucher aux cookies de l'utilisateur.
  const verif = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await verif.auth.verifyOtp({ email: user.email, token: String(code).trim(), type: 'email' })
  if (error || data?.user?.id !== user.id) return NextResponse.json({ error: 'code invalide' }, { status: 401 })

  const res = await enregistrerAppareil(athlete, deviceId)
  if (res.error) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true })
}
