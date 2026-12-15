import { supabaseAdmin } from '@/lib/supabase-admin'
import { NextResponse } from 'next/server'
import { accesPlanCoach } from '@/lib/planCoachAcces'
import { ciqualParId, ciqualParNomExact, rechercherCiqual } from '@/lib/ciqualRecherche'
import { REPAS_KEYS, depuisCiqual, valeursPourQuantite } from '@/lib/nutrition'

export const dynamic = 'force-dynamic'

const texte = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

// Import d'un plan préparé hors de l'app (menus proposés par Claude à partir du prompt nutrition) :
// { repas: [{ creneau, nom, consigne?, items: [{ ciqual_id? | aliment, grammes, mesure? }] }] }.
// Les noms doivent correspondre EXACTEMENT à un libellé CIQUAL : une correspondance approchée
// pourrait changer l'aliment sans qu'on le voie. Au moindre nom inconnu, rien n'est importé et la
// réponse liste les noms en cause avec des suggestions.
export async function POST(request, { params }) {
  const { planId } = await params
  const { reponse } = await accesPlanCoach(planId)
  if (reponse) return reponse

  const corps = await request.json().catch(() => null)
  const repas = Array.isArray(corps?.repas) ? corps.repas : null
  if (!repas?.length) return NextResponse.json({ error: 'Format attendu : { "repas": [ … ] }' }, { status: 400 })
  if (repas.length > 60) return NextResponse.json({ error: '60 repas au plus par import.' }, { status: 400 })

  const inconnus = []
  const prets = []
  for (const [i, r] of repas.entries()) {
    if (!REPAS_KEYS.includes(r.creneau)) return NextResponse.json({ error: `Repas ${i + 1} : créneau invalide (${REPAS_KEYS.join(', ')}).` }, { status: 400 })
    if (!texte(r.nom)) return NextResponse.json({ error: `Repas ${i + 1} : nom manquant.` }, { status: 400 })
    const items = []
    for (const it of (Array.isArray(r.items) ? r.items : []).slice(0, 30)) {
      const grammes = Number(it.grammes ?? it.quantite_g)
      if (!(grammes > 0) || grammes > 5000) return NextResponse.json({ error: `Repas « ${r.nom} » : quantité invalide pour ${it.aliment || it.ciqual_id}.` }, { status: 400 })
      const c = it.ciqual_id ? ciqualParId(String(it.ciqual_id)) : ciqualParNomExact(texte(it.aliment) || '')
      if (!c) { inconnus.push({ repas: r.nom, aliment: it.aliment || it.ciqual_id, suggestions: rechercherCiqual(texte(it.aliment) || '', 3).map(s => s.name) }); continue }
      items.push({ ciqual_id: c.id, nom: c.name, quantite_g: grammes, mesure: texte(it.mesure), ...valeursPourQuantite(depuisCiqual(c).pour100, grammes) })
    }
    prets.push({ creneau: r.creneau, nom: texte(r.nom), consigne: texte(r.consigne, 1000), items })
  }
  if (inconnus.length) return NextResponse.json({ error: 'Aliments introuvables dans CIQUAL : rien n’a été importé.', inconnus }, { status: 422 })

  const { count } = await supabaseAdmin.from('nutrition_plan_repas').select('id', { count: 'exact', head: true }).eq('plan_id', planId)
  let ordre = count || 0
  for (const r of prets) {
    const { data: ligne, error } = await supabaseAdmin.from('nutrition_plan_repas')
      .insert({ plan_id: planId, creneau: r.creneau, nom: r.nom, consigne: r.consigne, ordre: ordre++ }).select('id').single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    if (r.items.length) {
      const { error: e2 } = await supabaseAdmin.from('nutrition_plan_items').insert(r.items.map((it, k) => ({ ...it, repas_id: ligne.id, ordre: k })))
      if (e2) return NextResponse.json({ error: e2.message }, { status: 400 })
    }
  }
  await supabaseAdmin.from('nutrition_plans').update({ updated_at: new Date().toISOString() }).eq('id', planId)
  return NextResponse.json({ importes: prets.length })
}
