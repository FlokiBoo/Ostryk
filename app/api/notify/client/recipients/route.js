import { supabaseAdmin } from '@/lib/supabase-admin'
import { NextResponse } from 'next/server'
import { perimetreCoach } from '@/lib/perimetreCoach'

// Destinataires possibles d'une notification, pour la fenêtre de choix : nom + canaux joignables.
// ?ids=a,b,c pour des sportifs précis, ?tous=1 pour tous les sportifs actifs du coach. Les adresses
// e-mail ne sortent pas d'ici, seul leur présence est renvoyée.
export async function GET(request) {
  const perimetre = await perimetreCoach()
  if (!perimetre?.estCoach) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const tous = searchParams.get('tous') === '1'
  const ids = (searchParams.get('ids') || '').split(',').map(s => s.trim()).filter(Boolean)
  if (!tous && !ids.length) return NextResponse.json({ recipients: [] })

  let q = supabaseAdmin.from('athletes').select('id, name, email')
    .eq('coach_id', perimetre.coachId).neq('archived', true).order('name')
  if (!tous) q = q.in('id', ids)
  const { data: athletes, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!athletes?.length) return NextResponse.json({ recipients: [] })

  const { data: tokens } = await supabaseAdmin.from('push_tokens').select('athlete_id').in('athlete_id', athletes.map(a => a.id))
  const avecPush = new Set((tokens || []).map(t => t.athlete_id))

  return NextResponse.json({
    recipients: athletes.map(a => ({ id: a.id, name: a.name, hasEmail: !!a.email?.trim(), hasPush: avecPush.has(a.id) })),
  })
}
