'use client'

import { createContext, useContext } from 'react'

// Silhouette anatomique : un corps ivoire (face ou dos) sur lequel on superpose un calque terracotta
// par groupe musculaire (public/anatomie/*.webp). Les secondaires sont le même calque, atténué.
// Dessin de base : js-rich-body-highlighter (licence MIT), recoloré à la charte.
// Corps affiché : femme si le profil du sportif l'indique (athletes.sex = 'F'), sinon homme.
export const CorpsFemme = createContext(false)

export const TERRACOTTA = '#C45E3A'
export const TERRACOTTA_PALE = '#E2A484'

const LARGEUR = 462
const HAUTEUR = 900

// Groupe musculaire (clés de MUSCLE_GROUPS) → calques, et cadrage où il se voit le mieux en vignette.
// Le psoas est profond, donc invisible en surface : on montre les fléchisseurs de hanche superficiels.
const CALQUES = {
  cou: { face: ['cou'], vue: 'face', cadre: 'cou' },
  'deltoïde-antérieur': { face: ['deltoide-anterieur'], vue: 'face', cadre: 'tronc' },
  'deltoïde-latéral': { face: ['deltoide-anterieur'], dos: ['deltoide-posterieur'], vue: 'face', cadre: 'tronc' },
  'deltoïde-postérieur': { dos: ['deltoide-posterieur'], vue: 'dos', cadre: 'tronc' },
  pectoraux: { face: ['pectoraux'], vue: 'face', cadre: 'tronc' },
  'grand dorsal': { dos: ['grand-dorsal'], vue: 'dos', cadre: 'tronc' },
  trapèzes: { face: ['trapezes'], dos: ['trapezes'], vue: 'dos', cadre: 'tronc' },
  biceps: { face: ['biceps'], vue: 'face', cadre: 'bras' },
  triceps: { dos: ['triceps'], vue: 'dos', cadre: 'bras' },
  'avant-bras': { face: ['avant-bras'], dos: ['avant-bras'], vue: 'face', cadre: 'bras' },
  abdominaux: { face: ['abdominaux'], vue: 'face', cadre: 'tronc' },
  obliques: { face: ['obliques'], dos: ['obliques'], vue: 'face', cadre: 'tronc' },
  lombaires: { dos: ['lombaires'], vue: 'dos', cadre: 'tronc' },
  psoas: { face: ['psoas'], vue: 'face', cadre: 'bassin' },
  fessiers: { dos: ['fessiers'], vue: 'dos', cadre: 'bassin' },
  quadriceps: { face: ['quadriceps'], vue: 'face', cadre: 'cuisses' },
  adducteurs: { face: ['adducteurs'], dos: ['adducteurs'], vue: 'face', cadre: 'cuisses' },
  'ischio-jambiers': { dos: ['ischio-jambiers'], vue: 'dos', cadre: 'cuisses' },
  mollets: { face: ['mollets'], dos: ['mollets'], vue: 'dos', cadre: 'jambes' },
  tibial: { face: ['tibial'], vue: 'face', cadre: 'jambes' },
  pieds: { points: ['pieds'], vue: 'face', cadre: 'jambes' },
}

// Articulations (texte libre de movements.joints) → points à entourer, en % de la silhouette.
const POINTS = {
  cou: { face: [[50, 14]], cadre: 'cou' },
  épaules: { face: [[25, 21], [75, 21]], cadre: 'tronc' },
  coudes: { face: [[15, 37], [85, 37]], cadre: 'bras' },
  poignets: { face: [[8, 49], [92, 49]], cadre: 'bras' },
  mains: { face: [[6, 54], [94, 54]], cadre: 'bras' },
  'colonne vertébrale': { dos: [[50, 20], [50, 29], [50, 38]], cadre: 'tronc' },
  hanches: { face: [[35, 48], [65, 48]], cadre: 'bassin' },
  genoux: { face: [[34, 70], [66, 70]], cadre: 'genoux' },
  chevilles: { face: [[34, 91], [66, 91]], cadre: 'jambes' },
  pieds: { face: [[32, 96], [68, 96]], cadre: 'jambes' },
}

