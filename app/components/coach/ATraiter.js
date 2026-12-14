'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChatCircle, CheckCircle, Flag } from '@phosphor-icons/react'
import { supabase } from '@/lib/supabase'

/*
  « À traiter » en tête du tableau de bord : une ligne par client, la raison la plus urgente
  d'abord, une action par ligne. Deux règles, choisies par Maxime (ordre = priorité) :
    1. message du client non lu ;
    2. programme terminé, ou à 2 séances ou moins de la fin.
  La règle 2 ne vise que les clients en suivi 1:1 (is_1to1_client) : les autres comptes ont
  souvent de vieux programmes jamais finis, qui noieraient la liste.
  Lecture seule : rien n'est écrit en base ici.
*/

const JOUR = 86400000
const SEANCES_RESTANTES = 2

const RAISONS = {
  message: { rang: 1, Icone: ChatCircle, couleur: 'var(--bordeaux)' },
  programme: { rang: 2, Icone: Flag, couleur: 'var(--green)' },
}

const ouvrirMessages = (athleteId) =>
  window.dispatchEvent(new CustomEvent('open-chat-widget', { detail: { athleteId } }))

async function calculer(clients) {
  const ids = clients.map(a => a.id)
  if (!ids.length) return []
  const [messages, { data: comps }, { data: progs }] = await Promise.all([
    fetch('/api/messages').then(r => r.json()).catch(() => ({})),
    supabase.from('program_completions')
      .select('program_session_id, completed_at, skipped')
      .in('athlete_id', ids).limit(5000),
    supabase.from('programs')
      .select('id, title, athlete_id, program_sessions(id, session_type, program_exercises(id))')
      .in('athlete_id', ids).neq('archived', true),
  ])

  const faites = new Set()
  for (const c of comps || []) if (!c.skipped && c.completed_at) faites.add(c.program_session_id)

  const nonLus = {}
  for (const t of messages.threads || []) if (t.unreadCount > 0) nonLus[t.athleteId] = t

  // Programmes « actifs » : au moins une séance avec des exercices, hors séances récurrentes.
  const programmes = {}
  for (const p of progs || []) {
    const seances = (p.program_sessions || []).filter(s => (s.program_exercises || []).length && s.session_type !== 'recurrent')
    if (!seances.length) continue
    const reste = seances.filter(s => !faites.has(s.id)).length
    ;(programmes[p.athlete_id] ||= []).push({ id: p.id, titre: p.title || 'Programme', reste })
  }

  const lignes = []
  for (const a of clients) {
    const raisons = []
    const nl = nonLus[a.id]
    if (nl) raisons.push({
      type: 'message',
      texte: `${nl.unreadCount} message${nl.unreadCount > 1 ? 's' : ''} non lu${nl.unreadCount > 1 ? 's' : ''}`,
      detail: nl.lastMessage,
      action: { libelle: 'Répondre', onClick: () => ouvrirMessages(a.id) },
    })
    const progsClient = a.is_1to1_client ? programmes[a.id] || [] : []
    const finissant = progsClient.filter(p => p.reste <= SEANCES_RESTANTES).sort((x, y) => x.reste - y.reste)[0]
    if (finissant) raisons.push({
      type: 'programme',
      texte: finissant.reste === 0 ? 'Programme terminé' : `Programme presque fini (${finissant.reste} séance${finissant.reste > 1 ? 's' : ''} à faire)`,
      detail: finissant.titre,
      action: { libelle: 'Préparer la suite', href: `/programs/${a.id}/${finissant.id}` },
    })
    if (!raisons.length) continue
    raisons.sort((x, y) => RAISONS[x.type].rang - RAISONS[y.type].rang)
    lignes.push({ client: a, raisons })
  }
  return lignes.sort((x, y) => RAISONS[x.raisons[0].type].rang - RAISONS[y.raisons[0].type].rang || x.client.name.localeCompare(y.client.name, 'fr'))
}

export default function ATraiter({ athletes }) {
  const [lignes, setLignes] = useState(null)
  const [toutVoir, setToutVoir] = useState(false)

  const clients = athletes.filter(a => !a.is_coach && !a.archived)
  const cle = clients.map(a => a.id).join(',')

  useEffect(() => {
    let actif = true
    calculer(clients).then(l => { if (actif) setLignes(l) })
    return () => { actif = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recalcul quand la liste de clients change, pas à chaque rendu
  }, [cle])

  const visibles = lignes && !toutVoir ? lignes.slice(0, 6) : lignes || []

  return (
    <section aria-label="À traiter" style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontFamily: 'var(--font-title)', fontSize: 17, color: 'var(--bordeaux)', fontWeight: 700 }}>À traiter</h2>
        {lignes?.length ? <span style={{ fontSize: 13, color: 'var(--text3)' }}>{lignes.length} client{lignes.length > 1 ? 's' : ''}</span> : null}
      </div>

      {lignes === null ? (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Chargement…</p>
      ) : lignes.length === 0 ? (
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle size={18} weight="fill" color="var(--green)" /> Rien d&apos;urgent : tous tes clients sont à jour.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
          {visibles.map(({ client, raisons }, i) => {
            const r = raisons[0]
            const { Icone, couleur } = RAISONS[r.type]
            const styleAction = {
              flexShrink: 0, minHeight: 36, padding: '0 14px', borderRadius: 'var(--r)', border: '1px solid var(--border2)',
              background: 'var(--bg)', color: 'var(--text)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', textDecoration: 'none',
            }
            return (
              <li key={client.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                <span style={{ display: 'flex', flexShrink: 0, color: couleur }}><Icone size={20} weight="fill" /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, color: 'var(--text)' }}>
                    <Link href={`/athletes/${client.id}`} style={{ fontWeight: 700, color: 'inherit', textDecoration: 'none' }}>{client.name}</Link>
                    <span style={{ color: 'var(--text2)' }}> · {r.texte}</span>
                  </div>
                  {r.detail || raisons.length > 1 ? (
                    <div style={{ fontSize: 13, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {[r.detail, ...raisons.slice(1).map(x => x.texte)].filter(Boolean).join(' · ')}
                    </div>
                  ) : null}
                </div>
                {r.action.href
                  ? <Link href={r.action.href} style={styleAction}>{r.action.libelle}</Link>
                  : <button type="button" onClick={r.action.onClick} style={styleAction}>{r.action.libelle}</button>}
              </li>
            )
          })}
        </ul>
      )}
      {lignes && lignes.length > 6 ? (
        <button type="button" onClick={() => setToutVoir(v => !v)} style={{
          marginTop: 6, background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontFamily: 'inherit',
          fontSize: 13, fontWeight: 700, color: 'var(--green)',
        }}>{toutVoir ? 'Réduire' : `Voir les ${lignes.length - 6} autres`}</button>
      ) : null}
    </section>
  )
}
