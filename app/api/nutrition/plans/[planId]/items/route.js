import { supabaseAdmin } from '@/lib/supabase-admin'
import { NextResponse } from 'next/server'
import { accesPlanCoach } from '@/lib/planCoachAcces'
import { ciqualParId } from '@/lib/ciqualRecherche'
import { depuisAliment, depuisCiqual, valeursPourQuantite } from '@/lib/nutrition'

export const dynamic = 'force-dynamic'

const COLONNES = 'id, repas_id, ordre, aliment_id, ciqual_id, nom, quantite_g, mesure, kcal, proteines, glucides, lipides'

const texte = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

// Aliments de la bibliothèque : partagés (coach_id null) ou ceux du coach, comme la policy SELECT.
async function alimentSource(source, id, coachId) {
  if (source === 'aliment') {
    const { data } = await supabaseAdmin.from('aliments').select('*').eq('id', id).maybeSingle()
    return data && (!data.coach_id || data.coach_id === coachId) ? depuisAliment(data) : null
  }
  if (source === 'ciqual') {
    const c = ciqualParId(id)
    return c ? depuisCiqual(c) : null
  }
  return null
}

async function repasDuPlan(repasId, planId) {
  const { data } = await supabaseAdmin.from('nutrition_plan_repas').select('id, plan_id').eq('id', repasId).maybeSingle()
  return data && data.plan_id === planId ? data : null
}

// Les valeurs sont toujours recalculées ici depuis la source (CIQUAL ou aliment en base), comme le
// journal : le plan ne doit pas dépendre de chiffres envoyés par le navigateur.
export async function POST(request, { params }) {
  const { planId } = await params
  const { reponse, user } = await accesPlanCoach(planId)
  if (reponse) return reponse

  const { repas_id, source, id, quantite_g, mesure } = await request.json().catch(() => ({}))
  const quantite = Number(quantite_g)
  if (!(quantite > 0) || quantite > 5000) return NextResponse.json({ error: 'quantité invalide' }, { status: 400 })
  if (!(await repasDuPlan(repas_id, planId))) return NextResponse.json({ error: 'repas introuvable' }, { status: 404 })
  const aliment = await alimentSource(source, id, user.id)
  if (!aliment) return NextResponse.json({ error: 'aliment introuvable' }, { status: 404 })

  const { count } = await supabaseAdmin.from('nutrition_plan_items').select('id', { count: 'exact', head: true }).eq('repas_id', repas_id)
  const { data, error } = await supabaseAdmin.from('nutrition_plan_items').insert({
    repas_id, ordre: count || 0, quantite_g: quantite, mesure: texte(mesure),
    aliment_id: source === 'aliment' ? aliment.id : null,
    ciqual_id: source === 'ciqual' ? aliment.id : null,
    nom: aliment.marque ? `${aliment.nom} · ${aliment.marque}` : aliment.nom,
    ...valeursPourQuantite(aliment.pour100, quantite),
  }).select(COLONNES).single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  await supabaseAdmin.from('nutrition_plans').update({ updated_at: new Date().toISOString() }).eq('id', planId)
  return NextResponse.json({ item: data })
}

// Changer la quantité (et la mesure) d'un aliment du plan : valeurs recalculées.
export async function PATCH(request, { params }) {
  const { planId } = await params
  const { reponse, user } = await accesPlanCoach(planId)
  if (reponse) return reponse

  const { id, quantite_g, mesure } = await request.json().catch(() => ({}))
  const quantite = Number(quantite_g)
  if (!(quantite > 0) || quantite > 5000) return NextResponse.json({ error: 'quantité invalide' }, { status: 400 })
  const { data: item } = await supabaseAdmin.from('nutrition_plan_items').select(COLONNES).eq('id', id).maybeSingle()
  if (!item || !(await repasDuPlan(item.repas_id, planId))) return NextResponse.json({ error: 'aliment introuvable' }, { status: 404 })
  const aliment = await alimentSource(item.aliment_id ? 'aliment' : 'ciqual', item.aliment_id || item.ciqual_id, user.id)
  if (!aliment) return NextResponse.json({ error: 'source de l’aliment introuvable' }, { status: 404 })

  const { data, error } = await supabaseAdmin.from('nutrition_plan_items').update({
    quantite_g: quantite, mesure: mesure === undefined ? item.mesure : texte(mesure),
    ...valeursPourQuantite(aliment.pour100, quantite),
  }).eq('id', id).select(COLONNES).single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ item: data })
}

export async function DELETE(request, { params }) {
  const { planId } = await params
  const { reponse } = await accesPlanCoach(planId)
  if (reponse) return reponse

  const id = new URL(request.url).searchParams.get('id')
  const { data: item } = await supabaseAdmin.from('nutrition_plan_items').select('id, repas_id').eq('id', id).maybeSingle()
  if (!item || !(await repasDuPlan(item.repas_id, planId))) return NextResponse.json({ error: 'aliment introuvable' }, { status: 404 })
  const { error } = await supabaseAdmin.from('nutrition_plan_items').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
