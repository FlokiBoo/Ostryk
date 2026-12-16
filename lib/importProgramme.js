// Import d'un programme complet préparé hors de l'app (phase reprise d'Azeoo, d'un sheet, ou
// rédigée par Claude) : une phase entière en une requête au lieu d'une saisie séance par séance.
//
// Format attendu (tout en français, comme le reste de l'app) :
// {
//   "titre": "Phase 2", "description": "…", "semaines": 4, "phase": 2,
//   "type": "Musculation 🏋️", "visible_client": true, "phase_precedente_id": "<uuid>",
//   "seances": [{
//     "semaine": 1, "titre": "A1 : Lower", "lettre": "A", "echauffement": "texte libre",
//     "blocs": [{ "tours": 3, "repos": "2min",
//       "exercices": [{ "nom": "Hip Thrust", "reps": "8-12", "tempo": "3112", "consigne": "…", "maintien": false }] }]
//   }]
// }
//
// Tout est validé avant la moindre écriture : une erreur = rien d'importé, avec le chemin exact
// de la donnée en cause (« Séance 3, bloc 2, exercice 1 : … »).

import { lignesDeProtocole } from '@/lib/sectionsTexte'
import { mesuresImport } from '@/lib/mesuresSerie'

export const LIMITES = { seances: 200, blocs: 40, exercices: 20, tours: 20, texte: 2000, nom: 200 }

// Texte copié depuis Azeoo ou un sheet : on retire les caractères de contrôle et les moitiés
// d'emoji orphelines (surrogates seuls), que Postgres refuse dans le JSON envoyé par l'API — une
// seule consigne abîmée faisait échouer l'import de toute la phase. La coupe se fait par
// caractère (Array.from), jamais au milieu d'un emoji.
const INVALIDES = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g
const texte = (v, max) => (typeof v === 'string' || typeof v === 'number')
  ? Array.from(String(v).replace(INVALIDES, '').trim()).slice(0, max).join('').trim()
  : ''