// Cadrages carrés des vignettes : zoom (1 = toute la largeur du corps) et haut du cadre en % de la hauteur.
const CADRES = {
  cou: { zoom: 1.7, haut: 2 },
  bras: { zoom: 1.05, haut: 7 },
  tronc: { zoom: 1.3, haut: 12 },
  bassin: { zoom: 1.55, haut: 34 },
  cuisses: { zoom: 1.6, haut: 41 },
  genoux: { zoom: 1.6, haut: 54 },
  jambes: { zoom: 1.6, haut: 67 },
}

// Mêmes repères sur le corps de femme : épaules plus étroites, bras plus écartés du tronc.
const POINTS_FEMME = {
  cou: { face: [[50, 14]] },
  épaules: { face: [[31, 23], [69, 23]] },
  coudes: { face: [[31, 37], [69, 37]] },
  poignets: { face: [[18, 49], [82, 49]] },
  mains: { face: [[14, 54], [86, 54]] },
  'colonne vertébrale': { dos: [[50, 24], [50, 32], [50, 39]] },
  hanches: { face: [[36, 48], [64, 48]] },
  genoux: { face: [[38, 69], [62, 69]] },
  chevilles: { face: [[37, 90], [63, 90]] },
  pieds: { face: [[36, 95], [64, 95]] },
}

const cleArticulation = (a) => a.trim().toLowerCase().replace(/-/g, ' ')

export function articulationsDepuisTexte(texte) {
  return (texte || '').split(',').map(cleArticulation).filter(a => POINTS[a])
}

const image = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }

export default function Silhouette({ vue = 'face', principaux = [], secondaires = [], articulations = [], largeur = 130 }) {
  const femme = useContext(CorpsFemme)
  const dossier = femme ? '/anatomie/femme' : '/anatomie'
  const points = femme ? POINTS_FEMME : POINTS
  const calques = (groupes) => [...new Set(groupes.flatMap(g => CALQUES[g]?.[vue] || []))]
  const forts = calques(principaux)
  const pales = calques(secondaires).filter(c => !forts.includes(c))
  const cercles = [
    ...articulations,
    ...[...principaux, ...secondaires].flatMap(g => CALQUES[g]?.points || []),
  ].flatMap(a => points[a]?.[vue] || [])
  return (
    <span aria-hidden="true" style={{ position: 'relative', display: 'block', width: largeur, height: largeur * HAUTEUR / LARGEUR, flex: 'none' }}>
      {/* eslint-disable @next/next/no-img-element -- calques superposés déjà compressés, next/image n'apporte rien */}
      <img src={`${dossier}/${vue}-corps.webp`} alt="" style={image} />
      {pales.map(c => <img key={c} src={`${dossier}/${vue}-${c}.webp`} alt="" style={{ ...image, opacity: 0.45 }} />)}
      {forts.map(c => <img key={c} src={`${dossier}/${vue}-${c}.webp`} alt="" style={image} />)}
      {/* eslint-enable @next/next/no-img-element */}
      {cercles.map(([x, y]) => (
        <span key={`${x}-${y}`} style={{
          position: 'absolute', left: `${x}%`, top: `${y}%`, width: '15%', aspectRatio: '1', transform: 'translate(-50%, -50%)',
          borderRadius: '50%', background: `${TERRACOTTA}B3`, border: `1px solid ${TERRACOTTA}`, boxSizing: 'border-box',
        }} />
      ))}
    </span>
  )
}

// Vignette carrée : zoom sur la zone du corps où se trouve le muscle principal, sinon les muscles
// sont illisibles à 48 px.
export function VignetteSilhouette({ principaux = [], secondaires = [], articulations = [], taille = 48 }) {
  const repere = CALQUES[principaux[0]] || CALQUES[secondaires[0]]
  const point = POINTS[articulations[0]]
  const vue = repere ? repere.vue : point?.dos ? 'dos' : 'face'
  const cadre = CADRES[repere ? repere.cadre : point?.cadre]
  if (!cadre) return null
  const largeur = taille * cadre.zoom
  return (
    <span style={{ display: 'block', position: 'relative', width: taille, height: taille, overflow: 'hidden', borderRadius: 7 }}>
      <span style={{ position: 'absolute', left: (taille - largeur) / 2, top: -largeur * HAUTEUR / LARGEUR * cadre.haut / 100 }}>
        <Silhouette vue={vue} principaux={principaux} secondaires={secondaires} articulations={articulations} largeur={largeur} />
      </span>
    </span>
  )
}
