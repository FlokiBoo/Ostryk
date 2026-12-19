// Textes des notifications envoyées aux sportifs (mail, push, cloche). Partagés entre la route
// /api/notify/client et la fenêtre de choix côté coach, pour que l'aperçu affiché soit exactement
// ce que le client reçoit.

export const KINDS = ['program', 'session', 'program_updated', 'program_available']

export function texteNotification(kind, title) {
  const t = (title || '').trim() || 'Programme'
  switch (kind) {
    case 'session':
      return { sujet: `Nouvelle séance : ${t}`, titre: 'Nouvelle séance', corps: `Ta séance « ${t} » est en ligne.` }
    case 'program_updated':
      return { sujet: `Programme mis à jour : ${t}`, titre: 'Programme mis à jour', corps: `Ton programme « ${t} » a été mis à jour.` }
    case 'program_available':
      return { sujet: 'Nouveau programme en ligne !', titre: 'Nouveau programme disponible', corps: `Le programme « ${t} » est disponible dans ton espace.` }
    default:
      return { sujet: `Nouveau programme : ${t}`, titre: 'Nouveau programme', corps: `Ton programme « ${t} » est en ligne.` }
  }
}

function echapper(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

// Les clients n'ont pas à répondre (choix de Maxime) : pas de reply-to, mention explicite et
// signature « Max » en pied de chaque mail.
export function htmlNotification({ prenom, corps, lien, complement }) {
  return `<p>Bonjour ${echapper(prenom)},</p>`
    + `<p>${echapper(corps)}</p>`
    + (complement ? `<p>${echapper(complement).replace(/\n/g, '<br/>')}</p>` : '')
    + `<p><a href="${echapper(lien)}">Ouvrir mon espace OSTRYK</a></p>`
    + `<p style="color:#888;font-size:12px">Merci de ne pas répondre à ce mail.</p>`
    + `<p>Max</p>`
}

// Ouvre la fenêtre de choix (NotifierClientsModal, montée une fois dans le layout) depuis n'importe
// quel écran coach, y compris depuis une fonction hors composant (copie de cycle de groupe). Rien ne
// part tant que le coach n'a pas cliqué sur « Envoyer ».
export function demanderNotification({ athleteIds, tous = false, kind, title, programId }) {
  if (typeof window === 'undefined') return
  if (!tous && !athleteIds?.length) return
  window.dispatchEvent(new CustomEvent('ostryk:notifier-clients', { detail: { athleteIds: athleteIds || [], tous, kind, title, programId } }))
}
