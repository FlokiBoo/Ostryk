import { FRONT_MUSCLES, BACK_MUSCLES, FRONT_VIEWBOX, BACK_VIEWBOX } from '@/app/data/bodyMap'
import { parseMusclesFromText } from '@/app/components/CelebrationModal'

// Vignette fixe d'un mouvement : silhouette grise de face et de dos, muscles travaillés en rouge.
// Dessinée à partir du schéma anatomique déjà présent dans l'appli (body-muscles, Apache 2.0) :
// pas de banque d'images sous licence. Les GIF animés de Gym visual ont été écartés pour ça.
const GRIS = '#CFCFCF'
const CONTOUR = '#A3A3A3'
const ROUGE = '#E0352B'

// Mêmes sources que musclesDeLaSeance (Seance.js) : groupes « focus » choisis par le coach, puis
// ceux déduits du texte libre `muscles` du mouvement.
export function groupesDuMouvement(muscles, focusGroups) {
  const focus = focusGroups ? focusGroups.split(',').map(g => g.trim()).filter(Boolean) : []
  return [...new Set([...focus, ...parseMusclesFromText(muscles || '')])]
}

function Vue({ liste, viewBox, groupes, hauteur }) {
  return (
    <svg viewBox={viewBox} style={{ height: hauteur, width: 'auto', display: 'block' }} aria-hidden="true">
      {liste.map(m => (
        <path key={m.id} d={m.path} fill={m.group && groupes.includes(m.group) ? ROUGE : GRIS}
          stroke={CONTOUR} strokeWidth="0.15" strokeLinejoin="round" />
      ))}
    </svg>
  )
}

export default function VignetteMuscles({ groupes, hauteur = 44 }) {
  return (
    <span style={{ display: 'flex', gap: 1 }}>
      <Vue liste={FRONT_MUSCLES} viewBox={FRONT_VIEWBOX} groupes={groupes} hauteur={hauteur} />
      <Vue liste={BACK_MUSCLES} viewBox={BACK_VIEWBOX} groupes={groupes} hauteur={hauteur} />
    </span>
  )
}
