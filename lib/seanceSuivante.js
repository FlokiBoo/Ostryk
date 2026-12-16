// Fin de coaching : « P1 · Upper Sem 2 » → « P1 · Upper Sem 3 » prescrite avec ce que le sportif a
// réellement fait en Sem 2 (reps, kg, maintien… série par série).
//
// - La séance suivante est celle du même programme, même phase, même libellé, numéro + 1. Une
//   séance sans code (seance_lettre) mais dont le titre finit par « S2 » / « Sem 2 » est suivie
//   par le même titre en « S3 » / « Sem 3 ». Une séance sans numéro compte comme la n° 1 (voir
//   seanceSuivanteDe) ; sans libellé ni titre, pas de séance suivante.
// - Si elle existe déjà, ses exercices sont mis à jour (appariés par nom, dans l'ordre), les autres
//   ne bougent pas. Sinon elle est créée : copie de la séance (comme « Dupliquer » de l'éditeur
//   programme) avec la nouvelle prescription, placée en fin de programme.
// - Un exercice sans aucune série saisie garde sa prescription d'origine. Une série saisie
//   remplace les mesures affichées de l'exercice ; les mesures non saisies restent celles prévues.
import { supabase } from '@/lib/supabase'
import { codeSeance, memeNom, memePhase } from '@/lib/codeSeance'
import { copieExercice } from '@/lib/copieExercice'
import { MESURES, mesuresDeLigne, nombreOuTexte, serieRemplie, valeursFaites, valeursSerie } from '@/lib/mesuresSerie'

// « Upper S2 », « Sem 2 », « Semaine 2 », « Séance 2 » en fin de titre.
const TITRE_NUMEROTE = /^(.*?\bS(?:em(?:aine)?|[ée]ance)?\s*)(\d+)(\s*)$/i

// { libelle, champs, filtre(query) } de la séance qui suit `s`, ou null.
// Séance sans numéro (1:1 présentiel : une seule séance par phase, « FB » sans semaine, ou titre
// libre « Coaching 1:1 ») : elle compte comme la n° 1, la suivante est la n° 2. Sans libellé ni
// titre, pas de séance suivante.
export function seanceSuivanteDe(s) {
  if (!s) return null
  const titreBrut = (s.title || '').trim()
  const m = titreBrut.match(TITRE_NUMEROTE)
  const titre = m ? `${m[1]}${parseInt(m[2], 10) + 1}${m[3]}`.trim() : null
  const lettre = (s.seance_lettre || '').trim()
  if (lettre) {
    const numero = (s.seance_numero ?? 1) + 1
    return {
      libelle: codeSeance({ ...s, seance_numero: numero }),
      // Titre libre qui répète le numéro (« P1 Upper S2 ») : suit lui aussi, sinon gardé tel quel.
      champs: { seance_numero: numero, ...(titre ? { title: titre } : {}) },
      filtre: q => memePhase(q.eq('seance_lettre', s.seance_lettre).eq('seance_numero', numero), s.phase_numero ?? null),
    }
  }
  const suivant = titre || (titreBrut ? `${titreBrut} S2` : null)
  if (!suivant) return null
  return { libelle: suivant, champs: { title: suivant }, filtre: q => q.ilike('title', suivant.replace(/[%_\\]/g, '\\$&')) }
}

// Nouvelle prescription d'un exercice d'après ses séries saisies, ou null s'il n'y en a aucune.
// set_index commence à 1 (voir ensureExerciseSets), set_details à 0.
function prescriptionDepuisPerfs(e, series) {
  const remplies = (series || []).filter(serieRemplie)
  if (!remplies.length) return null
  const mesures = mesuresDeLigne(e)
  const nbDetails = Array.isArray(e.set_details) ? e.set_details.length : 0
  const n = Math.max(parseInt(e.sets, 10) || 0, nbDetails, ...remplies.map(s => s.set_index), 1)
  const parIndex = new Map(remplies.map(s => [s.set_index, s]))
  const set_details = Array.from({ length: n }, (_, k) => {
    // Série en plus de la prescription : repart de la dernière série prévue.
    const values = { ...valeursSerie(e, nbDetails ? Math.min(k, nbDetails - 1) : k) }
    const fait = valeursFaites(parIndex.get(k + 1))
    mesures.forEach(c => {
      if (fait[c] == null || fait[c] === '') return
      values[c] = MESURES[c].texte ? String(fait[c]).trim() : nombreOuTexte(fait[c])
    })
    const note = e.set_details?.[k]?.note
    return { values, ...(note ? { note } : {}) }
  })
  return { sets: n, set_details, metrics: mesures }
}

