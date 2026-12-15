import { supabaseAdmin } from '@/lib/supabase-admin'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { indexBibliotheque, preparerImport } from '@/lib/importProgramme'

export const dynamic = 'force-dynamic'

// Import d'un programme complet pour UN sportif du coach connecté (format : lib/importProgramme.js).
// Réservé au coach propriétaire du sportif, sans passe-droit admin (même règle que accesAthlete).
// Les noms d'exercices sont rattachés à la bibliothèque (casse et accents ignorés) ; ceux qui n'y
// sont pas sont importés tels quels et listés dans la réponse : sans nom exact, le sportif n'a pas
// de vidéo, et c'est le premier défaut d'une phase reprise d'Azeoo (noms français ≠ bibliothèque).
export async function POST(request) {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return cookieStore.getAll() }, setAll(cookiesToSet) { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { data: coach } = await supabaseAdmin.from('coaches').select('id').eq('id', user.id).maybeSingle()
  if (!coach) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const corps = await request.json().catch(() => null)
  const athleteId = corps?.athleteId
  if (typeof athleteId !== 'string' || !athleteId) return NextResponse.json({ error: 'athleteId requis' }, { status: 400 })
  const { data: athlete } = await supabaseAdmin.from('athletes').select('id, coach_id').eq('id', athleteId).maybeSingle()
  if (!athlete) return NextResponse.json({ error: 'sportif introuvable' }, { status: 404 })
  if (athlete.coach_id !== user.id) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const { data: mouvements } = await supabaseAdmin.from('movements').select('id, name')
    .or(`coach_id.is.null,coach_id.eq.${user.id}`)
  const prep = preparerImport(corps.programme, indexBibliotheque(mouvements), mouvements)
  if (prep.erreur) return NextResponse.json({ error: prep.erreur }, { status: 400 })

  let precedente = null
  if (prep.phasePrecedenteId) {
    const { data: p } = await supabaseAdmin.from('programs').select('id').eq('id', prep.phasePrecedenteId).eq('athlete_id', athleteId).maybeSingle()
    if (!p) return NextResponse.json({ error: 'Phase précédente introuvable chez ce sportif.' }, { status: 400 })
    precedente = p.id
  }

  const { data: prog, error: errProg } = await supabaseAdmin.from('programs')
    .insert({ ...prep.programme, athlete_id: athleteId, coach_id: user.id, previous_phase_program_id: precedente })
    .select('id').single()
  if (errProg) return NextResponse.json({ error: errProg.message }, { status: 400 })

  // Pas de transaction possible via l'API : au premier échec, le programme est supprimé (cascade
  // sur séances et exercices) pour ne jamais laisser une phase à moitié importée.
  const annuler = async (message) => {
    await supabaseAdmin.from('programs').delete().eq('id', prog.id)
    return NextResponse.json({ error: message }, { status: 400 })
  }

  const { data: seances, error: errSeances } = await supabaseAdmin.from('program_sessions')
    .insert(prep.seances.map((s, i) => ({ ...s.ligne, program_id: prog.id, order_index: i })))
    .select('id, order_index')
  if (errSeances || seances?.length !== prep.seances.length) return annuler(errSeances?.message || 'Séances non créées.')
  const idParOrdre = new Map(seances.map(s => [s.order_index, s.id]))

  const lignes = prep.seances.flatMap((s, i) => s.exercices.map((e, k) => ({ ...e, program_session_id: idParOrdre.get(i), order_index: k })))
  for (let i = 0; i < lignes.length; i += 500) {
    const { error } = await supabaseAdmin.from('program_exercises').insert(lignes.slice(i, i + 500))
    if (error) return annuler(error.message)
  }

  return NextResponse.json({
    programId: prog.id,
    seances: prep.seances.length,
    exercices: lignes.length,
    horsBibliotheque: prep.horsBibliotheque,
  })
}
