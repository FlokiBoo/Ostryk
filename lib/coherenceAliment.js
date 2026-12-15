// Contrôle de cohérence d'une fiche aliment : les kcal annoncées doivent retomber sur les macros
// (4 kcal/g protéines et glucides, 9 kcal/g lipides, 2 kcal/g fibres comme sur les étiquettes UE).
// Une erreur de saisie dans Open Food Facts ou une photo mal lue (kJ pris pour des kcal, valeurs
// « par portion » au lieu de « pour 100 g ») se voit presque toujours ici.
// Tolérance ± 15 %, avec un plancher de 15 kcal : sur un légume ou une boisson à 20 kcal, les
// arrondis de l'étiquette suffisent à dépasser 15 %. Alcool et polyols ne sont pas comptés : une
// bière ou un chewing-gum sans sucre peut donc sortir incohérent, le coach tranche.
export const TOLERANCE_COHERENCE = 0.15
const PLANCHER_KCAL = 15

const num = v => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(',', '.')))

// → { verifiable: false } si une valeur manque, sinon { verifiable: true, coherent, kcal, kcalMacros }
export function coherenceAliment({ kcal, proteines, glucides, lipides, fibres }) {
  const [k, p, g, l] = [kcal, proteines, glucides, lipides].map(num)
  if ([k, p, g, l].some(v => v === null || !Number.isFinite(v))) return { verifiable: false }
  const f = num(fibres)
  const kcalMacros = Math.round(4 * p + 4 * g + 9 * l + 2 * (Number.isFinite(f) ? f : 0))
  const ecart = Math.abs(k - kcalMacros)
  return { verifiable: true, coherent: ecart <= Math.max(TOLERANCE_COHERENCE * k, PLANCHER_KCAL), kcal: k, kcalMacros }
}

// Raccourci pour une ligne de la table `aliments`.
export const coherenceLigne = a => coherenceAliment({
  kcal: a.kcal_100g, proteines: a.proteines_100g, glucides: a.glucides_100g, lipides: a.lipides_100g, fibres: a.fibres_100g,
})
