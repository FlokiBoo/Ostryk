import { supabaseAdmin } from '@/lib/supabase-admin'
import { perimetreCoach } from '@/lib/perimetreCoach'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Vue admin des coachs : identité du coach, nombre de clients actifs et statut du compte.
// Volontairement rien de plus — l'espace d'un coach invité (clients, programmes, messages) reste
// privé, y compris pour l'admin. Le décompte passe par le client service-role parce que la RLS ne
// donne plus à l'admin la lecture des sportifs des autres coachs.
export async function GET() {
  const perimetre = await perimetreCoach()
  if (!perimetre?.estAdmin) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const { data: coaches, error } = await supabaseAdmin.from('coaches')
    .select('id, email, name, is_admin, created_at').order('created_at')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const { data: sportifs } = await supabaseAdmin.from('athletes')
    .select('coach_id').not('archived', 'is', true).not('is_coach', 'is', true).eq('is_test', false)
  const nbClients = {}
  for (const s of sportifs || []) nbClients[s.coach_id] = (nbClients[s.coach_id] || 0) + 1

  const liste = await Promise.all((coaches || []).map(async c => {
    const { data } = await supabaseAdmin.auth.admin.getUserById(c.id)
    const banniJusqua = data?.user?.banned_until ? new Date(data.user.banned_until) : null
    return {
      ...c,
      nb_clients: nbClients[c.id] || 0,
      actif: !banniJusqua || banniJusqua <= new Date(),
      invitation_acceptee: !!data?.user?.last_sign_in_at,
    }
  }))

  return NextResponse.json({ coaches: liste }, { headers: { 'Cache-Control': 'no-store' } })
}

// Désactiver / réactiver un coach invité : bloque sa connexion (ban Supabase Auth) sans rien
// supprimer — ses clients et programmes restent intacts et réapparaissent s'il est réactivé.
export async function PATCH(request) {
  const perimetre = await perimetreCoach()
  if (!perimetre?.estAdmin) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const { coachId, actif } = await request.json()
  if (!coachId || typeof actif !== 'boolean') return NextResponse.json({ error: 'paramètres invalides' }, { status: 400 })
  if (coachId === perimetre.coachId) return NextResponse.json({ error: 'Tu ne peux pas désactiver ton propre compte.' }, { status: 400 })

  const { data: cible } = await supabaseAdmin.from('coaches').select('id, is_admin').eq('id', coachId).maybeSingle()
  if (!cible) return NextResponse.json({ error: 'coach introuvable' }, { status: 404 })
  if (cible.is_admin) return NextResponse.json({ error: 'Un compte admin ne se désactive pas ici.' }, { status: 400 })

  const { error } = await supabaseAdmin.auth.admin.updateUserById(coachId, { ban_duration: actif ? 'none' : '876000h' })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
