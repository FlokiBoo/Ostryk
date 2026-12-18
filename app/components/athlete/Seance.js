'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { lirePrescription, MESURES, mesuresDeLigne, valeursSerie, valeurFaite, serieRemplie } from '@/lib/mesuresSerie'
import TexteRiche from '@/app/components/TexteRiche'
import { cleExercice } from '@/lib/historiqueExercice'
import Toast from '@/app/components/Toast'
import { parseMusclesFromText, randomCitation, BodySVG } from '@/app/components/CelebrationModal'
import { COLOR_BY_GROUP } from '@/app/components/MuscleAnatomyDiagram'
import { shareCardImage } from '@/lib/shareCard'
import { programmerFinRepos, annulerFinRepos } from '@/lib/reposNotification'
import { MinuteurProvider, useMinuteur } from './MinuteurSeance'
import SectionTexteVideo, { FenetreVideo } from '@/app/components/SectionTexteVideo'
import { sectionDeSeance } from '@/lib/sectionsTexte'
import { ATTRIBUTION_ANIMATIONS } from '@/lib/animationsMouvements'

/*
  Écran de séance (maquette Seance.jsx) — étape 1 : mode client, blocs uniquement (échauffement,
  retour au calme et mode coach viendront dans les étapes suivantes, voir les consignes
  d'intégration). Remplace l'ancien SessionPlayer exercice-par-exercice.

  Un bloc = un exercice seul (séries classiques) ou une super série (exercices enchaînés, même
  superset_group). Tour N = série N (set_index) de chaque exercice du bloc. Toutes les écritures
  passent par les fonctions de la page (onEnsureExerciseSets / onSaveExerciseSet), donc par la file
  hors ligne existante : aucune nouvelle logique de sauvegarde ici.

  Une série est "faite" dès qu'elle porte une valeur saisie OU une prescription figée
  (reps_prescribed / kg_prescribed, écrites à la validation du tour — lot A8). C'est ce qui permet
  d'enregistrer un champ vidé comme absent (null) sans que la série redevienne "à faire" au
  rechargement, ni que la prescription revienne à sa place.
*/

const T = {
  beige: '#E8E0D5',
  blanc: '#FFFFFF',
  fond: '#F7F3EC',
  bordeaux: '#6D1A22',
  vert: '#2D3A30',
  ocre: '#A07A3F',
  texte: '#2D2620',
  texteSec: '#625B50', // ≥ 4.5:1 sur beige et blanc (le #8a8378 de la maquette n'y est pas)
  texteCorps: '#5A5348',
  muted: '#B0A796',
  bordure: '#D9CFC1',
  clair: '#F5EFE6',
  sable: '#F3ECE2',
  sableClair: '#FBF3E7',
  vertClair: '#E6EAE5',
  videFond: '#FFF8F0',
}
const TITRE = 'var(--font-title)'
// Chiffres (tempo, charges, chrono…) : en Cinzel le 1 se lit comme un I.
const CHIFFRES = 'var(--font-ui)'

/* ------------------------------------------------------------------ */
/* Lecture des données de la séance                                     */
/* ------------------------------------------------------------------ */

// Repris de l'ancien SessionPlayer (même champ `rest`, texte libre saisi par le coach).
export function parseRestSeconds(raw) {
  if (!raw) return null
  const s = raw.toString().trim().toLowerCase().replace(/\s+/g, '').replace(',', '.')
  const range = s.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)(min|m|sec|s)?$/)
  if (range) {
    const avg = (parseFloat(range[1]) + parseFloat(range[2])) / 2
    const unit = range[3]
    return Math.round(unit === 'sec' || unit === 's' ? avg : avg * 60)
  }
  const minSec = s.match(/^(\d+(?:\.\d+)?)(?:min|m)(\d+)?$/)
  if (minSec) return Math.round(parseFloat(minSec[1]) * 60 + (minSec[2] ? parseInt(minSec[2]) : 0))
  const sec = s.match(/^(\d+(?:\.\d+)?)(?:sec|s)$/)
  if (sec) return Math.round(parseFloat(sec[1]))
  const colon = s.match(/^(\d+):(\d{1,2})$/)
  if (colon) return parseInt(colon[1]) * 60 + parseInt(colon[2])
  const bare = s.match(/^(\d+(?:\.\d+)?)$/)
  if (bare) return Math.round(parseFloat(bare[1]))
  return null
}

function extractYouTubeId(url) {
  if (!url) return null
  const patterns = [
    /youtu\.be\/([a-zA-Z0-9_-]{6,})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{6,})/,
    /youtube\.com\/watch\?v=([a-zA-Z0-9_-]{6,})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{6,})/,
  ]
  for (const p of patterns) {
    const m = url.match(p)
    if (m) return m[1]
  }
  return null
}

// "8-10" → 8, "30s" → 30, "12" → 12 : la prescription reste un texte libre côté coach ; le champ
// part de sa première valeur chiffrée.
function premierNombre(v) {
  if (v === null || v === undefined || v === '') return null
  const m = String(v).replace(',', '.').match(/\d+(?:\.\d+)?/)
  return m ? parseFloat(m[0]) : null
}

