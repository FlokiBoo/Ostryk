// Miniatures animées (bonhomme gris, muscles sollicités en rouge) tirées du jeu de données
// github.com/hasaneyldrm/exercises-dataset. Elles ne servent que de vignette : le clic ouvre la
// vidéo YouTube du mouvement, jamais l'animation en grand.
//
// Les GIF ne sont pas copiés dans le dépôt : ils sont © Gym visual, redistribués par ce jeu de
// données avec leur permission, et le dépôt Ostryk est public. On les sert depuis jsDelivr,
// épinglés sur un commit pour qu'une réorganisation du dépôt source ne casse pas les liens.
// L'attribution « © Gym visual » est exigée partout où elles apparaissent.
//
// lib/data/animationsMouvements.json : id du mouvement (table movements) → nom du fichier GIF.
// Table établie à la main (nom anglais du mouvement → exercice le plus proche du jeu de données).
// Une variante (« - A Arm », « - Eccentric »…) reprend l'animation du mouvement de base.
import table from '@/lib/data/animationsMouvements.json'

const SOURCE = 'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@7455efae41b330c265e7cd4b78dfa848e7ce5ebd/videos/'

export const ATTRIBUTION_ANIMATIONS = '© Gym visual — gymvisual.com'

export function urlAnimation(mouvementId) {
  const fichier = mouvementId && table[mouvementId]
  return fichier ? `${SOURCE}${fichier}.gif` : null
}
