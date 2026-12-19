import { Resend } from 'resend'

const FROM = process.env.RESEND_FROM_EMAIL || 'OSTRYK <onboarding@resend.dev>'

// Instancié à l'appel plutôt qu'au chargement du module : le SDK Resend lève une exception dès
// `new Resend(undefined)`, ce qui ferait planter TOUT le build (pas juste l'envoi de mail) si la
// clé n'est pas configurée dans l'environnement (ex: build Vercel sans RESEND_API_KEY).
let resend = null
function getResend() {
  if (!resend && process.env.RESEND_API_KEY) resend = new Resend(process.env.RESEND_API_KEY)
  return resend
}

// Ne fait jamais échouer le flux appelant : un envoi de mail raté (quota, domaine non
// vérifié côté Resend, etc.) ne doit pas empêcher une inscription ou une attribution.
export async function sendEmail({ to, subject, html }) {
  const client = getResend()
  if (!client) { console.error('sendEmail: RESEND_API_KEY manquante, mail non envoyé.'); return }
  try {
    const { error } = await client.emails.send({ from: FROM, to, subject, html })
    if (error) console.error('Resend error:', error)
  } catch (err) {
    console.error('Email send failed:', err)
  }
}

// Envoi groupé (un seul appel API pour 100 mails max) : les notifications client partent souvent
// vers plusieurs sportifs d'un coup, et un Promise.all de sendEmail dépasse la limite de débit de
// Resend (des dizaines de 429 relevés dans ses logs en déc. 2026). Même contrat que sendEmail :
// ne lève jamais, renvoie le nombre de mails acceptés par Resend.
export async function sendEmailBatch(messages) {
  const client = getResend()
  if (!client) { console.error('sendEmailBatch: RESEND_API_KEY manquante, mails non envoyés.'); return 0 }
  let acceptes = 0
  for (let i = 0; i < messages.length; i += 100) {
    const lot = messages.slice(i, i + 100).map(m => ({ from: FROM, ...m }))
    try {
      const { error } = await client.batch.send(lot)
      if (error) console.error('Resend batch error:', error)
      else acceptes += lot.length
    } catch (err) {
      console.error('Email batch send failed:', err)
    }
  }
  return acceptes
}