function uniteReps(v) {
  const s = String(v ?? '').toLowerCase()
  if (/\d\s*(s|sec|secondes?|")\b/.test(s) || /\d\s*"$/.test(s)) return 'secondes'
  if (/\d\s*min/.test(s)) return 'minutes'
  if (/\d\s*cal/.test(s)) return 'cal'
  if (/\d\s*m\b/.test(s)) return 'mètres'
  return 'reps'
}

// Exercices à plat → blocs (exercice seul, ou super série entière).
function grouperEnBlocs(exos) {
  const groupes = []
  let i = 0
  while (i < exos.length) {
    const g = exos[i].superset_group
    if (!g) { groupes.push([exos[i]]); i++; continue }
    let j = i
    while (j < exos.length && exos[j].superset_group === g) j++
    groupes.push(exos.slice(i, j))
    i = j
  }
  return groupes
}

function construireBlocs(session) {
  // Les exercices d'un ancien bloc échauffement / retour au calme vivent dans leur section.
  const exos = (session.exercises || []).filter(e => e.name && !['warmup', 'cooldown'].includes(e.block_type))
  return grouperEnBlocs(exos).map((groupe, gi) => {
    // L'id reste une lettre (clé de l'état mémorisé sur le téléphone) mais n'est jamais affiché :
    // le sportif voit des numéros et les noms d'exercices, pas de codes A / B1.
    const lettre = String.fromCharCode(65 + gi)
    return {
      id: lettre,
      numero: gi + 1,
      tours: Math.max(1, ...groupe.map(e => parseInt(e.sets, 10) || 1)),
      repos_sec: Math.max(0, ...groupe.map(e => parseRestSeconds(e.rest) || 0)),
      enchaine: groupe.length > 1,
      exercices: groupe.map((e, i) => {
        const details = Array.isArray(e.set_details) ? e.set_details : []
        const nbSeries = Math.max(1, parseInt(e.sets, 10) || 1)
        // Colonnes prescrites par le coach (program_exercises.metrics), dans son ordre. Le sportif
        // remplit celles-là, il n'en ajoute pas.
        const mesures = mesuresDeLigne(e)
        const repsRef = details.map((_, k) => valeursSerie(e, k).reps).find(Boolean) ?? e.reps
        const unite_reps = uniteReps(repsRef)
        // Prescription par série (set_details[k].values), ou, pour la première, les reps/kg de
        // l'exercice. null quand le coach n'a rien écrit pour cette série : le tour reprend alors les
        // valeurs du tour précédent (voir valeursTour).
        const prescriptions = Array.from({ length: nbSeries }, (_, k) => {
          let v = valeursSerie(e, k)
          if (k === 0 && !Object.keys(v).length) v = { reps: e.reps || undefined, kg: e.kg !== undefined && e.kg !== '' && e.kg !== null ? e.kg : undefined }
          const out = {}
          mesures.forEach(c => {
            if (v[c] == null || v[c] === '') return
            const { nombre, texte } = lirePrescription(v[c])
            out[c] = nombre
            if (texte) out.textes = { ...out.textes, [c]: texte }
            if (c === 'reps') out.repsTexte = String(v.reps)
          })
          return Object.keys(out).length ? out : null
        })
        return {
          id: e.id,
          // Position dans l'enchaînement (1, 2…), seulement pour une super série.
          code: groupe.length > 1 ? String(i + 1) : null,
          nom: e.name,
          mesures,
          unite_reps,
          pas_reps: unite_reps === 'secondes' ? 5 : 1,
          tempo: e.tempo || null,
          instruction: e.instruction || null,
          // Note du coach sur une série précise : affichée sur ce tour seulement.
          notesSeries: Array.from({ length: nbSeries }, (_, k) => details[k]?.note || null),
          // Coach uniquement (lot A9) : l'API sportif ne l'envoie jamais.
          note_privee: e.private_coach_note || '',
          video_url: e.video_url || null,
          animation_url: e.animation_url || null,
          prescriptions,
        }
      }),
    }
  })
}

function musclesDeLaSeance(session) {
  const exos = (session.exercises || []).filter(e => e.name)
  const principaux = [...new Set(exos.flatMap(e => [
    ...(e.movement_focus_groups ? e.movement_focus_groups.split(',') : []),
    ...(e.focus_muscles ? e.focus_muscles.split(',') : []),
  ]).map(m => m.trim()).filter(Boolean))]
  const deduits = parseMusclesFromText(exos.map(e => e.movement_muscles || '').join(', '))
  if (principaux.length === 0) return { principaux: deduits, secondaires: [] }
  return { principaux, secondaires: deduits.filter(m => !principaux.includes(m)) }
}

const libelleMuscle = (m) => (m.charAt(0).toUpperCase() + m.slice(1)).replace(/-/g, ' ')

/* ------------------------------------------------------------------ */
/* Séries en base ↔ tours                                               */
/* ------------------------------------------------------------------ */

const rempli = (v) => v !== null && v !== undefined && v !== ''
// Série validée : une valeur réalisée (lue par serieRemplie, lib/mesuresSerie.js) ou une prescription figée.
const serieFaite = (s) => !!s && (serieRemplie(s) || [s.reps_prescribed, s.kg_prescribed, s.sec_prescribed].some(rempli)
  || Object.values(s.values_prescribed || {}).some(rempli))

// Tours déjà validés d'un bloc : séries faites en tête de liste, pour TOUS les exercices du bloc.
function toursValides(bloc, exerciseSets) {
  return Math.min(...bloc.exercices.map(e => {
    const sets = exerciseSets[e.id] || []
    let n = 0
    while (n < sets.length && serieFaite(sets[n])) n++
    return n
  }))
}

// Prescription qui s'applique au tour `index` : la sienne, sinon la dernière écrite avant lui (le
// coach ne répète pas une série identique). Sert de référence (première flèche sur une case vide)
// et de prescription figée à la validation.
function prescriptionEffective(e, index) {
  for (let k = Math.min(index, e.prescriptions.length - 1); k >= 0; k--) if (e.prescriptions[k]) return e.prescriptions[k]
  return {}
}

// Valeurs proposées pour le tour `index` : sa prescription si elle existe, sinon celles du tour précédent.
function valeursTour(bloc, index, precedent) {
  const out = {}
  bloc.exercices.forEach(e => {
    const p = e.prescriptions[index]
    // Mesure par mesure : la prescription du coach si elle existe, sinon la valeur du tour
    // précédent. Avant, une prescription de reps seule (« 8-12 ») vidait la charge : le tour 3
    // repartait sans kg alors que le sportif en avait mis aux tours 1 et 2 (test personas).
    out[e.id] = Object.fromEntries(e.mesures.map(c => [c, p?.[c] ?? precedent?.[e.id]?.[c] ?? null]))
  })
  return out
}

// État initial d'un bloc à partir des séries en base : tours validés relus tels quels (un champ
// vide reste vide), puis le tour suivant pré-rempli — ou, bloc déjà fini, retour sur son dernier tour.
function etatInitialBloc(bloc, exerciseSets) {
  const faits = toursValides(bloc, exerciseSets)
  const liste = []
  for (let i = 0; i < faits; i++) {
    const t = {}
    bloc.exercices.forEach(e => {
      const s = (exerciseSets[e.id] || [])[i]
      t[e.id] = Object.fromEntries(e.mesures.map(c => {
        const brut = valeurFaite(s, c)
        return [c, c === 'reps' ? premierNombre(brut) : rempli(brut) ? parseFloat(brut) : null]
      }))
    })
    liste.push(t)
  }
  if (faits === 0) return { liste: [valeursTour(bloc, 0, null)], courant: 0 }
  if (faits < bloc.tours) return { liste: [...liste, valeursTour(bloc, faits, liste[faits - 1])], courant: faits }
  return { liste, courant: faits - 1 }
}

/* ------------------------------------------------------------------ */
/* Utilitaires d'affichage et hooks                                     */
/* ------------------------------------------------------------------ */

const fmt = (v) => (v === null || v === undefined ? '' : (Math.round(v * 10) / 10).toString().replace('.', ','))
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// Nom d'exercice dans une phrase : « tes séries de pompes », pas « de Pompes ». Seulement quand
// la seule majuscule est la première : sur un nom en Title Case (« Goblet Squat »), ça donnait
// « goblet Squat » — on le laisse alors tel quel.
const dansPhrase = (nom) => (/^[A-ZÀ-Ý][^A-ZÀ-Ý]*$/.test(nom) ? nom.charAt(0).toLowerCase() + nom.slice(1) : nom)

// Mot pour un passage : une « série » pour un exercice seul, un « tour » pour une super série.
const motTour = (bloc) => (bloc.enchaine ? 'tour' : 'série')

function consigneBloc(bloc) {
  const noms = bloc.exercices.map(e => dansPhrase(e.nom))
  if (bloc.enchaine) {
    // Un seul tour : rien à recommencer (test personas : « puis recommence » sur un bloc d'un tour).
    const repos = bloc.repos_sec && bloc.tours > 1 ? ` Repose-toi ${bloc.repos_sec} secondes, puis recommence.` : ''
    const liste = `${noms.slice(0, -1).join(', puis ')}, puis ${noms[noms.length - 1]}`
    return `Enchaîne ${liste} sans pause : ça fait un tour. ${bloc.tours} tour${bloc.tours > 1 ? 's' : ''} au total.${repos}`
  }
  // Séries classiques : dans les données actuelles, un bloc non enchaîné n'a qu'un exercice.
  const repos = bloc.repos_sec && bloc.tours > 1 ? ` Repos ${bloc.repos_sec} secondes entre les séries.` : ''
  if (noms.length === 1) return `Fais tes ${bloc.tours} série${bloc.tours > 1 ? 's' : ''} de ${noms[0]}.${repos}`
  return `Fais tes ${bloc.tours} séries de ${noms[0]} avant de passer à ${noms[1]}.${repos}`
}

// Empêche l'écran de s'éteindre pendant la séance ; se ré-acquiert au retour au premier plan.
function useKeepAwake() {
  useEffect(() => {
    let lock = null
    let annule = false
    const prendre = async () => {
      try {
        if ('wakeLock' in navigator) lock = await navigator.wakeLock.request('screen')
      } catch { /* non supporté */ }
    }
    prendre()
    const surVisibilite = () => { if (document.visibilityState === 'visible' && !annule) prendre() }
    document.addEventListener('visibilitychange', surVisibilite)
    return () => {
      annule = true
      document.removeEventListener('visibilitychange', surVisibilite)
      if (lock) lock.release().catch(() => {})
    }
  }, [])
}

// Chrono basé sur un horodatage de fin : juste même après un passage en arrière-plan (le JS d'une
// WebView est suspendu écran verrouillé), recalculé au retour au premier plan. Doublé d'une
// notification locale programmée à la même heure (lib/reposNotification.js), la seule chose qui
// puisse prévenir le sportif téléphone en poche ; reprogrammée au +15 s, annulée si on passe.
// `initial` : repos en cours relu après un rechargement (ignoré s'il est déjà fini).
function useChrono(initial = null) {
  const [etat, setEtat] = useState(() => (initial && initial.fin > Date.now() ? initial : null)) // { fin: timestamp, duree: secondes }
  const [restant, setRestant] = useState(0)
  const timer = useRef(null)

  useEffect(() => {
    if (!etat) return undefined
    const tick = () => {
      const r = Math.max(0, Math.ceil((etat.fin - Date.now()) / 1000))
      setRestant(r)
      if (r <= 0) {
        clearInterval(timer.current)
        setEtat(null)
        try { navigator.vibrate?.([140, 70, 140]) } catch { /* vibration indisponible */ }
      }
    }
    tick()
    timer.current = setInterval(tick, 500)
    const surVisibilite = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', surVisibilite)
    return () => {
      clearInterval(timer.current)
      document.removeEventListener('visibilitychange', surVisibilite)
    }
  }, [etat])

  return {
    etat,
    actif: Boolean(etat),
    restant,
    duree: etat?.duree ?? 0,
    lancer: (secondes) => {
      const fin = Date.now() + secondes * 1000
      setEtat({ fin, duree: secondes })
      programmerFinRepos(fin)
    },
    ajouter: (secondes) => {
      if (!etat) return
      const fin = etat.fin + secondes * 1000
      setEtat({ fin, duree: etat.duree + secondes })
      programmerFinRepos(fin)
    },
    arreter: () => {
      if (!etat) return
      setEtat(null)
      annulerFinRepos()
    },
  }
}

/* ------------------------------------------------------------------ */
/* Briques d'interface                                                  */
/* ------------------------------------------------------------------ */

function FeuilleModale({ children, onFermer }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 900, display: 'flex', alignItems: 'flex-end' }}>
      <div onClick={onFermer} aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'rgba(45,38,32,0.5)' }} />
      <div role="dialog" aria-modal="true" style={{
        position: 'relative', width: '100%', maxWidth: 480, margin: '0 auto', background: T.fond,
        borderRadius: '22px 22px 0 0', padding: '10px 16px calc(18px + env(safe-area-inset-bottom, 0px))',
        maxHeight: '90vh', overflowY: 'auto',
      }}>
        <div style={{ width: 36, height: 4, borderRadius: 100, background: T.bordure, margin: '0 auto 14px' }} />
        {children}
      </div>
    </div>
  )
}

