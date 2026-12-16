// Plans nutrition « repas au choix » : calculs partagés entre Nutrition › Plans (coach), les routes
// /api/athlete-view/[token]/nutrition/plan et l'onglet Nutrition du sportif.
import { REPAS, jourLocal, totaux } from '@/lib/nutrition'

// Écart toléré entre les repas d'un même créneau : au-delà, une combinaison libre peut sortir la
// journée de la cible, ce que le choix libre du sportif suppose impossible.
export const TOLERANCE_CRENEAU = 0.1

// Lundi de la semaine d'une date AAAA-MM-JJ (ou d'aujourd'hui), en date locale.
export function lundiDe(jour = jourLocal()) {
  const [a, m, j] = jour.split('-').map(Number)
  const d = new Date(a, m - 1, j)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return jourLocal(d)
}

export function decalerSemaine(lundi, semaines) {
  const [a, m, j] = lundi.split('-').map(Number)
  return jourLocal(new Date(a, m - 1, j + 7 * semaines))
}

// Repas (avec items) → regroupés par créneau dans l'ordre des REPAS, totaux par repas.
export function parCreneau(repas) {
  return REPAS.map(c => ({
    ...c,
    repas: (repas || []).filter(r => r.creneau === c.key)
      .sort((x, y) => (x.ordre ?? 0) - (y.ordre ?? 0))
      .map(r => ({ ...r, totaux: totaux(r.items) })),
  })).filter(c => c.repas.length)
}

// Écart max (en fraction) entre les repas d'un créneau, sur les kcal et sur les protéines.
export function ecartCreneau(repasDuCreneau) {
  if (repasDuCreneau.length < 2) return 0
  let pire = 0
  for (const k of ['kcal', 'proteines']) {
    const v = repasDuCreneau.map(r => r.totaux[k])
    const min = Math.min(...v), max = Math.max(...v)
    if (max > 0) pire = Math.max(pire, (max - min) / max)
  }
  return pire
}

// Journée moyenne d'un plan : la moyenne des repas de chaque créneau, additionnée.
export function journeeMoyenne(creneaux) {
  const t = { kcal: 0, proteines: 0, glucides: 0, lipides: 0 }
  for (const c of creneaux) {
    for (const k of Object.keys(t)) t[k] += c.repas.reduce((s, r) => s + r.totaux[k], 0) / c.repas.length
  }
  for (const k of Object.keys(t)) t[k] = Math.round(t[k])
  return t
}

// Écart toléré entre la journée moyenne du plan et l'objectif kcal de la fiche client. Au-delà, le
// client voit deux chiffres qui se contredisent (« X kcal sur Y » et son plan) : test personas du
// 16 déc., jusqu'à +85 %. Même seuil que l'écart entre repas d'un créneau.
export const TOLERANCE_OBJECTIF = 0.1

// Écart signé (fraction) de la journée moyenne du plan par rapport à l'objectif, ou null si l'un
// des deux manque. +0,85 = le plan apporte 85 % de plus que l'objectif.
export function ecartPlanObjectif(kcalPlan, objectifKcal) {
  const o = Number(objectifKcal), p = Number(kcalPlan)
  if (!(o > 0) || !(p > 0)) return null
  return (p - o) / o
}

// Liste de courses de la semaine : quantité de chaque aliment × nombre de jours choisis.
// choix : { [repas_id]: nb_jours }. Regroupée par aliment (même source et même nom).
export function listeDeCourses(repas, choix) {
  const lignes = new Map()
  for (const r of repas || []) {
    const n = Number(choix?.[r.id]) || 0
    if (!n) continue
    for (const it of r.items || []) {
      const cle = it.aliment_id || it.ciqual_id || it.nom
      const l = lignes.get(cle) || { cle, nom: it.nom, quantite_g: 0 }
      l.quantite_g += Number(it.quantite_g) * n
      lignes.set(cle, l)
    }
  }
  return [...lignes.values()].map(l => ({ ...l, quantite_g: Math.round(l.quantite_g) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
}

// Jours répartis par créneau (7 au plus).
export function joursParCreneau(repas, choix) {
  const t = {}
  for (const r of repas || []) t[r.creneau] = (t[r.creneau] || 0) + (Number(choix?.[r.id]) || 0)
  return t
}
