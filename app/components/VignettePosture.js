import { dessinPosture, postureDuMouvement } from '@/lib/postures'
import VignetteMuscles from '@/app/components/VignetteMuscles'

const COULEURS = { gris: '#BDBDBD', grisLoin: '#DADADA', rouge: '#E0352B', decor: '#8A8A8A', decorPlein: '#8A8A8A' }

// Pictogramme du mouvement dans sa posture (lib/postures.js). Sans posture reconnue, on retombe sur
// la silhouette face/dos ; sans muscles non plus, rien.
export function aUneVignette(nom, groupes) {
  return !!postureDuMouvement(nom) || groupes.length > 0
}

export default function VignettePosture({ nom, groupes, taille = 48 }) {
  const posture = postureDuMouvement(nom)
  if (!posture) return groupes.length ? <VignetteMuscles groupes={groupes} hauteur={taille - 4} /> : null
  return (
    <svg viewBox="0 0 100 100" width={taille} height={taille} style={{ display: 'block' }} aria-hidden="true">
      {dessinPosture(posture, groupes).map((f, i) => {
        if (f.t === 'ligne') return <line key={i} x1={f.a[0]} y1={f.a[1]} x2={f.b[0]} y2={f.b[1]} stroke={COULEURS[f.c]} strokeWidth={f.w} strokeLinecap="round" />
        if (f.t === 'cercle') return <circle key={i} cx={f.o[0]} cy={f.o[1]} r={f.r} fill={f.w ? 'none' : COULEURS[f.c]} stroke={COULEURS[f.c]} strokeWidth={f.w} />
        return <circle key={i} cx={f.o[0]} cy={f.o[1]} r={f.r} fill={COULEURS[f.c]} />
      })}
    </svg>
  )
}
