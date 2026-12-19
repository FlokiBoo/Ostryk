import { supabaseAdmin } from '@/lib/supabase-admin'
import { NextResponse } from 'next/server'
import { perimetreCoach } from '@/lib/perimetreCoach'
import { sendEmailBatch } from '@/lib/email'
import { sendPushToAthlete } from '@/lib/push'
import { KINDS, texteNotification, htmlNotification } from '@/lib/notificationsClient'

const SITE = 'https://www.ostryk.fr'

// Notifie des sportifs du coach connecté, avec les canaux choisis client par client dans la
// fenêtre NotifierClientsModal : body { kind, title, programId?, destinataires: [{ id, email, push }] }.
// La cloche in-app reçoit toujours une ligne (trace de ce qui a été envoyé), le mail et le push
// seulement si cochés.
export async function POST(request) {
  const { kind, title, programId, destinataires } = await request.json()
  if (!KINDS.includes(kind) || !title?.trim() || !Array.isArray(destinataires) || !destinataires.length) {
    return NextResponse.json({ error: 'Paramètres invalides.' }, { status: 400 })
  }

  const perimetre = await perimetreCoach()
  if (!perimetre?.estCoach) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const choix = new Map(destinataires.map(d => [d.id, { email: !!d.email, push: !!d.push }]))
  const { data: athletes } = await supabaseAdmin.from('athletes')
    .select('id, name, email, token')
    .in('id', [...choix.keys()])
    .eq('coach_id', perimetre.coachId)
    .neq('archived', true)
  if (!athletes?.length) return NextResponse.json({ sent: { email: 0, push: 0, inapp: 0 } })

  // Pour un programme mis en sélection libre, le mail reprend l'explication du coach comme avant.
  let complement = null
  if (kind === 'program_available' && programId) {
    const { data: prog } = await supabaseAdmin.from('programs').select('coach_id').eq('id', programId).maybeSingle()
    if (prog?.coach_id === perimetre.coachId) {
      const { data: sessions } = await supabaseAdmin.from('program_sessions')
        .select('session_type, coach_notes').eq('program_id', programId).eq('visible_client', true)
      complement = (sessions || []).find(s => s.session_type === 'explication')?.coach_notes?.trim() || null
    }
  }

  const { sujet, titre, corps } = texteNotification(kind, title)

  const { error: inappErr } = await supabaseAdmin.from('notifications').insert(athletes.map(a => ({
    athlete_id: a.id, type: `client_${kind}`, title: titre, body: corps, link: `/s/${a.token}`,
  })))
  if (inappErr) console.error('notify/client: insertion cloche échouée', inappErr)

  const mails = athletes.filter(a => choix.get(a.id)?.email && a.email).map(a => ({
    to: a.email,
    subject: sujet,
    html: htmlNotification({ prenom: a.name?.split(' ')[0] || '', corps, lien: `${SITE}/s/${a.token}`, complement }),
  }))
  const nbMails = mails.length ? await sendEmailBatch(mails) : 0

  const pushs = athletes.filter(a => choix.get(a.id)?.push)
  const resultatsPush = await Promise.allSettled(pushs.map(a => sendPushToAthlete(a.id, { title: titre, body: corps, link: `/s/${a.token}` })))

  return NextResponse.json({
    sent: {
      email: nbMails,
      push: resultatsPush.filter(r => r.status === 'fulfilled').length,
      inapp: inappErr ? 0 : athletes.length,
    },
  })
}
