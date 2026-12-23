import { parseMusclesFromText } from '@/app/components/CelebrationModal'
import { MUSCLE_GROUPS } from '@/app/components/MuscleAnatomyDiagram'
import { VignetteSilhouette, articulationsDepuisTexte } from '@/app/components/Silhouette'

const GROUPE_PAR_LIBELLE = Object.fromEntries(MUSCLE_GROUPS.map(g => [g.label.toLowerCase(), g.key]))

// Libellé exact d'abord : la recherche par mots-clés confond « Avant-bras » avec biceps (« bras ») et
// « Deltoïde postérieur » avec tout le deltoïde.
const groupesDuLibelle = (libelle) => {
  const exact = GROUPE_PAR_LIBELLE[libelle.trim().toLowerCase()]
  return exact ? [exact] : parseMusclesFromText(libelle)
}

// Groupes « focus » choisis par le coach s'il y en a, sinon le premier muscle du texte = principal ;
// tous les autres sont secondaires.
export function groupesDuMouvement(muscles, focusGroups, joints) {
  const focus = (focusGroups || '').split(',').map(g => g.trim()).filter(Boolean)
  const parLibelle = (muscles || '').split(',').filter(m => m.trim()).map(groupesDuLibelle)
  const principaux = focus.length ? focus : (parLibelle[0] || [])
  const secondaires = [...new Set(parLibelle.flat())].filter(g => !principaux.includes(g))
  const articulations = principaux.length ? [] : articulationsDepuisTexte(joints)
  return { principaux, secondaires, articulations }
}

export function aUneVignette(groupes) {
  return groupes.principaux.length > 0 || groupes.articulations.length > 0
}

export default function VignetteMuscles({ groupes, taille = 48 }) {
  return <VignetteSilhouette {...groupes} taille={taille} />
}
