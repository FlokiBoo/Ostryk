'use client'

import { useEffect, useState } from 'react'
import { texteNotification } from '@/lib/notificationsClient'

// Fenêtre « Prévenir les clients ? », ouverte par demanderNotification() après une attribution,
// une mise en visible, une synchro de modèle ou une mise en sélection libre. Remplace les mails
// automatiques : rien ne part sans clic du coach, et il choisit mail et/ou push client par client.
// Montée une seule fois dans le layout ; les demandes qui arrivent pendant qu'elle est ouverte
// attendent leur tour.
export default function NotifierClientsModal() {
  const [file, setFile] = useState([])
  const demande = file[0] || null
  const [recipients, setRecipients] = useState(null)
  const [choix, setChoix] = useState({}) // id → { inclus, email, push }
  const [envoi, setEnvoi] = useState(false)
  const [resultat, setResultat] = useState(null)
  const [erreur, setErreur] = useState(null)

  useEffect(() => {
    const onDemande = (e) => setFile(prev => [...prev, e.detail])
    window.addEventListener('ostryk:notifier-clients', onDemande)
    return () => window.removeEventListener('ostryk:notifier-clients', onDemande)
  }, [])

  useEffect(() => {
    if (!demande) return
    let annule = false
    const qs = demande.tous ? 'tous=1' : `ids=${encodeURIComponent(demande.athleteIds.join(','))}`
    fetch(`/api/notify/client/recipients?${qs}`)
      .then(r => r.ok ? r.json() : Promise.reject(new Error('Chargement impossible')))
      .then(({ recipients: liste }) => {
        if (annule) return
        setRecipients(liste || [])
        // Défaut validé par Maxime : push si le client a l'app, sinon mail. Pour une mise en
        // sélection libre (qui vise potentiellement tout le monde), personne n'est coché d'office.
        setChoix(Object.fromEntries((liste || []).map(r => [r.id, {
          inclus: demande.kind !== 'program_available',
          push: r.hasPush,
          email: !r.hasPush && r.hasEmail,
        }])))
      })
      .catch(err => { if (!annule) { setRecipients([]); setErreur(err.message) } })
    return () => { annule = true }
  }, [demande])

  if (!demande) return null

  // Remise à zéro ici plutôt que dans l'effet de chargement : la demande suivante de la file
  // repart d'un état vierge (« Chargement… ») dès son affichage.
  const fermer = () => {
    setRecipients(null); setResultat(null); setErreur(null); setChoix({})
    setFile(prev => prev.slice(1))
  }
  const maj = (id, champ) => setChoix(prev => ({ ...prev, [id]: { ...prev[id], [champ]: !prev[id][champ] } }))
  const { sujet, corps } = texteNotification(demande.kind, demande.title)
  const selection = (recipients || []).filter(r => choix[r.id]?.inclus && (choix[r.id].email || choix[r.id].push))

  const envoyer = async () => {
    setEnvoi(true); setErreur(null)
    try {
      const res = await fetch('/api/notify/client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: demande.kind, title: demande.title, programId: demande.programId,
          destinataires: selection.map(r => ({ id: r.id, email: choix[r.id].email, push: choix[r.id].push })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Envoi impossible')
      setResultat(json.sent)
    } catch (err) {
      setErreur(err.message)
    }
    setEnvoi(false)
  }

  const btn = { border: 'none', borderRadius: 'var(--r)', padding: '11px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }
  const caseCanal = (actif, desactive) => ({ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: desactive ? 'var(--text3)' : actif ? 'var(--green)' : 'var(--text2)', opacity: desactive ? 0.5 : 1, cursor: desactive ? 'default' : 'pointer' })

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: 'var(--bg)', borderRadius: 'var(--rl)', padding: 20, width: '100%', maxWidth: 420, boxShadow: '0 8px 40px rgba(0,0,0,0.2)' }}>
        <div style={{ fontFamily: 'var(--font-title)', color: 'var(--title)', fontWeight: 700, fontSize: 17, marginBottom: 4 }}>Prévenir les clients ?</div>
        <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 12 }}>{demande.title}</div>

        {resultat ? (
          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Notification envoyée</div>
            <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 16 }}>
              {resultat.email} mail{resultat.email > 1 ? 's' : ''} · {resultat.push} push · visible dans la cloche du client
            </div>
            <button onClick={fermer} style={{ ...btn, background: 'var(--green)', color: '#fff', padding: '10px 24px' }}>Fermer</button>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12, color: 'var(--text2)', background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: '10px 12px', marginBottom: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 2 }}>{sujet}</div>
              <div>{corps}</div>
            </div>

            {recipients === null ? (
              <div style={{ fontSize: 13, color: 'var(--text3)', padding: '12px 0' }}>Chargement des clients…</div>
            ) : recipients.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text3)', padding: '12px 0' }}>Aucun client à prévenir.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14, maxHeight: 280, overflowY: 'auto' }}>
                {recipients.map(r => {
                  const c = choix[r.id] || {}
                  return (
                    <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 'var(--r)', border: c.inclus ? '1.5px solid var(--green)' : '1px solid var(--border)', background: c.inclus ? 'var(--green-light)' : 'var(--bg2)' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                        <input type="checkbox" checked={!!c.inclus} onChange={() => maj(r.id, 'inclus')} style={{ accentColor: 'var(--green)', width: 16, height: 16 }} />
                        <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                      </label>
                      <label style={caseCanal(c.email, !r.hasEmail)} title={r.hasEmail ? '' : 'Pas d\'adresse e-mail'}>
                        <input type="checkbox" checked={!!c.email} disabled={!r.hasEmail || !c.inclus} onChange={() => maj(r.id, 'email')} style={{ accentColor: 'var(--green)' }} />
                        Mail
                      </label>
                      <label style={caseCanal(c.push, !r.hasPush)} title={r.hasPush ? '' : 'Pas d\'app installée'}>
                        <input type="checkbox" checked={!!c.push} disabled={!r.hasPush || !c.inclus} onChange={() => maj(r.id, 'push')} style={{ accentColor: 'var(--green)' }} />
                        Push
                      </label>
                    </div>
                  )
                })}
              </div>
            )}

            {erreur && <div style={{ fontSize: 13, color: '#DC2626', marginBottom: 10 }}>{erreur}</div>}

            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={envoyer} disabled={envoi || !selection.length}
                style={{ ...btn, flex: 1, background: selection.length ? 'var(--green)' : 'var(--border)', color: '#fff', cursor: selection.length && !envoi ? 'pointer' : 'default' }}>
                {envoi ? 'Envoi…' : `Envoyer à ${selection.length || '—'} client${selection.length > 1 ? 's' : ''}`}
              </button>
              <button onClick={fermer} disabled={envoi} style={{ ...btn, background: 'var(--bg2)', color: 'var(--text2)', border: '1px solid var(--border)' }}>
                Ne pas notifier
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
