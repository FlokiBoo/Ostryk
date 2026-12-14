// Retours utilisateur à la charte (messages, confirmations, saisies) à la place des boîtes
// natives alert/confirm/prompt du navigateur, qui bloquent l'écran, sortent de la DA et
// passent mal dans l'appli native. Appelables de n'importe où, sans hook : le composant
// RetoursUtilisateur (monté dans app/layout.js) s'abonne ici et affiche ce qu'on lui envoie.
// S'il n'est pas monté, on retombe sur les boîtes natives pour ne jamais perdre un message.

let ecouteur = null

export function brancherRetours(fn) {
  ecouteur = fn
  return () => { if (ecouteur === fn) ecouteur = null }
}

const SUCCES = /copié|enregistré|envoyé|créé|ajouté|sauvegardé|mis à jour|✓|✅/i
const ERREUR = /erreur|error|impossible|échec|echec|introuvable|invalide|n'a pas pu|refus/i

// type : 'succes' | 'erreur' | 'info'. Sans type, on le devine d'après le texte.
export function notifier(message, { type } = {}) {
  const texte = message == null ? '' : String(message)
  const t = type || (ERREUR.test(texte) ? 'erreur' : SUCCES.test(texte) ? 'succes' : 'info')
  if (!ecouteur) { window.alert(texte); return }
  ecouteur({ genre: 'toast', texte, type: t })
}

// Promesse résolue à true / false. danger : bouton de validation en rouge (suppressions).
export function confirmer(message, { valider, annuler = 'Annuler', danger } = {}) {
  const texte = String(message)
  // Le bouton reprend le verbe de la question (« Supprimer ce bloc ? » → « Supprimer »).
  const verbe = texte.match(/^(Supprimer|Retirer|Archiver|Refuser|Suspendre|Arrêter|Mettre fin|Terminer|Continuer|Sauvegarder)/)
  valider = valider || (verbe ? verbe[1] : 'Confirmer')
  if (!ecouteur) return Promise.resolve(window.confirm(texte))
  const estDanger = danger ?? /supprimer|retirer|archiver|arrêter|déconnecter|quitter|définitiv/i.test(texte)
  return new Promise(resoudre => ecouteur({ genre: 'confirmer', texte, valider, annuler, danger: estDanger, resoudre }))
}

// Promesse résolue au texte saisi, ou null si annulé (comme window.prompt).
// Second argument : la valeur par défaut (comme window.prompt) ou { defaut, valider }.
export function demander(message, options = {}) {
  const { defaut = '', valider = 'Valider' } = typeof options === 'string' ? { defaut: options } : options
  const texte = String(message)
  if (!ecouteur) return Promise.resolve(window.prompt(texte, defaut))
  return new Promise(resoudre => ecouteur({ genre: 'demander', texte, defaut, valider, resoudre }))
}
