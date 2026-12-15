import { supabaseAdmin } from '@/lib/supabase-admin'
import { NextResponse } from 'next/server'
import { accesAthlete } from '@/lib/athleteAcces'
import { joursParCreneau, lundiDe } from '@/lib/planRepas'

export const dynamic = 'force-dynamic'

const JOUR = /^\d{4}-\d{2}-\d{2}$/
const COLONNES_ITEM = 'id, ordre, aliment_id, ciqual_id, nom, quantite_g, mesure, kcal, proteines, glucides, lipides'

// Plan du sportif (repas au choix par créneau, avec leurs aliments) et ses choix pour la semaine.
// Le plan assigné doit appartenir au coach du sportif : un sportif peut écrire sa propre ligne
// athletes (RLS), donc nutrition_plan_id seul ne prouve rien (audit sécurité du 15/12/2026).
async function planDuSportif(athlete) {
  if (!athlete.nutrition_plan_id) return null
  const { data } = await supabaseAdmin.from('nutrition_plans').select('id, coach_id').eq('id', athlete.nutrition_plan_id).maybeSingle()
  return data && data.coach_id === athlete.coach_id ? data.id : null
}

async function chargerPlan(planId) {
  const [{ data: plan }, { data: repas }] = await Promise.all([
    supabaseAdmin.from('nutrition_plans').select('id, name, description').eq('id', planId).maybeSingle(),
    supabaseAdmin.from('nutrition_plan_repas').select(`id, creneau, nom, consigne, ordre, items:nutrition_plan_items(${COLONNES_ITEM})`)
      .eq('plan_id', planId).order('ordre'),
  ])
  for (const r of repas || []) r.items = (r.items || []).sort((a, b) => a.ordre - b.ordre)
  return { plan, repas: repas || [] }
}

export async function GET(request, { params }) {
  const { token } = await params
  const { athlete, reponse } = await accesAthlete(token, 'id, coach_id, auth_user_id, nutrition_plan_id')
  if (reponse) return reponse
  const planId = await planDuSportif(athlete)
  if (!planId) return NextResponse.json({ plan: null, repas: [], choix: {} })

  const demandee = new URL(request.url).searchParams.get('semaine')
  const semaine = lundiDe(JOUR.test(demandee || '') ? demandee : undefined)
  const { plan, repas } = await chargerPlan(planId)
  const { data: choix } = await supabaseAdmin.from('nutrition_choix_semaine')
    .select('repas_id, nb_jours').eq('athlete_id', athlete.id).eq('semaine', semaine)

  return NextResponse.json({
    plan, repas, semaine,
    choix: Object.fromEntries((choix || []).map(c => [c.repas_id, c.nb_jours])),
  })
}

// Enregistre la répartition de la semaine : { semaine, choix: { [repas_id]: nb_jours } }.
export async function PUT(request, { params }) {
  const { token } = await params
  const { athlete, reponse } = await accesAthlete(token, 'id, coach_id, auth_user_id, nutrition_plan_id')
  if (reponse) return reponse
  const planId = await planDuSportif(athlete)
  if (!planId) return NextResponse.json({ error: 'Aucun plan assigné.' }, { status: 400 })

  const corps = await request.json().catch(() => ({}))
  if (!JOUR.test(corps.semaine || '')) return NextResponse.json({ error: 'semaine invalide' }, { status: 400 })
  const semaine = lundiDe(corps.semaine)

  const { data: repas } = await supabaseAdmin.from('nutrition_plan_repas').select('id, creneau').eq('plan_id', planId)
  const ids = new Set((repas || []).map(r => r.id))
  const choix = {}
  for (const [id, n] of Object.entries(corps.choix || {})) {
    const nb = Math.round(Number(n))
    if (!ids.has(id) || !(nb >= 0 && nb <= 7)) return NextResponse.json({ error: 'choix invalide' }, { status: 400 })
    choix[id] = nb
  }
  const parCreneau = joursParCreneau(repas, choix)
  if (Object.values(parCreneau).some(n => n > 7)) return NextResponse.json({ error: 'Plus de 7 jours sur un même repas de la journée.' }, { status: 400 })

  const lignes = Object.entries(choix).map(([repas_id, nb_jours]) => ({ athlete_id: athlete.id, semaine, repas_id, nb_jours, updated_at: new Date().toISOString() }))
  if (lignes.length) {
    const { error } = await supabaseAdmin.from('nutrition_choix_semaine').upsert(lignes, { onConflict: 'athlete_id,semaine,repas_id' })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  }
  return NextResponse.json({ semaine, choix })
}
