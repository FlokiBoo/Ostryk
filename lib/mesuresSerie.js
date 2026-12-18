// Mesures d'une série (≠ lib/mesures.js, le suivi corporel) : colonnes que le coach choisit par exercice (program_exercises.metrics,
// tableau ordonné de clés) et valeurs de chaque série (set_details[i].values, objet par clé).
//
// Ajouter une mesure = ajouter une entrée ici, sans migration. `colonneFaite` : colonne de
// program_exercise_sets qui porte la valeur réalisée (historique, records, stats la lisent) ;
// sans elle, la valeur réalisée va dans program_exercise_sets.values_done. Jamais les deux.
import { isCardioMovementName } from '@/lib/raceEstimates'

export const MESURES = {
  reps: { nom: 'Reps', court: 'reps', pas: 1, texte: true, colonneFaite: 'reps_done', colonnePrescrite: 'reps_prescribed' },
  kg: { nom: 'Kg', court: 'kg', pas: 2.5, colonneFaite: 'kg_done', colonnePrescrite: 'kg_prescribed' },
  sec: { nom: 'Durée (s)', court: 'sec', pas: 5 },
  hold_s: { nom: 'Maintien (s)', court: 's', pas: 5, colonneFaite: 'sec_done', colonnePrescrite: 'sec_prescribed' },
  distance_m: { nom: 'Distance (m)', court: 'm', pas: 10 },
  calories: { nom: 'Calories', court: 'cal', pas: 1 },
  rpe: { nom: 'RPE', court: 'RPE', pas: 0.5 },
  rir: { nom: 'RIR', court: 'RIR', pas: 1 },
  pct_1rm: { nom: '% 1RM', court: '%1RM', pas: 2.5 },
  bpm: { nom: 'BPM', court: 'bpm', pas: 1 },
}

export const CLES_MESURES = Object.keys(MESURES)

const connues = cles => (Array.isArray(cles) ? cles.filter(c => MESURES[c]) : [])

const rempli = v => v != null && v !== ''

// Nombre écrit en nombre ou en texte (« 80 », « 7,5 », « -20 ») → nombre. Tout le reste (« PDC »,
// « 20-24 », « 80kg ») est rendu tel quel : jamais de valeur perdue faute d'avoir su la lire.
export function nombreOuTexte(v) {
  if (typeof v === 'number') return v
  const t = String(v).trim()
  return /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : t
}

// Noms (bibliothèque en anglais, programmes importés d'Azeoo en français) qui ne prennent pas de
// charge. Test personas du 16 déc. : « kg » proposé sur R.A.C, Stretching Dynamique, Rotation
// Externe Genou ; « reps » et « kg » sur Running Interval ; « reps » sur une chaise de 45-60 s.
const MOBILITE = /(\bR\.?\s?A\.?\s?C\b|\bCARs?\b|Mobilit[ée]|\bStretch|[ÉE]tirement|Rotation\s+(Externe|Interne)\s+(du\s+|de\s+la\s+)?(Genou|Hanche)|\bOpen\s?Book\b|\bLizard\b|\bCat\s?Cow\b|\b90\s?\/\s?90\b)/i
const ISOMETRIE = /(\bChaise\b|\bWall\s?Sit\b|\bGainage\b|\bPlanche\b|\bPlank\b|\bHollow\s+(Hold|Body)\b|\bDead\s?Hang\b)/i
// Isométries que Maxime charge (18 déc. 2026) : temps + charge.
const ISOMETRIE_CHARGEE = /(\bKswiss\s+Plank\b|\bWall\s?Sit\b)/i
const COURSE = /\b(Running|Course|Footing|Fractionn[ée]|Sprints?)\b/i