// Renvoie { action: 'creee' | 'maj', libelle, nbReportes, id } ; lève une Error lisible sinon.
export async function reporterSurSeanceSuivante({ sessionId, athleteId }) {
  const { data: src, error: errSrc } = await supabase.from('program_sessions')
    .select('*, program_exercises(*), programs(group_id, athlete_id)').eq('id', sessionId).single()
  if (errSrc || !src) throw new Error('Séance introuvable : ' + (errSrc?.message || ''))
  // Un programme de groupe est partagé : la séance suivante concernerait tout le groupe.
  if (src.programs?.group_id || src.programs?.athlete_id !== athleteId) {
    throw new Error('Séance d\'un programme de groupe : la séance suivante n\'est pas créée automatiquement.')
  }
  const suivante = seanceSuivanteDe(src)
  if (!suivante) throw new Error('Cette séance n\'a ni libellé ni titre : impossible de nommer la suivante.')

  const exos = [...(src.program_exercises || [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
  const ids = exos.map(e => e.id)
  const { data: sets, error: errSets } = ids.length
    ? await supabase.from('program_exercise_sets').select('*').eq('athlete_id', athleteId).in('program_exercise_id', ids)
    : { data: [], error: null }
  if (errSets) throw new Error('Perfs illisibles : ' + errSets.message)
  const seriesDe = {}
  for (const s of sets || []) (seriesDe[s.program_exercise_id] ||= []).push(s)
  const nouvelles = new Map(exos.map(e => [e.id, prescriptionDepuisPerfs(e, seriesDe[e.id])]))

  const { data: existantes, error: errCible } = await suivante.filtre(
    supabase.from('program_sessions').select('id, program_exercises(*)').eq('program_id', src.program_id)
  )
  if (errCible) throw new Error('Recherche de ' + suivante.libelle + ' impossible : ' + errCible.message)

  if (existantes?.length) {
    const cible = existantes[0]
    const { data: faite } = await supabase.from('program_completions').select('skipped')
      .eq('athlete_id', athleteId).eq('program_session_id', cible.id).maybeSingle()
    if (faite && !faite.skipped) throw new Error(`${suivante.libelle} est déjà faite : sa prescription n'est pas modifiée.`)

    // Appariement par nom, dans l'ordre : le 2e « Squat » de la Sem 3 reçoit les perfs du 2e « Squat » de la Sem 2.
    const pris = new Set()
    const majs = []
    for (const t of [...(cible.program_exercises || [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))) {
      const e = exos.find(x => !pris.has(x.id) && memeNom(x.name, t.name))
      if (!e) continue
      pris.add(e.id)
      const p = nouvelles.get(e.id)
      if (p) majs.push(supabase.from('program_exercises').update(p).eq('id', t.id))
    }
    const erreurs = (await Promise.all(majs)).filter(r => r.error)
    if (erreurs.length) throw new Error(`${suivante.libelle} : ${erreurs.length} exercice(s) non mis à jour (${erreurs[0].error.message}).`)
    return { action: 'maj', libelle: suivante.libelle, nbReportes: majs.length, id: cible.id }
  }

  // Création : même copie que duplicateSession (app/programs/[athleteId]/[programId]/page.js),
  // sans la date de la Sem 2 (program_sessions.date prime sur l'ordre côté sportif).
  const {
    id: _id, created_at: _c, updated_at: _u, program_exercises: _e, programs: _p, date: _d,
    source_session_id: _src, needs_sync: _ns, customized_at: _cu, is_coached: _co,
    ...champs
  } = src
  const { data: ordres } = await supabase.from('program_sessions').select('order_index').eq('program_id', src.program_id)
  const { data: creee, error: errCreation } = await supabase.from('program_sessions')
    .insert({ ...champs, ...suivante.champs, order_index: Math.max(-1, ...(ordres || []).map(x => x.order_index ?? 0)) + 1 })
    .select('id').single()
  if (errCreation || !creee) throw new Error(`${suivante.libelle} non créée : ` + (errCreation?.message || ''))
  if (exos.length) {
    const { error: errExos } = await supabase.from('program_exercises').insert(exos.map(e => copieExercice(e, {
      program_session_id: creee.id, ...(nouvelles.get(e.id) || {}),
    })))
    if (errExos) {
      // Pas de séance vide laissée derrière une copie ratée.
      await supabase.from('program_sessions').delete().eq('id', creee.id)
      throw new Error(`${suivante.libelle} non créée (exercices) : ` + errExos.message)
    }
  }
  return { action: 'creee', libelle: suivante.libelle, nbReportes: [...nouvelles.values()].filter(Boolean).length, id: creee.id }
}
