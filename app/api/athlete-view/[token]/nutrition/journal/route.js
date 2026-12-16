import { supabaseAdmin } from '@/lib/supabase-admin'
import { NextResponse } from 'next/server'
import { accesAthlete } from '@/lib/athleteAcces'
import { ciqualParId } from '@/lib/ciqualRecherche'
import { REPAS_KEYS, depuisAliment, depuisCiqual, valeursPourQuantite } from '@/lib/nutrition'

export const dynamic = 'force-dynamic'

const JOUR = /^\d{4}-\d{2}-\d{2}$/
const COLONNES = 'id, coach_id, auth_user_id, objectif_kcal, objectif_proteines, objectif_glucides, objectif_lipides'

// Journée du sportif : ses entrées et les objectifs fixés par le coach.
export async function GET(request, { params }) {
  const { token } = await params
  const { athlete, reponse } = await accesAthlete(token, COLONNES)
  if (reponse) return reponse

  const jour = new URL(request.url).searchParams.get('jour')
  if (!JOUR.test(jour || '')) return NextResponse.json({ error: 'jour invalide' }, { status: 400 })

  const { data, error } = await supabaseAdmin.from('nutrition_journal')
    .select('id, repas, nom, quantite_g, kcal, proteines, glucides, lipides, aliment_id, ciqual_id, created_at')
    .eq('athlete_id', athlete.id).eq('jour', jour).order('created_at')
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  return NextResponse.json({
    entrees: data || [],
    objectifs: { kcal: athlete.objectif_kcal, proteines: athlete.objectif_proteines, glucides: athlete.objectif_glucides, lipides: athlete.objectif_lipides },
  })
}

// Les valeurs sont recalculées ici depuis la source (aliment en base ou CIQUAL), pas reprises du
// navigateur : le journal sert aussi au coach, il ne doit pas dépendre de ce que le client envoie.
export async function POST(request, { params }) {
  const { token } = await params
  const { athlete, reponse } = await accesAthlete(token)
  if (reponse) return reponse

  const { jour, repas, source, id, quantite_g } = await request.json()
  const quantite = Number(quantite_g)
  if (!JOUR.test(jour || '')) return NextResponse.json({ error: 'jour invalide' }, { status: 400 })
  if (!REPAS_KEYS.includes(repas)) return NextResponse.json({ error: 'repas invalide' }, { status: 400 })
  if (!(quantite > 0) || quantite > 5000) return NextResponse.json({ error: 'quantité invalide' }, { status: 400 })

  let aliment = null
  if (source === 'aliment') {
    const { data } = await supabaseAdmin.from('aliments').select('*').eq('id', id).maybeSingle()
    if (data) aliment = depuisAliment(data)
  } else if (source === 'ciqual') {
    const c = ciqualParId(id)
    if (c) aliment = depuisCiqual(c)
  }
  if (!aliment) return NextResponse.json({ error: 'aliment introuvable' }, { status: 404 })

  const { data, error } = await supabaseAdmin.from('nutrition_journal').insert({
    athlete_id: athlete.id, jour, repas, quantite_g: quantite,
    aliment_id: source === 'aliment' ? aliment.id : null,
    ciqual_id: source === 'ciqual' ? aliment.id : null,
    nom: aliment.marque ? `${aliment.nom} · ${aliment.marque}` : aliment.nom,
    ...valeursPourQuantite(aliment.pour100, quantite),
  }).select('id, repas, nom, quantite_g, kcal, proteines, glucides, lipides, aliment_id, ciqual_id, created_at').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  return NextResponse.json({ entree: data })
}

// Changer la quantité d'une entrée déjà notée (avant : il fallait la retirer et la rajouter).
// Même principe que POST : valeurs recalculées côté serveur depuis la source de l'aliment ; pour
// une entrée sans source retrouvable, on garde ses valeurs par gramme (règle de trois).
export async function PATCH(request, { params }) {
  const { token } = await params
  const { athlete, reponse } = await accesAthlete(token)
  if (reponse) return reponse

  const { id, quantite_g } = await request.json()
  const quantite = Number(quantite_g)
  if (!(quantite > 0) || quantite > 5000) return NextResponse.json({ error: 'quantité invalide' }, { status: 400 })

  const { data: entree } = await supabaseAdmin.from('nutrition_journal')
    .select('id, quantite_g, kcal, proteines, glucides, lipides, aliment_id, ciqual_id')
    .eq('id', id).eq('athlete_id', athlete.id).maybeSingle()
  if (!entree) return NextResponse.json({ error: 'entrée introuvable' }, { status: 404 })

  let pour100 = null
  if (entree.aliment_id) {
    const { data } = await supabaseAdmin.from('aliments').select('*').eq('id', entree.aliment_id).maybeSingle()
    if (data) pour100 = depuisAliment(data).pour100
  } else if (entree.ciqual_id) {
    const c = ciqualParId(entree.ciqual_id)
    if (c) pour100 = depuisCiqual(c).pour100
  }
  if (!pour100) {
    const avant = Number(entree.quantite_g)
    if (!(avant > 0)) return NextResponse.json({ error: 'quantité d\'origine inconnue' }, { status: 400 })
    const par100 = v => (v === null || v === undefined ? null : (Number(v) * 100) / avant)
    pour100 = { kcal: par100(entree.kcal), proteines: par100(entree.proteines), glucides: par100(entree.glucides), lipides: par100(entree.lipides) }
  }

  const { data, error } = await supabaseAdmin.from('nutrition_journal')
    .update({ quantite_g: quantite, ...valeursPourQuantite(pour100, quantite) })
    .eq('id', entree.id).eq('athlete_id', athlete.id)
    .select('id, repas, nom, quantite_g, kcal, proteines, glucides, lipides, aliment_id, ciqual_id, created_at').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ entree: data })
}

export async function DELETE(request, { params }) {
  const { token } = await params
  const { athlete, reponse } = await accesAthlete(token)
  if (reponse) return reponse

  const id = new URL(request.url).searchParams.get('id')
  const { error } = await supabaseAdmin.from('nutrition_journal').delete().eq('id', id).eq('athlete_id', athlete.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