// Défaut à l'ajout d'un exercice, d'après son nom.
export function mesuresParDefaut(nom) {
  const n = (nom || '').trim()
  if (/-\s*Iso\s+(Hold|Overcoming)\s*$/i.test(n)) return ['hold_s']
  if (/-\s*PR[LH]\s*$/i.test(n)) return ['reps', 'hold_s']
  if (/\b(Jump|Jumps|Pogo|Pogos|Throw|Throws|Pass|Passes)\b/i.test(n)) return ['reps']
  if (isCardioMovementName(n)) return ['distance_m', 'sec']
  if (COURSE.test(n)) return ['sec', 'distance_m']
  if (ISOMETRIE_CHARGEE.test(n)) return ['hold_s', 'kg']
  if (ISOMETRIE.test(n)) return ['hold_s']
  if (MOBILITE.test(n)) return ['reps']
  return ['reps', 'kg']
}

// Prescription écrite comme une durée (« 45-60sec », « 30 s », « 20-40" ») : l'exercice se tient,
// il ne se compte pas en reps.
const DUREE = /^\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?\s*(?:s|secs?|secondes?|"|'')$/i

// Mesures et valeurs prescrites d'un exercice importé (JSON ou Azeoo) : le nom d'abord, puis la
// prescription quand elle trahit une durée.
export function mesuresImport(nom, reps, maintien = false) {
  if (maintien) return { metrics: ['hold_s'], valeurs: {} }
  const r = reps == null ? '' : String(reps).trim()
  const parNom = mesuresParDefaut(nom)
  if (r && DUREE.test(r)) {
    const duree = r.replace(/\s*(secs?|secondes?|s|"|'')$/i, '')
    if (parNom.includes('sec')) return { metrics: parNom, valeurs: { sec: duree } }
    return { metrics: ['hold_s'], valeurs: { hold_s: duree } }
  }
  // Sinon le texte du coach va dans les reps, ou à défaut dans la première mesure : il reste
  // affiché au sportif (« Prévu : 2 min allure challengeante »), jamais perdu.
  const cle = parNom.includes('reps') ? 'reps' : parNom[0]
  return { metrics: parNom, valeurs: r ? { [cle]: r } : {} }
}

// Séance pas encore migrée (partie B de 20261130090000_mesures_exercice.sql) : mesures déduites
// des anciennes clés, en lecture seule — même règle que la migration.
function mesuresAnciennes(details, reps) {
  const d = Array.isArray(details) ? details.filter(Boolean) : []
  const ecrites = d.map(x => x.unites).find(u => Array.isArray(u) && u.length)
  const aSec = d.some(x => rempli(x.sec))
  const aKg = d.some(x => rempli(x.kg))
  const unites = ecrites || (aSec ? (aKg ? ['sec', 'kg'] : ['sec']) : ['kg'])
  const aReps = d.some(x => x.reps != null && x.reps !== '') || (reps != null && reps !== '')
  const out = (aReps || !unites.includes('sec')) ? ['reps'] : []
  unites.forEach(u => out.push(u === 'sec' ? 'hold_s' : u))
  return connues([...new Set(out)])
}

// Prescription du coach (vue sportif, fiche coach). Nombre pur → pré-rempli. Valeur simple, éventuellement
// suivie d'une unité (« 30s », « 8-10 », « 20-40s », « 15-20" ») → pré-remplie avec sa borne basse.
// Tout le reste (« 2 positions x 5s », « PDC », « 10 / Côté ») → champ vide : un nombre extrait de ce texte
// serait faux. Hors nombre pur, le texte du coach est affiché sous le champ (« Prévu : … »).
export function lirePrescription(v) {
  if (v === null || v === undefined || v === '') return { nombre: null, texte: null }
  if (typeof v === 'number') return { nombre: v, texte: null }
  const t = String(v).trim()
  if (/^-?\d+([.,]\d+)?$/.test(t)) return { nombre: parseFloat(t.replace(',', '.')), texte: null }
  // « 2x16 », « 2 × 16 kg » : deux haltères de 16 → on pré-remplit la charge d'un haltère (16), le
  // texte du coach reste affiché dessous. Avant, champ vide : le sportif ne savait pas quoi saisir.
  const paire = t.match(/^(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(?:kg)?$/i)
  if (paire) return { nombre: parseFloat(paire[2].replace(',', '.')), texte: t }
  const simple = t.match(/^(\d+(?:[.,]\d+)?)(?:\s*-\s*\d+(?:[.,]\d+)?)?\s*(?:s|secs?|secondes?|"|''|kg|reps?|min|m|cal)?$/i)
  return { nombre: simple ? parseFloat(simple[1].replace(',', '.')) : null, texte: t }
}

// Colonnes affichées pour une ligne program_exercises.
export function mesuresDeLigne(e) {
  const ecrites = connues(e?.metrics)
  if (ecrites.length) return ecrites
  return mesuresAnciennes(e?.set_details, e?.reps)
}

// Valeurs prescrites de la série k : `values`, sinon les anciennes clés (lecture seule).
export function valeursSerie(e, k) {
  const d = (Array.isArray(e?.set_details) ? e.set_details[k] : null) || {}
  if (d.values && typeof d.values === 'object') return d.values
  const v = {}
  if (d.reps != null && d.reps !== '') v.reps = d.reps
  if (rempli(d.kg)) v.kg = nombreOuTexte(d.kg)
  if (rempli(d.sec)) v.hold_s = nombreOuTexte(d.sec)
  return v
}

// Valeur réalisée d'une mesure (ou prescription figée à la saisie, `prescrite`), lue là où elle
// est stockée.
export function valeurFaite(serie, cle, prescrite = false) {
  if (!serie) return null
  const col = MESURES[cle]?.[prescrite ? 'colonnePrescrite' : 'colonneFaite']
  const v = col ? serie[col] : serie[prescrite ? 'values_prescribed' : 'values_done']?.[cle]
  return v === '' || v === undefined ? null : v
}

// Libellé court « 8 reps × 80 kg · RPE 8 » d'une série prescrite.
export function resumeSerie(valeurs, mesures) {
  return mesures
    .filter(c => valeurs?.[c] != null && valeurs[c] !== '')
    .map(c => {
      const v = typeof valeurs[c] === 'number' ? String(valeurs[c]).replace('.', ',') : valeurs[c]
      return ['rpe', 'rir'].includes(c) ? `${MESURES[c].court} ${v}` : `${v} ${MESURES[c].court}`
    })
    .join(' × ')
}

// Valeur d'une mesure résumée sur toutes les séries : "15" si identique partout, "10/15/20" sinon.
// null si l'exercice n'affiche pas cette mesure ou ne la prescrit nulle part.
export function resumeMesure(e, cle) {
  if (!mesuresDeLigne(e).includes(cle)) return null
  const n = Array.isArray(e?.set_details) ? e.set_details.length : 0
  const valeurs = Array.from({ length: n }, (_, k) => valeursSerie(e, k)[cle]).filter(v => v != null && v !== '')
  if (!valeurs.length) return null
  return [...new Set(valeurs.map(String))].length === 1 ? String(valeurs[0]) : valeurs.join('/')
}

// ─── Réalisé : SEULE porte de lecture d'une série faite (program_exercise_sets) ───────────────
// reps / kg / hold_s vivent dans reps_done / kg_done / sec_done, les autres mesures dans
// values_done. Historique, séance réalisée, panneau de groupe, éditeur et vue sportif passent par
// ici : aucun écran ne lit ces colonnes en direct.
export function valeursFaites(serie, prescrite = false) {
  if (!serie) return {}
  const out = {}
  CLES_MESURES.forEach(cle => {
    const v = valeurFaite(serie, cle, prescrite)
    if (v !== null && v !== undefined && v !== '') out[cle] = v
  })
  return out
}

export const serieRemplie = serie => Object.keys(valeursFaites(serie)).length > 0

// « 8 reps × 80 kg × RPE 8 », dans l'ordre des colonnes de l'exercice quand on le connaît.
export function resumeFait(serie, mesures = CLES_MESURES, prescrite = false) {
  const v = valeursFaites(serie, prescrite)
  const ordre = [...mesures.filter(c => c in v), ...Object.keys(v).filter(c => !mesures.includes(c))]
  return resumeSerie(v, ordre)
}
