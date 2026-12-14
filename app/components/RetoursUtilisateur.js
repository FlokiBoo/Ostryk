'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle, Info, WarningCircle, X } from '@phosphor-icons/react'
import { brancherRetours } from '@/lib/retours'

const TEINTES = {
  succes: { fond: 'var(--green)', Icone: CheckCircle },
  erreur: { fond: '#8E2A2A', Icone: WarningCircle },
  info: { fond: 'var(--text)', Icone: Info },
}

export default function RetoursUtilisateur() {
  const [toasts, setToasts] = useState([])
  // File d'attente : deux confirmations lancées coup sur coup s'affichent l'une après l'autre.
  const [dialogues, setDialogues] = useState([])
  // Saisie du dialogue « demander » en cours, rattachée à son id (sinon on repart de la valeur par défaut).
  const [saisieBrute, setSaisieBrute] = useState({ id: null, valeur: '' })
  const compteur = useRef(0)

  useEffect(() => brancherRetours((r) => {
    const id = ++compteur.current
    if (r.genre === 'toast') {
      setToasts(t => [...t.slice(-2), { ...r, id }])
      // Les erreurs restent plus longtemps : on a souvent besoin de les relire.
      setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), r.type === 'erreur' ? 7000 : 3500)
    } else {
      setDialogues(d => [...d, { ...r, id }])
    }
  }), [])

  const courant = dialogues[0]
  const saisie = courant && saisieBrute.id === courant.id ? saisieBrute.valeur : (courant?.defaut || '')

  const fermer = (valeur) => {
    if (!courant) return
    courant.resoudre(valeur)
    setDialogues(d => d.slice(1))
  }
  const ok = () => fermer(courant.genre === 'demander' ? saisie : true)
  const non = () => fermer(courant.genre === 'demander' ? null : false)

  useEffect(() => {
    if (!courant) return
    const touche = (e) => { if (e.key === 'Escape') non() }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  })

  return (
    <>
      {toasts.length ? (
        <div aria-live="polite" style={{
          position: 'fixed', left: 0, right: 0, bottom: 'calc(20px + env(safe-area-inset-bottom))', zIndex: 2000,
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '0 16px', pointerEvents: 'none',
        }}>
          {toasts.map(t => {
            const { fond, Icone } = TEINTES[t.type] || TEINTES.info
            return (
              <div key={t.id} role={t.type === 'erreur' ? 'alert' : 'status'} style={{
                pointerEvents: 'auto', display: 'flex', alignItems: 'flex-start', gap: 10, maxWidth: 480, width: 'fit-content',
                background: fond, color: '#fff', padding: '11px 12px 11px 14px', borderRadius: 'var(--rl)',
                boxShadow: '0 6px 24px rgba(0,0,0,0.22)', fontSize: 14, fontWeight: 600, lineHeight: 1.4,
              }}>
                <span style={{ display: 'flex', flexShrink: 0, marginTop: 1 }}><Icone size={18} weight="fill" /></span>
                <span style={{ flex: 1, whiteSpace: 'pre-line' }}>{t.texte}</span>
                <button type="button" aria-label="Fermer" onClick={() => setToasts(x => x.filter(y => y.id !== t.id))} style={{
                  display: 'flex', background: 'none', border: 'none', color: 'inherit', opacity: 0.8, cursor: 'pointer', padding: 2, flexShrink: 0,
                }}><X size={16} /></button>
              </div>
            )
          })}
        </div>
      ) : null}

      {courant ? (
        <div onClick={non} style={{
          position: 'fixed', inset: 0, zIndex: 2100, background: 'rgba(0,0,0,0.45)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        }}>
          <form role="alertdialog" aria-modal="true" aria-label={courant.texte}
            onClick={e => e.stopPropagation()}
            onSubmit={e => { e.preventDefault(); ok() }}
            style={{
              width: '100%', maxWidth: 420, background: 'var(--bg)', borderRadius: 14, padding: 20,
              boxShadow: '0 20px 60px rgba(0,0,0,0.25)', boxSizing: 'border-box',
            }}>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: 'var(--text)', whiteSpace: 'pre-line' }}>{courant.texte}</p>
            {courant.genre === 'demander' ? (
              <input autoFocus value={saisie} onChange={e => setSaisieBrute({ id: courant.id, valeur: e.target.value })} aria-label={courant.texte} style={{
                width: '100%', boxSizing: 'border-box', marginTop: 14, height: 44, padding: '0 12px', fontSize: 16, fontFamily: 'inherit',
                border: '1px solid var(--border2)', borderRadius: 'var(--r)', background: 'var(--bg2)', color: 'var(--text)', outline: 'none',
              }} />
            ) : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
              <button type="button" onClick={non} style={{
                minHeight: 42, padding: '0 16px', borderRadius: 'var(--r)', border: '1px solid var(--border2)', background: 'transparent',
                color: 'var(--text)', fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
              }}>{courant.genre === 'demander' ? 'Annuler' : courant.annuler}</button>
              <button type="submit" autoFocus={courant.genre !== 'demander'} style={{
                minHeight: 42, padding: '0 16px', borderRadius: 'var(--r)', border: 'none',
                background: courant.danger ? '#8E2A2A' : 'var(--bordeaux)', color: '#fff',
                fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
              }}>{courant.valider}</button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  )
}
