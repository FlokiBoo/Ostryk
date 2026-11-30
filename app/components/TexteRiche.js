import { segmentsGras } from '@/lib/sectionsTexte'

// Consigne d'exercice : **gras** (format de lib/sectionsTexte.js) et liens http(s) cliquables.
const LIEN = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g

function avecLiens(texte, cle, couleurLien) {
  return texte.split(LIEN).map((morceau, i) => (i % 2 === 1
    ? <a key={`${cle}-${i}`} href={morceau} target="_blank" rel="noopener noreferrer" style={{ color: couleurLien, textDecoration: 'underline', wordBreak: 'break-all' }}>{morceau}</a>
    : morceau))
}

export default function TexteRiche({ texte, couleurLien = 'inherit' }) {
  return (
    <>
      {segmentsGras(texte).map((s, i) => (s.gras
        ? <strong key={i} style={{ fontWeight: 700 }}>{avecLiens(s.texte, i, couleurLien)}</strong>
        : <span key={i}>{avecLiens(s.texte, i, couleurLien)}</span>))}
    </>
  )
}