function ExplicationTempo({ tempo, onFermer }) {
  const phases = [
    ['Descente', 'phase où tu résistes au mouvement'],
    ['Pause basse', 'en position basse, sous tension'],
    ['Montée', 'phase où tu produis la force'],
    ['Pause haute', 'avant de repartir'],
  ]
  const lire = (c) => (c.toUpperCase() === 'X' ? 'le plus vite possible' : c === '0' ? "sans temps d'arrêt" : `${c} seconde${+c > 1 ? 's' : ''}`)
  return (
    <FeuilleModale onFermer={onFermer}>
      <p style={{ fontFamily: TITRE, fontSize: 17, margin: '0 0 4px' }}>
        Le tempo <span style={{ color: T.ocre, fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{tempo}</span>
      </p>
      <p style={{ fontSize: 12, color: T.texteSec, margin: '0 0 14px' }}>Quatre chiffres, quatre phases du mouvement, en secondes.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {tempo.split('').slice(0, 4).map((c, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, background: T.blanc, borderRadius: 10, padding: '9px 12px' }}>
            <span style={{
              width: 26, height: 26, borderRadius: 8, background: T.ocre, color: T.blanc, fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 14,
              display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
            }}>{c}</span>
            <div>
              <p style={{ fontSize: 13, margin: 0 }}>{phases[i]?.[0]} · <span style={{ color: T.ocre }}>{lire(c)}</span></p>
              <p style={{ fontSize: 11, color: T.texteSec, margin: '1px 0 0' }}>{phases[i]?.[1]}</p>
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={onFermer} style={{ width: '100%', marginTop: 14, background: T.bordeaux, color: T.clair, border: 'none', borderRadius: 12, height: 46, fontSize: 14, fontFamily: 'inherit', cursor: 'pointer' }}>
        J&apos;ai compris
      </button>
    </FeuilleModale>
  )
}

function Champ({ exercice, champ, valeur, prevu = null, suffixe, onPas, onSaisie }) {
  const vide = valeur === null
  // Texte en cours de frappe ("67," avant la décimale) gardé localement ; la valeur numérique ne
  // remonte qu'une fois lisible, et une frappe vide remonte null (valeur absente).
  const [brouillon, setBrouillon] = useState(null)
  const bouton = {
    width: 30, height: 30, flex: 'none', border: 'none', borderRadius: '50%', background: T.blanc,
    color: T.vert, fontSize: 16, padding: 0, cursor: 'pointer', fontFamily: 'inherit',
  }
  return (
    <>
    <div style={{
      display: 'flex', alignItems: 'center', background: vide ? T.videFond : T.fond,
      border: `1px solid ${vide ? `${T.ocre}55` : 'transparent'}`, borderRadius: 100, padding: 3, marginTop: 6,
    }}>
      <button type="button" aria-label={`Diminuer ${MESURES[champ]?.nom || 'la valeur'} sur ${exercice.nom}`} onClick={() => { setBrouillon(null); onPas(-1) }} style={bouton}>−</button>
      <input
        value={brouillon ?? fmt(valeur)}
        placeholder="—"
        inputMode="decimal"
        aria-label={`${MESURES[champ]?.nom || 'Valeur'} sur ${exercice.nom}`}
        onFocus={e => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' })}
        onChange={e => {
          const propre = e.target.value.replace(/[^0-9,.]/g, '').replace('.', ',')
          setBrouillon(propre)
          onSaisie(propre)
        }}
        onBlur={() => setBrouillon(null)}
        onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }}
        style={{
          flex: 1, minWidth: 0, width: '100%', border: 'none', background: 'none', fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 18,
          textAlign: 'center', color: T.texte, outline: 'none', padding: 0,
        }}
      />
      <button type="button" aria-label={`Augmenter ${MESURES[champ]?.nom || 'la valeur'} sur ${exercice.nom}`} onClick={() => { setBrouillon(null); onPas(1) }} style={bouton}>+</button>
      <span style={{ fontSize: 11, color: T.texteSec, padding: '0 7px 0 3px', whiteSpace: 'nowrap' }}>{suffixe}</span>
    </div>
    {prevu ? (
      <div style={{ fontSize: 11, lineHeight: 1.3, color: T.texteSec, textAlign: 'center', marginTop: 3, overflowWrap: 'anywhere' }}>
        Prévu : {prevu}
      </div>
    ) : null}
    </>
  )
}

// Un exercice = une ligne pleine largeur : nom et icônes, consigne, note de la série en cours, puis
// une case par mesure prescrite. Le remplacement (coach) est replié derrière « ⋯ » : c'est ce qui
// permet à un biset ou un triset de tenir sur l'écran sans défiler. La note du sportif est une par
// exercice, pas par tour : la même s'affiche à chaque tour.
// Vignette animée (muscles sollicités en rouge) : elle aide à reconnaître le mouvement d'un coup
// d'œil. Le clic mène à la vidéo YouTube du coach, pas à l'animation en grand.
function MiniatureAnimee({ exercice, onVideo }) {
  const image = (
    // eslint-disable-next-line @next/next/no-img-element -- GIF animé servi par un CDN externe, next/image le figerait
    <img src={exercice.animation_url} alt="" loading="lazy" width={48} height={48}
      style={{ display: 'block', width: 48, height: 48, objectFit: 'cover', borderRadius: 8, background: '#fff' }} />
  )
  const cadre = { flex: 'none', marginRight: 4, padding: 0, border: `1px solid ${T.bordure}`, borderRadius: 9, background: '#fff', overflow: 'hidden' }
  if (!exercice.video_url) return <span style={cadre}>{image}</span>
  return (
    <button type="button" aria-label={`Vidéo de ${exercice.nom}`} onClick={() => onVideo(exercice)} style={{ ...cadre, cursor: 'pointer' }}>
      {image}
    </button>
  )
}

function CarteExercice({ exercice, valeur, prevus = {}, noteSerie = null, onPas, onSaisie, onTempo, onVideo, notePrivee = null, onNotePrivee = null, maNote = '', onMaNote = null, onHistorique = null, onRemplacer = null }) {
  const [noteOuverte, setNoteOuverte] = useState(false)
  const [saisieNote, setSaisieNote] = useState(false)
  const [optionsOuvertes, setOptionsOuvertes] = useState(false)
  const pastille = {
    border: `1px solid ${T.bordure}`, background: 'none', color: T.texteSec, borderRadius: 100, fontSize: 11,
    padding: '0 10px', height: 30, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
  }
  const icone = {
    border: 'none', background: 'none', color: T.texteSec, borderRadius: 6, width: 30, height: 30,
    fontSize: 13, padding: 0, cursor: 'pointer', flex: 'none', fontFamily: 'inherit',
  }
  const options = !!onRemplacer
  // Plus gros que les autres icônes : ce sont les deux gestes qu'on fait en pleine série.
  const iconeForte = { ...icone, width: 38, height: 38, fontSize: 18, borderRadius: 10, background: T.sable, color: T.vert }
  return (
    <div style={{ background: T.blanc, borderRadius: 12, padding: '6px 8px 8px 10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        {exercice.animation_url ? <MiniatureAnimee exercice={exercice} onVideo={onVideo} /> : null}
        {exercice.code ? <span style={{ background: T.texteSec, color: T.blanc, borderRadius: 100, fontSize: 11, padding: '2px 7px', flex: 'none', marginRight: 2 }}>{exercice.code}</span> : null}
        <span title={exercice.nom} style={{ fontSize: 13, lineHeight: 1.3, flex: 1, minWidth: 0, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{exercice.nom}</span>
        {exercice.tempo ? (
          <button type="button" aria-label={`Tempo ${exercice.tempo}, explication`} onClick={() => onTempo(exercice.tempo)} style={{
            background: T.sableClair, border: `1px solid ${T.ocre}33`, borderRadius: 6, height: 26, padding: '0 6px', flex: 'none',
            fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 12, color: T.ocre, cursor: 'pointer',
          }}>
            {exercice.tempo}
          </button>
        ) : null}
        {onNotePrivee ? (
          <button type="button" aria-label={`Note privée sur ${exercice.nom}${notePrivee ? ' (renseignée)' : ''}`} onClick={() => onNotePrivee(exercice)} style={{
            ...icone, background: notePrivee ? T.vert : 'none', color: notePrivee ? T.beige : T.texteSec,
          }}>
            ✎
          </button>
        ) : null}
        {onHistorique ? (
          <button type="button" aria-label={`Historique de ${exercice.nom}`} onClick={() => onHistorique(exercice)} style={icone}>↺</button>
        ) : null}
        {onMaNote ? (
          <button type="button" aria-label={`Ta note sur ${exercice.nom}${maNote ? ' (renseignée)' : ''}`} aria-expanded={saisieNote || !!maNote}
            onClick={() => { if (!maNote) setSaisieNote(o => !o) }} style={{
              ...iconeForte, ...(saisieNote || maNote ? { background: T.vert, color: T.beige } : {}),
            }}>
            ✎
          </button>
        ) : null}
        {exercice.video_url ? (
          <button type="button" aria-label={`Vidéo de ${exercice.nom}`} onClick={() => onVideo(exercice)} style={iconeForte}>▶</button>
        ) : null}
        {options ? (
          <button type="button" aria-label={`Plus d'options sur ${exercice.nom}`} aria-expanded={optionsOuvertes} onClick={() => setOptionsOuvertes(o => !o)} style={{
            ...icone, background: optionsOuvertes ? T.sable : 'none', fontSize: 15,
          }}>
            ⋯
          </button>
        ) : null}
      </div>

      {exercice.instruction ? (
        <div style={{ marginTop: 2, borderLeft: `2px solid ${T.bordeaux}`, padding: '1px 0 1px 7px', fontSize: 12, lineHeight: 1.45, color: T.texte, whiteSpace: 'pre-wrap' }}>
          <TexteRiche texte={exercice.instruction} couleurLien={T.bordeaux} />
        </div>
      ) : null}

      {noteSerie ? (
        <button type="button" onClick={() => setNoteOuverte(o => !o)} aria-expanded={noteOuverte} style={{
          display: 'block', width: '100%', textAlign: 'left', marginTop: 2, background: 'none', border: 'none',
          borderLeft: `2px solid ${T.bordeaux}`, padding: '1px 0 1px 7px', cursor: 'pointer', fontFamily: 'inherit',
          fontSize: 11, lineHeight: 1.4, color: T.texteCorps, whiteSpace: noteOuverte ? 'pre-wrap' : 'nowrap',
          ...(noteOuverte ? {} : { overflow: 'hidden', textOverflow: 'ellipsis' }),
        }}>
          {noteSerie}
        </button>
      ) : null}

      <div style={{ display: 'flex', gap: 6 }}>
        {exercice.mesures.map(c => (
          <div key={c} style={{ flex: 1, minWidth: 0 }}>
            <Champ exercice={exercice} champ={c} valeur={valeur[c] ?? null} prevu={prevus[c] || null} suffixe={c === 'reps' ? exercice.unite_reps : MESURES[c].court}
              onPas={d => onPas(c, d)} onSaisie={v => onSaisie(c, v)} />
          </div>
        ))}
      </div>

      {onMaNote && (saisieNote || maNote) ? (
        <textarea
          rows={2}
          autoFocus={saisieNote && !maNote}
          defaultValue={maNote}
          placeholder="Ta note sur cet exercice…"
          aria-label={`Ta note sur ${exercice.nom}`}
          onBlur={e => {
            const texte = e.target.value.trim()
            if (texte !== (maNote || '')) onMaNote(exercice, texte)
            if (!texte) setSaisieNote(false)
          }}
          style={{
            width: '100%', boxSizing: 'border-box', marginTop: 6, border: `1px solid ${T.bordure}`, borderRadius: 8, background: T.fond,
            padding: '7px 9px', fontSize: 16, lineHeight: 1.4, color: T.texte, fontFamily: 'inherit', resize: 'none', outline: 'none',
          }}
        />
      ) : null}

      {options && optionsOuvertes ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {onRemplacer ? (
            <button type="button" onClick={() => onRemplacer(exercice)} style={pastille}>⇄ Remplacer</button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function Repos({ secondes, chrono }) {
  if (!secondes) return null
  if (!chrono.actif) {
    return (
      <button type="button" onClick={() => chrono.lancer(secondes)} style={{
        width: '100%', marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: T.blanc,
        color: T.vert, border: `1px solid ${T.bordure}`, borderRadius: 12, height: 46, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
      }}>
        ◷ Lancer le repos · {mmss(secondes)}
      </button>
    )
  }
  const pct = Math.round(((chrono.duree - chrono.restant) / chrono.duree) * 100)
  const petit = { borderRadius: 100, fontSize: 13, height: 44, padding: '0 14px', cursor: 'pointer', fontFamily: 'inherit' }
  return (
    <div style={{ marginTop: 12, background: T.vert, borderRadius: 12, padding: '10px 12px', color: T.beige }} role="status" aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 32, minWidth: 80 }}>{mmss(chrono.restant)}</span>
        <span style={{ fontSize: 12, color: T.muted, flex: 1 }}>repos</span>
        <button type="button" onClick={() => chrono.ajouter(15)} style={{ ...petit, background: 'none', border: `1px solid ${T.muted}`, color: T.beige }}>+15 s</button>
        <button type="button" onClick={chrono.arreter} style={{ ...petit, background: T.beige, border: 'none', color: T.vert }}>Passer</button>
      </div>
      <div style={{ height: 4, borderRadius: 100, background: '#4A5A50', marginTop: 9 }}>
        <div style={{ width: `${pct}%`, height: 4, borderRadius: 100, background: T.beige }} />
      </div>
    </div>
  )
}

// Silhouette avant / arrière colorée groupe par groupe (même code couleur que l'écran « Bravo ! »
// du sportif), les secondaires en teinte atténuée, puis la légende.
function Muscles({ muscles, largeur = 120, fond = T.blanc }) {
  if (!muscles.principaux.length) return null
  const pastille = (m, principal) => (
    <span key={m} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: principal ? T.sable : 'transparent', border: `1px solid ${T.bordure}`, borderRadius: 100, fontSize: 11, padding: '2px 9px 2px 4px', color: T.texte }}>
      <span style={{ width: 11, height: 11, borderRadius: '50%', background: COLOR_BY_GROUP[m] || T.muted, opacity: principal ? 1 : 0.45, flex: 'none' }} />
      {libelleMuscle(m)}
    </span>
  )
  return (
    <div style={{ background: fond, borderRadius: 12, padding: 12 }}>
      <p style={{ fontFamily: TITRE, fontSize: 12, color: T.bordeaux, margin: '0 0 8px' }}>Muscles travaillés</p>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 10 }}>
        <BodySVG active={muscles.principaux} secondary={muscles.secondaires} view="front" width={largeur} />
        <BodySVG active={muscles.principaux} secondary={muscles.secondaires} view="back" width={largeur} />
      </div>
      <p style={{ fontSize: 11, color: T.texteSec, margin: '0 0 5px' }}>Principaux</p>
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: muscles.secondaires.length ? 9 : 0 }}>
        {muscles.principaux.map(m => pastille(m, true))}
      </div>
      {muscles.secondaires.length ? (
        <>
          <p style={{ fontSize: 11, color: T.texteSec, margin: '0 0 5px' }}>Secondaires</p>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {muscles.secondaires.map(m => pastille(m, false))}
          </div>
        </>
      ) : null}
    </div>
  )
}

// Visuel au format story (9:16) partagé sur Instagram, WhatsApp… via la feuille de partage native.
// Rendu hors écran puis capturé en image (1080 × 1920). Sans les notes plaisir / difficulté, qui
// restent privées au coach.
function CarteStory({ refCarte, session, prenom, nbExercices, volume, citation, muscles }) {
  return (
    <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0, pointerEvents: 'none' }}>
      <div ref={refCarte} data-scale="3" style={{
        width: 360, height: 640, boxSizing: 'border-box', background: T.beige, color: T.texte, padding: '28px 22px 20px',
        display: 'flex', flexDirection: 'column', fontFamily: 'inherit',
      }}>
        <p style={{ fontSize: 11, letterSpacing: 2, color: T.texteSec, margin: 0, textTransform: 'uppercase' }}>Séance terminée{prenom ? ` · ${prenom}` : ''}</p>
        <p style={{ fontFamily: TITRE, fontSize: 24, lineHeight: 1.15, color: T.bordeaux, margin: '6px 0 2px' }}>{session.title || 'Séance'}</p>
        <p style={{ fontSize: 11, color: T.texteSec, margin: '0 0 14px' }}>{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
          {[[volume, 'séries'], [nbExercices, `exercice${nbExercices > 1 ? 's' : ''}`]].map(([v, l]) => (
            <div key={l} style={{ flex: 1, background: T.blanc, borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
              <p style={{ fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 20, margin: 0 }}>{v}</p>
              <p style={{ fontSize: 11, color: T.texteSec, margin: 0 }}>{l}</p>
            </div>
          ))}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><Muscles muscles={muscles} largeur={128} /></div>
        <div style={{ background: T.vert, borderRadius: 12, padding: '12px 14px', margin: '12px 0 10px' }}>
          <p style={{ fontFamily: TITRE, fontSize: 13, lineHeight: 1.45, color: T.clair, margin: 0, textAlign: 'center' }}>«&nbsp;{citation.texte}&nbsp;»</p>
          {citation.auteur ? <p style={{ fontSize: 11, color: T.muted, margin: '4px 0 0', textAlign: 'center' }}>{citation.auteur}</p> : null}
        </div>
        <p style={{ fontFamily: TITRE, fontSize: 13, letterSpacing: 3, color: T.bordeaux, margin: 0, textAlign: 'center' }}>OSTRYK</p>
      </div>
    </div>
  )
}

function Echelle({ titre, valeur, couleur, libelles, onChoisir }) {
  return (
    <div style={{ background: T.blanc, borderRadius: 14, padding: 12, marginBottom: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 9 }}>
        <span style={{ fontSize: 13 }}>{titre}</span>
        <span style={{ fontSize: 11, color: valeur ? couleur : T.texteSec }}>
          {valeur ? `${valeur}/10${libelles[valeur] ? ` · ${libelles[valeur]}` : ''}` : 'à noter'}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 3 }}>
        {Array.from({ length: 10 }, (_, k) => k + 1).map(i => {
          const on = valeur >= i
          return (
            <button key={i} type="button" aria-label={`${titre} ${i} sur 10`} aria-pressed={valeur === i} onClick={() => onChoisir(valeur === i ? 0 : i)} style={{
              flex: 1, minWidth: 0, height: 44, borderRadius: 9, border: `1px solid ${on ? couleur : '#E3DACB'}`, background: on ? couleur : T.blanc,
              color: on ? T.clair : T.texteSec, fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 14, padding: 0, cursor: 'pointer',
            }}>
              {i}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// « Préparer Upper Sem 3 avec ces perfs » : la séance suivante reprend en prescription les perfs
// saisies ici (lib/seanceSuivante.js). Créée si elle n'existe pas, mise à jour sinon.
function BoutonSeanceSuivante({ libelle, onCreer }) {
  const [etat, setEtat] = useState(null)
  const lancer = async () => {
    setEtat({ envoi: true })
    try {
      const r = await onCreer()
      const exos = `${r.nbReportes} exercice${r.nbReportes > 1 ? 's' : ''} avec les perfs du jour`
      setEtat({ ok: `${r.libelle} ${r.action === 'creee' ? 'créée' : 'mise à jour'} · ${exos}` })
    } catch (err) {
      setEtat({ erreur: err.message })
    }
  }
  if (etat?.ok) return <p style={{ fontSize: 13, color: T.vert, textAlign: 'center', margin: '10px 0 0' }}>✓ {etat.ok}</p>
  return (
    <>
      <button type="button" disabled={etat?.envoi} onClick={lancer} style={{
        width: '100%', marginTop: 8, background: T.blanc, border: `1px solid ${T.bordure}`, borderRadius: 12, height: 46, fontSize: 14,
        color: T.texte, cursor: 'pointer', fontFamily: 'inherit',
      }}>
        {etat?.envoi ? 'Préparation…' : `Préparer ${libelle} avec ces perfs`}
      </button>
      {etat?.erreur ? <p style={{ fontSize: 12, color: T.bordeaux, textAlign: 'center', margin: '6px 0 0' }}>{etat.erreur}</p> : null}
    </>
  )
}

// Fin de séance en mode coach : notation plaisir / difficulté sur 10 (même échelle que les stats du
// sportif, program_completions.pleasure / difficulty), puis récapitulatif partageable.
function FinCoach({ session, athleteNom, nbExercices, volume, muscles, onTerminer, onPartager, libelleSuivante = null, onCreerSuivante = null }) {
  const [plaisir, setPlaisir] = useState(0)
  const [difficulte, setDifficulte] = useState(0)
  const [recap, setRecap] = useState(false)
  const [citation] = useState(() => randomCitation())
  const [partage, setPartage] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [partageSocial, setPartageSocial] = useState(false)
  const carteRef = useRef(null)
  const prenom = (athleteNom || '').split(' ')[0] || 'ton sportif'
  const partagerStory = async () => {
    setPartageSocial(true)
    try {
      await shareCardImage(carteRef.current, { filename: 'seance.png', title: session.title || 'Séance terminée', backgroundColor: T.beige })
    } finally { setPartageSocial(false) }
  }
  const note = { plaisir: plaisir || null, difficulte: difficulte || null, duree_min: null }
  return (
    <>
      <p style={{ fontFamily: TITRE, fontSize: 18, color: T.bordeaux, margin: '0 0 2px' }}>Séance terminée</p>
      <p style={{ fontSize: 12, color: T.texteSec, margin: '0 0 14px' }}>{session.title || 'Séance'} · {nbExercices} exercice{nbExercices > 1 ? 's' : ''}</p>
      <Echelle titre="Plaisir" valeur={plaisir} couleur={T.bordeaux} libelles={{ 1: 'Pénible', 4: 'Moyen', 7: 'Bon', 10: 'Excellent' }} onChoisir={setPlaisir} />
      <Echelle titre="Difficulté" valeur={difficulte} couleur={T.vert} libelles={{ 1: 'Très facile', 4: 'Modérée', 7: 'Dure', 10: 'Maximale' }} onChoisir={setDifficulte} />
      <button type="button" onClick={() => setRecap(true)} style={{
        width: '100%', marginTop: 6, background: plaisir && difficulte ? T.bordeaux : '#C9BFB0', color: T.clair, border: 'none', borderRadius: 12,
        height: 50, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
      }}>
        Valider la séance
      </button>
      {libelleSuivante && onCreerSuivante ? <BoutonSeanceSuivante libelle={libelleSuivante} onCreer={onCreerSuivante} /> : null}

      {recap ? (
        <FeuilleModale onFermer={() => setRecap(false)}>
          <p style={{ fontFamily: TITRE, fontSize: 18, color: T.bordeaux, margin: '0 0 2px' }}>{session.title || 'Séance'}</p>
          <p style={{ fontSize: 12, color: T.texteSec, margin: '0 0 12px' }}>
            {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <div style={{ background: T.vert, borderRadius: 14, padding: '16px 14px', marginBottom: 12 }}>
            <p style={{ fontFamily: TITRE, fontSize: 16, lineHeight: 1.5, color: T.clair, margin: 0, textAlign: 'center' }}>«&nbsp;{citation.texte}&nbsp;»</p>
            {citation.auteur ? <p style={{ fontSize: 11, color: T.muted, margin: '6px 0 0', textAlign: 'center' }}>{citation.auteur}</p> : null}
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            {[['Plaisir', plaisir || '—', T.bordeaux, true], ['Difficulté', difficulte || '—', T.vert, true], ['Volume', volume, T.texte, false]].map(([l, v, c, surDix]) => (
              <div key={l} style={{ flex: 1, background: T.blanc, borderRadius: 12, padding: 10 }}>
                <p style={{ fontSize: 11, color: T.texteSec, margin: 0 }}>{l}</p>
                <p style={{ fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 20, color: c, margin: '2px 0 0' }}>
                  {v}{surDix ? <span style={{ fontSize: 12, color: T.texteSec }}>/10</span> : null}
                </p>
              </div>
            ))}
          </div>
          <div style={{ marginBottom: 14 }}><Muscles muscles={muscles} /></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={envoi} onClick={async () => { setEnvoi(true); await onTerminer({ ...note, partage }) }} style={{
              flex: 1, background: T.blanc, border: `1px solid ${T.bordure}`, borderRadius: 12, height: 50, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
            }}>
              {envoi ? '…' : 'Quitter'}
            </button>
            <button type="button" disabled={partage || envoi} onClick={async () => {
              setEnvoi(true)
              try { await onPartager({ ...note, citation, muscles: [...muscles.principaux, ...muscles.secondaires], volume }); setPartage(true) } finally { setEnvoi(false) }
            }} style={{
              flex: 2, background: partage ? T.vert : T.bordeaux, color: T.clair, border: 'none', borderRadius: 12, height: 50, fontSize: 14,
              cursor: partage ? 'default' : 'pointer', fontFamily: 'inherit',
            }}>
              {partage ? 'Envoyé ✓' : `Envoyer à ${prenom}`}
            </button>
          </div>
          <button type="button" disabled={partageSocial} onClick={partagerStory} style={{
            width: '100%', marginTop: 8, background: T.blanc, border: `1px solid ${T.bordure}`, borderRadius: 12, height: 46, fontSize: 14,
            color: T.texte, cursor: 'pointer', fontFamily: 'inherit',
          }}>
            {partageSocial ? 'Préparation de l’image…' : '↗ Partager en story, WhatsApp…'}
          </button>
          <CarteStory refCarte={carteRef} session={session} prenom={(athleteNom || '').split(' ')[0]} nbExercices={nbExercices}
            volume={volume} citation={citation} muscles={muscles} />
          <p style={{ fontSize: 11, color: T.texteSec, textAlign: 'center', margin: '8px 0 0' }}>
            {partage ? `Envoyé à ${prenom}` : `Tes notes restent privées · ${prenom} reçoit la citation et les muscles`}
          </p>
        </FeuilleModale>
      ) : null}
    </>
  )
}

// Fin de séance côté sportif. Pas de durée affichée : mesurée entre l'ouverture et la fin du player,
// elle compte les pauses et les reprises le lendemain, donc toujours fausse.
function FinClient({ session, nbExercices, volume, muscles, terminaison, onTerminer }) {
  const [citation] = useState(() => randomCitation())
  const [partageSocial, setPartageSocial] = useState(false)
  const carteRef = useRef(null)
  const partagerStory = async () => {
    setPartageSocial(true)
    try {
      await shareCardImage(carteRef.current, { filename: 'seance.png', title: session.title || 'Séance terminée', backgroundColor: T.beige })
    } finally { setPartageSocial(false) }
  }
  return (
    <>
      <div style={{ background: T.vert, borderRadius: 20, padding: '20px 16px', color: T.clair, textAlign: 'center', marginBottom: 12 }}>
        <p style={{ fontFamily: TITRE, fontSize: 24, margin: '0 0 4px' }}>Séance terminée</p>
        <p style={{ fontSize: 12, color: T.muted, margin: 0 }}>{session.title || 'Séance'}</p>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {[[volume, 'séries'], [nbExercices, `exercice${nbExercices > 1 ? 's' : ''}`]].map(([v, l]) => (
          <div key={l} style={{ flex: 1, background: T.blanc, borderRadius: 12, padding: 12, textAlign: 'center' }}>
            <p style={{ fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 24, margin: 0 }}>{v}</p>
            <p style={{ fontSize: 11, color: T.texteSec, margin: '2px 0 0' }}>{l}</p>
          </div>
        ))}
      </div>
      <div style={{ marginBottom: 14 }}><Muscles muscles={muscles} /></div>
      <button type="button" disabled={partageSocial} onClick={partagerStory} style={{
        width: '100%', marginBottom: 8, background: T.blanc, border: `1px solid ${T.bordure}`, borderRadius: 12, height: 50, fontSize: 15,
        color: T.texte, cursor: 'pointer', fontFamily: 'inherit',
      }}>
        {partageSocial ? 'Préparation de l’image…' : '↗ Partager (story, WhatsApp…)'}
      </button>
      <button type="button" disabled={terminaison} onClick={onTerminer} style={{
        width: '100%', background: T.bordeaux, color: T.clair, border: 'none', borderRadius: 12, height: 52, fontSize: 15,
        fontFamily: 'inherit', cursor: 'pointer', opacity: terminaison ? 0.6 : 1,
      }}>
        {terminaison ? 'Enregistrement…' : "Retour à l'accueil"}
      </button>
      <CarteStory refCarte={carteRef} session={session} nbExercices={nbExercices} volume={volume} citation={citation} muscles={muscles} />
    </>
  )
}

// Toute la séance en lecture seule (feuille ouverte depuis le player) : blocs dans l'ordre, super
// séries nommées, prescription du coach. Toucher un bloc y emmène.
function ApercuSeance({ titre, etapes, faits, onAller }) {
  const ligne = (e, tours) => {
    const p = e.prescriptions[0] || {}
    const reps = p.repsTexte || (p.reps != null ? String(p.reps) : null)
    const kg = p.textes?.kg || (p.kg != null ? `${fmt(p.kg)} kg` : null)
    return [`${tours} × ${reps ? `${reps}${/^[\d\s-]+$/.test(reps) ? ` ${e.unite_reps}` : ''}` : '—'}`, kg, e.tempo ? `tempo ${e.tempo}` : null].filter(Boolean).join(' · ')
  }
  return (
    <>
      <p style={{ fontFamily: TITRE, fontSize: 17, color: T.bordeaux, margin: '0 0 12px' }}>{titre}</p>
      {etapes.map((et, i) => (
        <button key={et.id} type="button" onClick={() => onAller(i)} style={{
          display: 'flex', gap: 10, width: '100%', textAlign: 'left', background: T.blanc, border: 'none', borderRadius: 12,
          padding: '10px 12px', marginBottom: 8, cursor: 'pointer', fontFamily: 'inherit', color: T.texte, alignItems: 'flex-start',
        }}>
          <span style={{ width: 28, height: 28, borderRadius: '50%', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: faits[et.id] ? T.vert : T.sable, color: faits[et.id] ? T.clair : T.texte, fontFamily: CHIFFRES, fontWeight: 600, fontSize: 13 }}>
            {faits[et.id] ? '✓' : et.rond}
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            {et.type === 'bloc' ? (
              <>
                {et.bloc.enchaine ? <span style={{ display: 'block', fontSize: 11, fontWeight: 600, color: T.bordeaux, marginBottom: 2 }}>Super série · {et.bloc.tours} tours</span> : null}
                {et.bloc.exercices.map(e => (
                  <span key={e.id} style={{ display: 'block', marginBottom: 3 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{e.nom}</span>
                    <span style={{ display: 'block', fontSize: 12, color: T.texteSec }}>{ligne(e, et.bloc.tours)}</span>
                  </span>
                ))}
                {et.bloc.repos_sec ? <span style={{ display: 'block', fontSize: 12, color: T.texteSec }}>Repos {mmss(et.bloc.repos_sec)}</span> : null}
              </>
            ) : (
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{et.libelle}</span>
            )}
          </span>
        </button>
      ))}
    </>
  )
}

function Page({ titre, etapes, index, faits, fin, onNaviguer, onFermer, bandeauCoach = null, onApercu = null, children }) {
  const minuteur = useMinuteur()
  return (
    <div style={{ background: T.beige, minHeight: '100svh', color: T.texte, paddingBottom: 'calc(18px + env(safe-area-inset-bottom, 0px))' }}>
      {bandeauCoach ? (
        <div style={{ background: T.vert, color: T.beige, padding: 'calc(10px + env(safe-area-inset-top, 0px)) 14px 10px', display: 'flex', alignItems: 'center', gap: 9 }}>
          <span aria-hidden="true" style={{ width: 26, height: 26, borderRadius: '50%', background: T.bordeaux, color: T.clair, fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            {bandeauCoach.split(' ').map(m => m[0]).join('').slice(0, 2).toUpperCase()}
          </span>
          <span style={{ fontSize: 12, flex: 1 }}>Coaching · {bandeauCoach}</span>
          <span style={{ background: T.beige, color: T.vert, borderRadius: 100, fontSize: 11, padding: '3px 9px' }}>Mode coach</span>
        </div>
      ) : null}
      <div style={{ paddingTop: bandeauCoach ? 14 : 'calc(16px + env(safe-area-inset-top, 0px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px', marginBottom: 14 }}>
          <button type="button" aria-label="Retour" onClick={onFermer} style={{ background: 'none', border: 'none', fontSize: 20, color: T.vert, width: 44, height: 44, cursor: 'pointer', flex: 'none' }}>
            ←
          </button>
          <span style={{ flex: 1, textAlign: 'center', fontFamily: TITRE, fontSize: 13, color: T.bordeaux, letterSpacing: '0.06em', textTransform: 'uppercase', lineHeight: 1.35 }}>
            {titre}
          </span>
          {minuteur && !minuteur.ouvert ? (
            <button type="button" aria-label="Minuteur (AMRAP, EMOM, Tabata, For Time)" onClick={minuteur.ouvrir} style={{
              background: T.blanc, border: `1px solid ${T.bordure}`, borderRadius: '50%', width: 44, height: 44, cursor: 'pointer',
              flex: 'none', fontSize: 20, color: T.vert, display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              ⏱
            </button>
          ) : (
            <span style={{ width: 44, flex: 'none' }} />
          )}
        </div>

        <nav aria-label="Étapes de la séance" style={{ display: 'flex', gap: 7, justifyContent: 'center', marginBottom: 5, flexWrap: 'wrap', padding: '0 14px' }}>
          {etapes.map((et, i) => {
            const actif = i === index && !fin
            const termine = Boolean(faits[et.id])
            return (
              <button key={et.id} type="button" aria-current={actif ? 'step' : undefined}
                aria-label={`${et.libelle}${termine ? ', terminé' : ''}`} onClick={() => onNaviguer(i)} style={{
                  width: 44, height: 44, border: 'none', borderRadius: '50%', cursor: 'pointer',
                  background: actif ? T.bordeaux : termine ? T.vert : T.blanc,
                  color: actif || termine ? T.clair : T.texte, fontFamily: CHIFFRES, fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: 15,
                }}>
                {et.rond}
              </button>
            )
          })}
        </nav>

        <p style={{ textAlign: 'center', fontSize: 12, color: T.texteSec, margin: onApercu ? 0 : '0 0 14px' }}>
          {fin ? 'Séance terminée' : etapes[index]?.libelle}
        </p>
        {onApercu && !fin ? (
          <div style={{ textAlign: 'center', marginBottom: 6 }}>
            <button type="button" onClick={onApercu} style={{ background: 'none', border: 'none', color: T.vert, fontSize: 13, textDecoration: 'underline', textUnderlineOffset: 3, minHeight: 44, padding: '0 12px', cursor: 'pointer', fontFamily: 'inherit' }}>
              Voir toute la séance
            </button>
          </div>
        ) : null}

        <div style={{ padding: '0 14px' }}>{children}</div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Écran principal                                                      */
/* ------------------------------------------------------------------ */

// État de la séance en cours, mémorisé par sportif + séance (même clé que l'ancien player, que la
// page efface à la validation via clearSessionProgress) : section affichée, tour courant et
// valeurs de CHAQUE tour de chaque bloc (y compris un tour pas encore validé), blocs marqués
// terminés, fin du repos en cours, début de séance. Un WebView mobile peut recharger toute la page
// en repassant au premier plan : sans ça, le client qui revient sur le bloc A ne retrouverait pas
// son tour 2 tel qu'il l'a laissé. Les séries validées restent, elles, la référence en base.
export const sessionProgressKey = (athleteId, sessionId) => `ostryk_session_progress_${athleteId}_${sessionId}`
// Au-delà, c'est une autre séance : on repart des séries en base.
const PROGRESS_MAX_AGE_MS = 12 * 60 * 60 * 1000

function lireEtat(athleteId, sessionId) {
  try {
    const parsed = JSON.parse(localStorage.getItem(sessionProgressKey(athleteId, sessionId)) || 'null')
    if (typeof parsed?.blockIndex !== 'number' || !parsed.updatedAt || Date.now() - parsed.updatedAt > PROGRESS_MAX_AGE_MS) return null
    return parsed
  } catch { return null }
}

// Tours mémorisés sur ce téléphone, complétés par la base si elle en sait plus (tours validés
// depuis un autre appareil). Mémoire ignorée si elle ne correspond plus aux exercices du bloc
// (séance modifiée par le coach entre-temps).
function fusionnerBloc(bloc, depuisBase, memo) {
  const ids = bloc.exercices.map(e => e.id)
  const lisible = memo && Array.isArray(memo.liste) && memo.liste.length > 0
    && memo.liste.every(t => t && ids.every(id => t[id] && 'kg' in t[id] && 'reps' in t[id]))
  if (!lisible) return depuisBase
  const liste = memo.liste.length >= depuisBase.liste.length ? memo.liste : [...memo.liste, ...depuisBase.liste.slice(memo.liste.length)]
  const courant = Number.isInteger(memo.courant) ? Math.min(Math.max(0, memo.courant), liste.length - 1) : depuisBase.courant
  return { liste, courant }
}

/*
  mode 'coach' (fiche sportif, coaching en présentiel) : bandeau vert, crayon de note privée sur
  chaque exercice (onEnregistrerNotePrivee), fin de séance avec notation plaisir / difficulté puis
  récapitulatif partageable (onPartagerRecap). Les séries, elles, passent par les mêmes
  onEnsureExerciseSets / onSaveExerciseSet : c'est l'appelant qui les marque entered_by_role = 'coach'.
*/
function SeanceEcran({ session, athleteId, mouvementsSections = {}, exerciseSets, onEnsureExerciseSets, onSaveExerciseSet, onTerminer, libelleSuivante = null, onCreerSuivante = null, onEnregistrer = null, onQuitter, mode = 'client', athleteNom = '', onEnregistrerNotePrivee = null, onPartagerRecap = null, notesExercices = {}, onEnregistrerNote = null, historique = {}, onRemplacerExercice = null, bibliotheque = [] }) {
  const coach = mode === 'coach'
  useKeepAwake()
  const [memo] = useState(() => lireEtat(athleteId, session.id))
  const [video, setVideo] = useState(null)
  const chrono = useChrono(memo?.repos)
  const [debut] = useState(() => (typeof memo?.debut === 'number' ? memo.debut : Date.now()))
  const blocs = useMemo(() => construireBlocs(session), [session])
  // Étapes de navigation : échauffement (△), blocs A, B, C…, retour au calme (▽). Sections envoyées
  // prêtes par l'API ; recalculées ici pour une séance créée côté client (séance libre).
  const sections = useMemo(() => session.sections || {
    echauffement: sectionDeSeance(session, 'echauffement'),
    retourAuCalme: sectionDeSeance(session, 'retourAuCalme'),
  }, [session])
  const etapes = useMemo(() => [
    ...(sections.echauffement ? [{ id: 'echauffement', type: 'texte', rond: '△', libelle: sections.echauffement.titre, section: sections.echauffement }] : []),
    ...blocs.map(b => ({ id: b.id, type: 'bloc', rond: String(b.numero), libelle: b.exercices.map(e => e.nom).join(' + '), bloc: b })),
    ...(sections.retourAuCalme ? [{ id: 'retourAuCalme', type: 'texte', rond: '▽', libelle: sections.retourAuCalme.titre, section: sections.retourAuCalme }] : []),
  ], [blocs, sections])
  const muscles = useMemo(() => musclesDeLaSeance(session), [session])
  const [toast, setToast] = useState(null)

  const [tours, setTours] = useState(() => Object.fromEntries(blocs.map(b => [b.id, fusionnerBloc(b, etatInitialBloc(b, exerciseSets), memo?.blocs?.[b.id])])))
  const [faits, setFaits] = useState(() => Object.fromEntries(blocs.map(b => [b.id, !!memo?.faits?.[b.id] || toursValides(b, exerciseSets) >= b.tours])))
  // Reprise : l'étape mémorisée ; sinon, séance déjà entamée → premier bloc pas fini ; sinon le début
  // (échauffement s'il y en a un).
  const [index, setIndex] = useState(() => {
    const memoIndex = memo?.section ? etapes.findIndex(et => et.id === memo.section) : -1
    if (memoIndex !== -1) return memoIndex
    if (!blocs.some(b => toursValides(b, exerciseSets) > 0)) return 0
    const i = etapes.findIndex(et => et.type === 'bloc' && toursValides(et.bloc, exerciseSets) < et.bloc.tours)
    return i === -1 ? Math.max(0, etapes.length - 1) : i
  })
  const [tempo, setTempo] = useState(null)
  const [notesPrivees, setNotesPrivees] = useState(() => Object.fromEntries(blocs.flatMap(b => b.exercices.map(e => [e.id, e.note_privee]))))
  const [notePriveeOuverte, setNotePriveeOuverte] = useState(null) // { exercice, texte, envoi }
  const [historiqueOuvert, setHistoriqueOuvert] = useState(null) // exercice dont on relit les saisies passées
  const [remplacement, setRemplacement] = useState(null) // { exercice, texte, envoi }
  const [fin, setFin] = useState(null) // horodatage de fin de séance, null tant qu'elle continue
  // Blocs restants quand le sportif touche « Terminer la séance » trop tôt : la séance est validée
  // dès l'écran de fin, donc une fausse manip à 1 bloc sur 4 la marquait faite sans retour possible.
  const [confirmationFin, setConfirmationFin] = useState(null) // { restants: n } | null
  // Aperçu de toute la séance depuis le player : l'accueil ouvre maintenant directement le player
  // (?start=1), l'ancien écran de préparation n'est plus sur le chemin.
  const [apercu, setApercu] = useState(false)
  const [terminaison, setTerminaison] = useState(false)

  // Côté sportif, la séance est enregistrée dès l'écran « Séance terminée » : il le prend pour la
  // fin et ferme souvent l'app là, sans toucher « Retour à l'accueil ». Une seule fois par player.
  const enregistrement = useRef(null)
  useEffect(() => {
    if (!fin || coach || !onEnregistrer || enregistrement.current) return
    enregistrement.current = Promise.resolve(onEnregistrer({ duree_min: null })).catch(() => { enregistrement.current = null })
  }, [fin, coach, onEnregistrer])

  // Réécrit à chaque changement (frappe comprise) : au prochain montage, on rouvre exactement ici.
  useEffect(() => {
    try {
      localStorage.setItem(sessionProgressKey(athleteId, session.id), JSON.stringify({
        blockIndex: index, section: etapes[index]?.id, blocs: tours, faits, repos: chrono.etat, debut, updatedAt: Date.now(),
      }))
    } catch { /* stockage indisponible — reprise sur les séries en base */ }
  }, [athleteId, session.id, index, etapes, tours, faits, chrono.etat, debut])

  // Séries à créer pour le bloc affiché (autant que de tours listés, au moins les tours prévus).
  // Provisionnement local et synchrone côté page ; le ref évite un double appel (effets rejoués en
  // dev) qui créerait des séries en double avant que l'état n'ait été relu.
  const provisionne = useRef({})
  const etape = etapes[index]
  const bloc = etape?.type === 'bloc' ? etape.bloc : null
  const nbTours = bloc ? Math.max(bloc.tours, tours[bloc.id].liste.length) : 0
  useEffect(() => {
    if (!bloc) return
    bloc.exercices.forEach(e => {
      if ((provisionne.current[e.id] || 0) >= nbTours) return
      provisionne.current[e.id] = nbTours
      if ((exerciseSets[e.id] || []).length < nbTours) onEnsureExerciseSets(e.id, nbTours)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bloc?.id, nbTours])

  if (etapes.length === 0) {
    return (
      <Page bandeauCoach={coach ? athleteNom : null} titre={session.title || 'Séance'} etapes={[]} index={0} faits={{}} onNaviguer={() => {}} onFermer={onQuitter}>
        <p style={{ textAlign: 'center', color: T.texteSec, padding: 30 }}>Aucun exercice dans cette séance.</p>
      </Page>
    )
  }

  function majValeur(b, exercice, champ, transformer) {
    setTours(prev => {
      const etat = prev[b.id]
      const liste = etat.liste.map((t, i) => (i === etat.courant ? { ...t, [exercice.id]: transformer({ ...t[exercice.id] }) } : t))
      return { ...prev, [b.id]: { ...etat, liste } }
    })
  }

  // Écrit le tour courant du bloc dans les séries (une par exercice). Refuse — sans rien perdre —
  // si une série n'existe pas encore : elle est redemandée, un second tap suffira.
  function enregistrerTour(b) {
    const etat = tours[b.id]
    const t = etat.liste[etat.courant]
    const lignes = b.exercices.map(e => (exerciseSets[e.id] || [])[etat.courant])
    if (lignes.some(l => !l)) {
      b.exercices.forEach(e => onEnsureExerciseSets(e.id, etat.courant + 1))
      setToast('Un instant… réessaie dans une seconde')
      return false
    }
    b.exercices.forEach((e, k) => {
      const v = t[e.id]
      const p = prescriptionEffective(e, etat.courant)
      const id = lignes[k].id
      // Une seule place par valeur : reps / kg / hold_s dans leurs colonnes (historique, records,
      // stats), les autres mesures dans values_done / values_prescribed.
      const autres = {}
      const autresPrescrites = {}
      e.mesures.forEach(c => {
        const m = MESURES[c]
        if (c === 'reps') {
          onSaveExerciseSet(e.id, id, 'reps_done', v.reps === null ? '' : String(v.reps))
          onSaveExerciseSet(e.id, id, 'reps_prescribed', p.repsTexte ?? (p.reps != null ? String(p.reps) : null))
        } else if (c === 'kg') {
          onSaveExerciseSet(e.id, id, 'kg_done', v.kg !== null && v.kg !== undefined ? String(v.kg) : '')
          onSaveExerciseSet(e.id, id, 'kg_prescribed', p.kg ?? null)
        } else if (m.colonneFaite) {
          onSaveExerciseSet(e.id, id, m.colonneFaite, v[c] ?? null)
          onSaveExerciseSet(e.id, id, m.colonnePrescrite, p[c] ?? null)
        } else {
          if (v[c] != null) autres[c] = v[c]
          if (p[c] != null) autresPrescrites[c] = p[c]
        }
      })
      if (e.mesures.some(c => !MESURES[c].colonneFaite)) {
        onSaveExerciseSet(e.id, id, 'values_done', Object.keys(autres).length ? autres : null)
        onSaveExerciseSet(e.id, id, 'values_prescribed', Object.keys(autresPrescrites).length ? autresPrescrites : null)
      }
    })
    setToast(`${b.enchaine ? 'Tour enregistré' : 'Série enregistrée'}`)
    return true
  }

  if (fin) {
    // Récap : uniquement ce que le sportif a validé — séries avec reps ou charge saisies (une prescription
    // du coach seule ne compte pas), exercices des blocs terminés dans le player.
    const series = blocs.reduce((acc, b) => acc + b.exercices.reduce((n, e) =>
      n + (exerciseSets[e.id] || []).filter(serieRemplie).length, 0), 0)
    const exercicesValides = blocs.filter(b => faits[b.id]).reduce((n, b) => n + b.exercices.length, 0)
    if (coach) {
      return (
        <Page bandeauCoach={athleteNom} titre={session.title || 'Séance'} etapes={etapes} index={-1} faits={faits} fin onNaviguer={i => { setFin(null); setIndex(i) }} onFermer={() => setFin(null)}>
          <FinCoach session={session} athleteNom={athleteNom} nbExercices={exercicesValides} volume={series} muscles={muscles}
            onTerminer={onTerminer} onPartager={onPartagerRecap} libelleSuivante={libelleSuivante} onCreerSuivante={onCreerSuivante} />
        </Page>
      )
    }
    return (
      <Page bandeauCoach={coach ? athleteNom : null} titre={session.title || 'Séance'} etapes={etapes} index={-1} faits={faits} fin onNaviguer={i => { setFin(null); setIndex(i) }} onFermer={() => setFin(null)}>
        <FinClient session={session} nbExercices={exercicesValides} volume={series} muscles={muscles} terminaison={terminaison}
          onTerminer={async () => {
            setTerminaison(true)
            // Enregistrement déjà lancé à l'arrivée sur cet écran : on l'attend (ou on le relance
            // s'il a échoué) avant de partir ; sans onEnregistrer, onTerminer enregistre lui-même.
            if (onEnregistrer) await (enregistrement.current || onEnregistrer({ duree_min: null }))
            await onTerminer({ duree_min: null })
          }} />
        <Toast message={toast} show={!!toast} onDone={() => setToast(null)} position="top" />
      </Page>
    )
  }

  const derniereEtape = index === etapes.length - 1
  // `exceptId` : l'étape qu'on est en train de valider, comptée comme faite.
  const terminer = (exceptId) => {
    const restants = blocs.filter(b => b.id !== exceptId && !faits[b.id]).reduce((n, b) => n + b.exercices.length, 0)
    if (restants > 0) setConfirmationFin({ restants })
    else setFin(Date.now())
  }
  const pageEtape = (contenu) => (
    <Page bandeauCoach={coach ? athleteNom : null} titre={session.title || 'Séance'} etapes={etapes} index={index} faits={faits}
      onNaviguer={i => { chrono.arreter(); setIndex(i) }} onFermer={onQuitter} onApercu={() => setApercu(true)}>
      {contenu}
      {apercu ? (
        <FeuilleModale onFermer={() => setApercu(false)}>
          <ApercuSeance titre={session.title || 'Séance'} etapes={etapes} faits={faits}
            onAller={i => { setApercu(false); chrono.arreter(); setIndex(i) }} />
        </FeuilleModale>
      ) : null}
      {tempo ? <ExplicationTempo tempo={tempo} onFermer={() => setTempo(null)} /> : null}
      {video ? <FenetreVideo video={video} onFermer={() => setVideo(null)} /> : null}
      {remplacement ? (() => {
        const recherche = remplacement.texte.trim().toLowerCase()
        const propositions = recherche
          ? bibliotheque.filter(m => m.name.toLowerCase().includes(recherche) && m.name.trim().toLowerCase() !== remplacement.exercice.nom.trim().toLowerCase()).slice(0, 8)
          : []
        const exact = propositions.some(m => m.name.trim().toLowerCase() === recherche)
        const choisir = async (nom) => {
          const { exercice } = remplacement
          setRemplacement(r => ({ ...r, envoi: true }))
          try {
            await onRemplacerExercice({ program_exercise_id: exercice.id, nom })
            setRemplacement(null)
            setToast('Exercice remplacé')
          } catch (err) {
            setRemplacement(r => ({ ...r, envoi: false }))
            setToast(err?.message || 'Exercice non remplacé')
          }
        }
        const ligne = {
          display: 'block', width: '100%', textAlign: 'left', background: T.blanc, border: 'none', borderRadius: 10,
          padding: '0 12px', minHeight: 44, marginBottom: 6, fontSize: 14, color: T.texte, cursor: 'pointer', fontFamily: 'inherit',
        }
        return (
          <FeuilleModale onFermer={() => setRemplacement(null)}>
            <p style={{ fontFamily: TITRE, fontSize: 16, margin: '0 0 2px' }}>Remplacer l&apos;exercice</p>
            <p style={{ fontSize: 12, color: T.texteSec, margin: '0 0 12px' }}>{remplacement.exercice.nom} · séries, reps et charge prévues conservées</p>
            <input autoFocus value={remplacement.texte} placeholder="Nom du nouvel exercice" aria-label="Nouvel exercice"
              onChange={e => { const texte = e.target.value; setRemplacement(r => ({ ...r, texte })) }}
              style={{ width: '100%', boxSizing: 'border-box', border: `1px solid ${T.bordure}`, borderRadius: 10, background: T.blanc, padding: '0 12px', height: 46, fontSize: 16, color: T.texte, fontFamily: 'inherit', outline: 'none', marginBottom: 10 }} />
            {propositions.map(m => (
              <button key={m.id} type="button" disabled={remplacement.envoi} onClick={() => choisir(m.name)} style={ligne}>{m.name}</button>
            ))}
            {recherche && !exact ? (
              <button type="button" disabled={remplacement.envoi} onClick={() => choisir(remplacement.texte.trim())} style={{ ...ligne, background: 'none', border: `1px dashed ${T.bordure}`, color: T.texteCorps }}>
                Utiliser « {remplacement.texte.trim()} » (hors bibliothèque)
              </button>
            ) : null}
          </FeuilleModale>
        )
      })() : null}
      {historiqueOuvert ? (
        <FeuilleModale onFermer={() => setHistoriqueOuvert(null)}>
          <p style={{ fontFamily: TITRE, fontSize: 16, margin: '0 0 2px' }}>Historique</p>
          <p style={{ fontSize: 12, color: T.texteSec, margin: '0 0 12px' }}>{historiqueOuvert.nom} · {coach ? 'ses' : 'tes'} dernières fois</p>
          {(historique[cleExercice(historiqueOuvert.nom)] || []).slice(0, 10).map(h => (
            <div key={h.id} style={{ background: T.blanc, borderRadius: 12, padding: '10px 12px', marginBottom: 8 }}>
              <p style={{ fontSize: 11, color: T.texteSec, margin: '0 0 6px' }}>
                {h.date ? new Date(h.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : 'Séance non terminée'} · {h.seance}
              </p>
              {h.series.map((st, i) => (
                <p key={i} style={{ fontSize: 13, color: T.texte, margin: '2px 0', display: 'flex', gap: 10 }}>
                  <span style={{ fontSize: 11, color: T.texteSec, minWidth: 48 }}>Série {i + 1}</span>
                  <span>{st.texte}</span>
                </p>
              ))}
              {h.resume ? (
                <p style={{ fontSize: 13, color: T.texte, margin: '2px 0' }}>
                  {[h.resume.series ? `${h.resume.series} séries` : null, h.resume.reps ? `${h.resume.reps} reps` : null, h.resume.kg ? `${h.resume.kg} kg` : null].filter(Boolean).join(' · ')}
                </p>
              ) : null}
              {h.note ? <p style={{ fontSize: 12, lineHeight: 1.45, color: T.texteCorps, fontStyle: 'italic', margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>« {h.note} »</p> : null}
            </div>
          ))}
        </FeuilleModale>
      ) : null}
      {notePriveeOuverte ? (
        <FeuilleModale onFermer={() => setNotePriveeOuverte(null)}>
          <p style={{ fontFamily: TITRE, fontSize: 16, margin: '0 0 2px' }}>Note privée</p>
          <p style={{ fontSize: 12, color: T.texteSec, margin: '0 0 12px' }}>{notePriveeOuverte.exercice.nom} · visible par toi seul</p>
          <textarea autoFocus rows={4} value={notePriveeOuverte.texte} aria-label="Note privée"
            onChange={e => { const texte = e.target.value; setNotePriveeOuverte(n => ({ ...n, texte })) }}
            style={{ width: '100%', boxSizing: 'border-box', border: `1px solid ${T.bordure}`, borderRadius: 10, padding: 10, fontFamily: 'inherit', fontSize: 14, background: T.blanc, resize: 'vertical' }} />
          <button type="button" disabled={notePriveeOuverte.envoi} onClick={async () => {
            const { exercice, texte } = notePriveeOuverte
            setNotePriveeOuverte(n => ({ ...n, envoi: true }))
            try {
              await onEnregistrerNotePrivee({ program_session_id: session.id, program_exercise_id: exercice.id, texte: texte.trim() })
              setNotesPrivees(n => ({ ...n, [exercice.id]: texte.trim() }))
              setNotePriveeOuverte(null)
              setToast('Note enregistrée')
            } catch (err) {
              setNotePriveeOuverte(n => ({ ...n, envoi: false }))
              setToast(err?.message || 'Note non enregistrée')
            }
          }} style={{ width: '100%', marginTop: 12, background: T.bordeaux, color: T.clair, border: 'none', borderRadius: 12, height: 46, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
            {notePriveeOuverte.envoi ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </FeuilleModale>
      ) : null}
      {confirmationFin ? (
        <FeuilleModale onFermer={() => setConfirmationFin(null)}>
          <p style={{ fontFamily: TITRE, fontSize: 18, color: T.bordeaux, margin: '0 0 6px' }}>Terminer la séance ?</p>
          <p style={{ fontSize: 14, color: T.texteCorps, margin: '0 0 16px', lineHeight: 1.45 }}>
            Il te reste {confirmationFin.restants} exercice{confirmationFin.restants > 1 ? 's' : ''} non fait{confirmationFin.restants > 1 ? 's' : ''}. Ton coach verra la séance comme terminée.
          </p>
          <button type="button" onClick={() => setConfirmationFin(null)} style={{ width: '100%', background: T.bordeaux, color: T.clair, border: 'none', borderRadius: 12, height: 50, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' }}>
            Continuer la séance
          </button>
          <button type="button" onClick={() => { setConfirmationFin(null); setFin(Date.now()) }} style={{ width: '100%', marginTop: 8, background: T.blanc, color: T.texte, border: `1px solid ${T.bordure}`, borderRadius: 12, height: 46, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
            Terminer quand même
          </button>
        </FeuilleModale>
      ) : null}
      <Toast message={toast} show={!!toast} onDone={() => setToast(null)} position="top" />
    </Page>
  )

  if (etape.type === 'texte') {
    return pageEtape(
      <SectionTexteVideo
        section={etape.section}
        mouvements={mouvementsSections}
        fait={Boolean(faits[etape.id])}
        onLireVideo={setVideo}
        onValider={valeur => {
          setFaits(f => ({ ...f, [etape.id]: valeur }))
          if (!valeur) return
          if (derniereEtape) terminer(etape.id)
          else setIndex(index + 1)
        }}
      />
    )
  }

  const etat = tours[bloc.id]
  const t = etat.liste[etat.courant]
  const valides = toursValides(bloc, exerciseSets)
  const mot = motTour(bloc)
  const Mot = mot.charAt(0).toUpperCase() + mot.slice(1)
  // Tant qu'il reste des séries prévues, l'action principale est de valider la série en cours.
  const resteAPrevoir = etat.courant + 1 < bloc.tours
  const ligneTour = (tt, i) => (
    <button key={i} type="button" onClick={() => setTours(p => ({ ...p, [bloc.id]: { ...p[bloc.id], courant: i } }))} style={{
      width: '100%', textAlign: 'left', background: T.blanc, border: 'none', borderRadius: 12, padding: '9px 12px', marginBottom: 8,
      display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, cursor: 'pointer', fontFamily: 'inherit',
    }}>
      <span style={{ width: 18, height: 18, borderRadius: '50%', background: i < valides ? T.vert : T.muted, color: T.blanc, fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        {i < valides ? '✓' : ''}
      </span>
      <span style={{ fontSize: 12, color: T.texteSec, minWidth: 52 }}>{mot.charAt(0).toUpperCase() + mot.slice(1)} {i + 1}</span>
      <span style={{ fontSize: 11, color: T.texteCorps, flex: 1 }}>
        {bloc.exercices.map(e => {
          const v = tt[e.id] || {}
          const valeur = e.mesures.map(c => {
            const n = v[c] == null ? '—' : c === 'reps' ? v.reps : fmt(v[c])
            return ['rpe', 'rir'].includes(c) ? `${MESURES[c].court} ${n}` : `${n} ${c === 'reps' ? e.unite_reps : MESURES[c].court}`
          }).join(' × ')
          return bloc.enchaine ? `${e.nom} : ${valeur}` : valeur
        }).join(' · ')}
      </span>
    </button>
  )

  return pageEtape(
    <>
      <div style={{ display: 'flex', gap: 9, background: T.blanc, borderRadius: 12, padding: '10px 12px', marginBottom: 10 }}>
        <span style={{ width: 3, background: T.bordeaux, borderRadius: 100, flex: 'none' }} />
        <p style={{ fontSize: 12, lineHeight: 1.5, color: T.texteCorps, margin: 0 }}>{consigneBloc(bloc)}</p>
      </div>

      {etat.liste.slice(0, etat.courant).map((tt, i) => ligneTour(tt, i))}

      <div style={{ border: `2px solid ${T.bordeaux}`, borderRadius: 16, padding: 8, marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, margin: '2px 0 8px' }}>
          <span style={{ background: T.bordeaux, color: T.clair, borderRadius: 100, padding: '3px 10px', fontSize: 12 }}>{Mot} {etat.courant + 1}</span>
          <span style={{ fontSize: 12, color: T.texteSec }}>
            {etat.courant + 1 > bloc.tours ? 'en plus' : `sur ${bloc.tours}`}
            {etat.courant < valides ? ' · en modification' : ''}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {bloc.exercices.map(e => (
            <CarteExercice
              key={e.id}
              exercice={e}
              valeur={t[e.id] || {}}
              noteSerie={e.notesSeries[etat.courant] || null}
              prevus={prescriptionEffective(e, etat.courant).textes || {}}
              onTempo={setTempo}
              onVideo={e => setVideo({ nom: e.nom, video_url: e.video_url })}
              notePrivee={notesPrivees[e.id]}
              onNotePrivee={coach && onEnregistrerNotePrivee ? ex => setNotePriveeOuverte({ exercice: ex, texte: notesPrivees[ex.id] || '', envoi: false }) : null}
              maNote={notesExercices[e.id]?.note || ''}
              onMaNote={onEnregistrerNote ? (ex, texte) => onEnregistrerNote(ex.id, ex.nom, texte) : null}
              onHistorique={historique[cleExercice(e.nom)]?.length ? setHistoriqueOuvert : null}
              onRemplacer={coach && onRemplacerExercice ? ex => setRemplacement({ exercice: ex, texte: '', envoi: false }) : null}
              onPas={(champ, d) => majValeur(bloc, e, champ, v => {
                const ref = prescriptionEffective(e, etat.courant)
                // Case vide : la première flèche repose la valeur de référence.
                const pas = champ === 'reps' ? e.pas_reps : MESURES[champ].pas
                const depart = champ === 'kg' ? 0 : champ === 'reps' ? 1 : pas
                v[champ] = v[champ] == null ? ref[champ] ?? depart : Math.max(0, Math.round((v[champ] + d * pas) * 10) / 10)
                return v
              })}
              onSaisie={(champ, brut) => majValeur(bloc, e, champ, v => {
                const n = brut.trim() === '' ? null : parseFloat(brut.replace(',', '.'))
                const valide = n === null || Number.isNaN(n) ? null : n
                v[champ] = champ === 'reps' && valide !== null ? Math.round(valide) : valide
                return v
              })}
            />
          ))}
        </div>
        {bloc.exercices.some(e => e.animation_url) ? (
          <p style={{ margin: '6px 0 0', fontSize: 10, color: T.texteSec, textAlign: 'right' }}>Animations {ATTRIBUTION_ANIMATIONS}</p>
        ) : null}
      </div>

      {etat.liste.slice(etat.courant + 1).map((tt, j) => ligneTour(tt, etat.courant + 1 + j))}

      <Repos secondes={bloc.repos_sec} chrono={chrono} />

      <button type="button" onClick={() => {
        if (!enregistrerTour(bloc)) return
        setTours(p => {
          const e = p[bloc.id]
          const liste = e.courant === e.liste.length - 1 ? [...e.liste, valeursTour(bloc, e.liste.length, e.liste[e.liste.length - 1])] : e.liste
          return { ...p, [bloc.id]: { liste, courant: e.courant + 1 } }
        })
        // Le repos part tout seul après chaque série : il fallait penser à toucher « Repos », et la
        // plupart ne le faisaient pas (récup non respectées, notification de fin de repos inutile).
        if (bloc.repos_sec > 0) chrono.lancer(bloc.repos_sec)
        else chrono.arreter()
      }} style={{
        width: '100%', marginTop: 8, borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
        ...(resteAPrevoir
          ? { background: T.bordeaux, color: T.clair, border: 'none', height: 50, fontSize: 14 }
          : { background: T.blanc, color: T.texte, border: `1px solid ${T.bordure}`, height: 44, fontSize: 13 }),
      }}>
        {etat.courant < valides
          ? `Enregistrer et passer ${mot === 'série' ? 'à la' : 'au'} ${mot} ${etat.courant + 2}`
          : resteAPrevoir || etat.courant + 1 < etat.liste.length
            ? `✓ J'ai fini ${mot === 'série' ? 'la' : 'le'} ${mot} ${etat.courant + 1} → ${mot} ${etat.courant + 2}`
            // Enregistre aussi le tour affiché avant d'en ouvrir un nouveau : le libellé le dit.
            : `+ J'ai fini ${mot === 'série' ? 'la' : 'le'} ${mot} ${etat.courant + 1}, ${mot === 'série' ? 'une' : 'un'} de plus`}
      </button>

      <button type="button" onClick={() => {
        chrono.arreter()
        // Séries encore prévues (bouton secondaire) : on passe sans écrire la série affichée, qui
        // n'est que la prescription pré-remplie — l'enregistrer la comptait comme faite (historique
        // et stats faussés quand le sportif saute un exercice). Sur la dernière série prévue, ce
        // bouton est l'action principale et valide bien cette série.
        if (resteAPrevoir) {
          if (valides >= bloc.tours) setFaits(f => ({ ...f, [bloc.id]: true }))
        } else {
          if (!enregistrerTour(bloc)) return
          setFaits(f => ({ ...f, [bloc.id]: true }))
        }
        if (derniereEtape) terminer(resteAPrevoir && valides < bloc.tours ? null : bloc.id)
        else setIndex(index + 1)
      }} style={{
        width: '100%', marginTop: 8, borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
        ...(resteAPrevoir
          ? { background: T.blanc, color: T.texte, border: `1px solid ${T.bordure}`, height: 44, fontSize: 13 }
          : { background: T.bordeaux, color: T.clair, border: 'none', height: 50, fontSize: 14 }),
      }}>
        {resteAPrevoir
          ? (derniereEtape ? 'Terminer la séance' : 'Passer à l’exercice suivant →')
          // Dernier tour prévu : ce bouton ENREGISTRE le tour affiché. Il disait seulement
          // « Exercice suivant », et un sportif pressé validait sans le savoir des valeurs
          // pré-remplies qu'il n'avait pas faites (test personas, 16/12/2026).
          : etat.courant < valides
            ? `Enregistrer et ${derniereEtape ? 'terminer la séance' : 'passer à l’exercice suivant'}`
            : `✓ J'ai fini ${mot === 'série' ? 'la' : 'le'} ${mot} ${etat.courant + 1} → ${derniereEtape ? 'terminer' : 'exercice suivant'}`}
      </button>

      {!resteAPrevoir && etat.courant >= valides ? (
        <button type="button" onClick={() => {
          chrono.arreter()
          // Sortie sans écrire le tour affiché : il n'est que pré-rempli. Le bloc n'est compté
          // comme fait que si tous ses tours prévus l'ont déjà été.
          if (valides >= bloc.tours) setFaits(f => ({ ...f, [bloc.id]: true }))
          if (derniereEtape) terminer(valides >= bloc.tours ? bloc.id : null)
          else setIndex(index + 1)
        }} style={{
          width: '100%', marginTop: 6, background: 'none', border: 'none', color: T.texteSec, fontSize: 12,
          textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', minHeight: 40,
        }}>
          Je n’ai pas fait {mot === 'série' ? 'cette' : 'ce'} {mot} : passer sans l’enregistrer
        </button>
      ) : null}
    </>
  )
}

// Le minuteur enveloppe tout l'écran de séance : il reste ouvert (et son chrono continue) quand on
// change d'exercice ou qu'on arrive à l'écran de fin.
export default function Seance(props) {
  return (
    <MinuteurProvider>
      <SeanceEcran {...props} />
    </MinuteurProvider>
  )
}