// Nom comparable : sans accents, casse, ponctuation ni espaces multiples. « Hip thrust » et
// « HIP-THRUST » désignent le même mouvement ; on ne va pas plus loin (pas de correspondance
// approchée), pour ne jamais rattacher un exercice à la mauvaise vidéo.
export function cleNom(nom) {
  return String(nom || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// Index nom comparable → nom exact de la bibliothèque. Un nom comparable porté par deux
// mouvements différents est ambigu : on ne le rattache pas.
export function indexBibliotheque(mouvements) {
  const index = new Map()
  for (const m of mouvements || []) {
    if (!m?.name) continue
    const k = cleNom(m.name)
    if (!k) continue
    if (index.has(k) && index.get(k) !== m.name.trim()) index.set(k, null)
    else index.set(k, m.name.trim())
  }
  return index
}

const jeton = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0')

// → { programme, seances: [{ ligne, exercices: [ligne…] }], horsBibliotheque: [noms] } ou { erreur }
// mouvements : bibliothèque [{ id, name }], pour lier les mentions « #Nom exact » de l'échauffement.
export function preparerImport(corps, index = new Map(), mouvements = []) {
  if (!corps || typeof corps !== 'object') return { erreur: 'Format attendu : { "titre": …, "seances": [ … ] }' }
  const titre = texte(corps.titre, LIMITES.nom)
  if (!titre) return { erreur: 'Titre du programme manquant.' }
  const seances = Array.isArray(corps.seances) ? corps.seances : null
  if (!seances?.length) return { erreur: 'Aucune séance (« seances » vide).' }
  if (seances.length > LIMITES.seances) return { erreur: `Trop de séances (${seances.length}, maximum ${LIMITES.seances}).` }

  const semaines = corps.semaines == null ? null : Number(corps.semaines)
  if (semaines != null && !(Number.isInteger(semaines) && semaines >= 1 && semaines <= 52)) return { erreur: '« semaines » doit être un entier entre 1 et 52.' }
  const phase = corps.phase == null ? null : Number(corps.phase)
  if (phase != null && !(Number.isInteger(phase) && phase >= 0 && phase <= 99)) return { erreur: '« phase » doit être un entier entre 0 et 99.' }

  const pourMentions = (mouvements || []).filter(m => m?.id && m?.name).map(m => ({ id: m.id, nom: m.name }))
  const horsBibliotheque = new Set()
  const sortie = []
  for (const [i, s] of seances.entries()) {
    const ou = `Séance ${i + 1}`
    const titreSeance = texte(s?.titre, LIMITES.nom)
    if (!titreSeance) return { erreur: `${ou} : titre manquant.` }
    const semaine = s.semaine == null ? null : Number(s.semaine)
    if (semaine != null && !(Number.isInteger(semaine) && semaine >= 1 && semaine <= 52)) return { erreur: `${ou} (${titreSeance}) : « semaine » invalide.` }
    const blocs = Array.isArray(s.blocs) ? s.blocs : []
    if (blocs.length > LIMITES.blocs) return { erreur: `${ou} (${titreSeance}) : trop de blocs (maximum ${LIMITES.blocs}).` }
    // Lettre de séance : donnée explicitement, sinon déduite d'un titre « A1 : … » (convention
    // Azeoo et sheets), sinon aucune.
    const lettre = texte(s.lettre, 3).toUpperCase() || (titreSeance.match(/^([A-Z])\d/)?.[1] ?? null)
    const echauffement = texte(s.echauffement, LIMITES.texte * 2)

    const exercices = []
    for (const [b, bloc] of blocs.entries()) {
      const ouBloc = `${ou} (${titreSeance}), bloc ${b + 1}`
      const tours = bloc?.tours == null ? 1 : Number(bloc.tours)
      if (!(Number.isInteger(tours) && tours >= 1 && tours <= LIMITES.tours)) return { erreur: `${ouBloc} : « tours » doit être un entier entre 1 et ${LIMITES.tours}.` }
      const exos = Array.isArray(bloc.exercices) ? bloc.exercices : []
      if (!exos.length) return { erreur: `${ouBloc} : aucun exercice.` }
      if (exos.length > LIMITES.exercices) return { erreur: `${ouBloc} : trop d'exercices (maximum ${LIMITES.exercices}).` }
      // Même convention que l'éditeur : un jeton commun seulement pour un bloc à plusieurs exercices.
      const groupe = exos.length > 1 ? jeton() : null
      const repos = texte(bloc.repos, 20) || null
      for (const [k, e] of exos.entries()) {
        const brut = texte(e?.nom, LIMITES.nom)
        if (!brut) return { erreur: `${ouBloc}, exercice ${k + 1} : nom manquant.` }
        const exact = index.get(cleNom(brut))
        if (!exact) horsBibliotheque.add(brut)
        const reps = texte(e.reps, 20)
        const { metrics, valeurs } = mesuresImport(exact || brut, reps, e.maintien === true)
        exercices.push({
          name: exact || brut,
          sets: tours,
          rest: repos,
          tempo: texte(e.tempo, 20) || null,
          instruction: texte(e.consigne, LIMITES.texte) || null,
          block_type: 'exercise',
          superset_group: groupe,
          metrics,
          set_details: Object.keys(valeurs).length ? Array.from({ length: tours }, () => ({ values: { ...valeurs } })) : null,
        })
      }
    }
    sortie.push({
      ligne: {
        title: titreSeance,
        phase_numero: phase,
        seance_numero: semaine,
        seance_lettre: lettre,
        activity_mode: 'standard',
        visible_client: s.visible_client !== false,
        warmup_content: echauffement ? lignesDeProtocole(echauffement, pourMentions) : null,
      },
      exercices,
    })
  }

  return {
    programme: {
      title: titre,
      description: texte(corps.description, LIMITES.texte) || null,
      activity_type: texte(corps.type, 60) || 'Musculation 🏋️',
      duration_weeks: semaines,
      visible_client: corps.visible_client !== false,
    },
    phasePrecedenteId: typeof corps.phase_precedente_id === 'string' ? corps.phase_precedente_id : null,
    seances: sortie,
    horsBibliotheque: [...horsBibliotheque].sort((a, b) => a.localeCompare(b, 'fr')),
  }
}
