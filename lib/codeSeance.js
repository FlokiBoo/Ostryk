// Codes de séance (Upper Sem 1, Lower Sem 2, FB Sem 1…) et d'exercice (A1, A2, B1…).
//
// La séance porte son libellé et son numéro de semaine en base (program_sessions.seance_lettre /
// seance_numero — colonne historiquement « lettre », aujourd'hui texte libre), saisis par le coach. Le code d'exercice, lui, n'est stocké nulle part : il se déduit de
// la position, bloc par bloc — même découpage que l'éditeur (groupExercisesIntoBlocks) et que
// l'espace sportif (construireBlocs) : une super série = une lettre, ses exercices = 1, 2, 3…
// Les exercices d'échauffement / retour au calme n'ont pas de code.

// Phase (program_sessions.phase_numero) en tête quand le coach l'a renseignée : « P1 · Upper Sem 1 ».
export function codeSeance(s) {
  const lettre = (s?.seance_lettre || '').trim()
  const parts = []
  if (s?.phase_numero != null) parts.push(`P${s.phase_numero}`)
  if (lettre) parts.push(s.seance_numero != null ? `${lettre} Sem ${s.seance_numero}` : lettre)
  return parts.length ? parts.join(' · ') : null
}

// Filtre Supabase « même phase » (une phase vide ne rejoint que les séances sans phase).
export const memePhase = (query, phase) => (phase == null ? query.is('phase_numero', null) : query.eq('phase_numero', phase))

// Libellé libre (Upper, Lower, FB…) : pas d'espace en tête ni d'espaces doublés, 20 caractères max.
// L'espace final est gardé pendant la frappe ; il est retiré à l'enregistrement.
export function normaliserLettre(v) {
  return (v || '').replace(/^\s+/, '').replace(/\s{2,}/g, ' ').slice(0, 20)
}

const HORS_CODE = ['warmup', 'cooldown']

// rows : lignes program_exercises triées par order_index. Renvoie un tableau aligné sur rows
// (code ou null).
export function codesExercices(rows) {
  const codes = []
  let lettre = -1
  let rang = 0
  let precedent = null
  rows.forEach(r => {
    if (HORS_CODE.includes(r.block_type)) { codes.push(null); precedent = null; return }
    const memeBloc = precedent && r.superset_group && precedent.superset_group === r.superset_group && precedent.block_type === r.block_type
    if (memeBloc) rang += 1
    else { lettre += 1; rang = 1 }
    codes.push(`${String.fromCharCode(65 + lettre)}${rang}`)
    precedent = r
  })
  return codes
}

// { A1: 'Squat', A2: 'Pompes', … }
export function nomsParCode(rows) {
  const codes = codesExercices(rows)
  const map = {}
  rows.forEach((r, i) => { if (codes[i]) map[codes[i]] = { nom: (r.name || '').trim(), id: r.id } })
  return map
}

export const memeNom = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase()
