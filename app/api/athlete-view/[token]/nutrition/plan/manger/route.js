import { supabaseAdmin } from '@/lib/supabase-admin'
import { NextResponse } from 'next/server'
import { accesAthlete } from '@/lib/athleteAcces'

export const dynamic = 'force-dynamic'

const JOUR = /^\d{4}-\d{2}-\d{2}$/

// « J'ai mangé ça » : copie les aliments d'un repas du plan dans le journal du jour, au créneau du
// repas. Le sportif ajuste ensuite ligne par ligne comme une saisie normale.
export async function POST(request, { params }) {
  const { token } = await params
  const { athlete, reponse } = await accesAthlete(token, 'id, coach_id, auth_user_id, nutrition_plan_id')
  if (reponse) return reponse

  const { jour, repas_id } = await request.json().catch(() => ({}))
  if (!JOUR.test(jour || '')) return NextResponse.json({ error: 'jour invalide' }, { status: 400 })

  const { data: repas } = await supabaseAdmin.from('nutrition_plan_repas')
    .select('id, plan_id, creneau, items:nutrition_plan_items(aliment_id, ciqual_id, nom, quantite_g, kcal, proteines, glucides, lipides, ordre)')
    .eq('id', repas_id).maybeSingle()
  if (!repas || repas.plan_id !== athlete.nutrition_plan_id) return NextResponse.json({ error: 'repas introuvable' }, { status: 404 })
  // Même règle que la route plan : le plan doit être celui d'un plan du coach du sportif.
  const { data: plan } = await supabaseAdmin.from('nutrition_plans').select('coach_id').eq('id', repas.plan_id).maybeSingle()
  if (!plan || plan.coach_id !== athlete.coach_id) return NextResponse.json({ error: 'repas introuvable' }, { status: 404 })

  const lignes = (repas.items || []).sort((a, b) => a.ordre - b.ordre).map(({ ordre: _o, ...it }) => ({ ...it, athlete_id: athlete.id, jour, repas: repas.creneau }))
  if (!lignes.length) return NextResponse.json({ entrees: [] })
  const { data, error } = await supabaseAdmin.from('nutrition_journal').insert(lignes)
    .select('id, repas, nom, quantite_g, kcal, proteines, glucides, lipides, aliment_id, ciqual_id, created_at')
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ entrees: data || [] })
}
