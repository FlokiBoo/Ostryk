'use client'

import { useState } from 'react'
import Link from 'next/link'
import { UploadSimple, Warning } from '@phosphor-icons/react'

const EXEMPLE = `{
  "titre": "Phase 2",
  "semaines": 4,
  "phase": 2,
  "seances": [{
    "semaine": 1,
    "titre": "A1 : Lower",
    "echauffement": "3 tours : #CARs Full Body",
    "blocs": [{
      "tours": 3, "repos": "2min",
      "exercices": [
        { "nom": "Hip Thrust", "reps": "8-12", "tempo": "3112", "consigne": "Focus fessiers" },
        { "nom": "Side Plank", "maintien": true, "consigne": "20-40 s par côté" }
      ]
    }]
  }]
}`

const champ = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid var(--border2)', borderRadius: 'var(--r)', fontSize: 13, outline: 'none', background: 'var(--bg2)', color: 'var(--text)' }
const bouton = { background: 'var(--green)', color: '#fff', border: 'none', borderRadius: 20, padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }

// Panneau « Importer un programme (JSON) » de la page programmes d'un sportif. Le fichier ou le
// texte collé est envoyé tel quel à /api/programs/import, qui valide tout avant d'écrire.
export default function ImportProgramme({ athleteId, programmes, onImporte }) {
  const [texte, setTexte] = useState('')
  const [precedente, setPrecedente] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [retour, setRetour] = useState(null)

  const lireFichier = (f) => {
    if (!f) return
    const r = new FileReader()
    r.onload = () => setTexte(String(r.result || ''))
    r.readAsText(f)
  }

  const importer = async () => {
    setRetour(null)
    let programme
    try { programme = JSON.parse(texte) } catch { setRetour({ erreur: 'JSON invalide : vérifie les virgules et les guillemets.' }); return }
    if (precedente) programme = { ...programme, phase_precedente_id: precedente }
    setEnvoi(true)
    try {
      const res = await fetch('/api/programs/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ athleteId, programme }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setRetour({ erreur: data.error || `Erreur ${res.status}` }); return }
      setRetour({ ok: data })
      setTexte('')
      onImporte?.(data.programId)
    } catch {
      setRetour({ erreur: 'Connexion impossible, rien n’a été importé.' })
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--title)' }}>Importer un programme (JSON)</div>
      <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 }}>
        Une phase complète en une fois : séances, blocs (tours, repos), exercices (reps en fourchette, tempo, consigne).
        Si une donnée est invalide, rien n’est importé. Les noms absents de la bibliothèque sont importés mais listés : sans nom exact, pas de vidéo pour le client.
      </div>
      <input type="file" accept="application/json,.json,.txt" onChange={e => lireFichier(e.target.files?.[0])} style={{ fontSize: 13 }} />
      <textarea value={texte} onChange={e => setTexte(e.target.value)} placeholder={EXEMPLE} rows={12} style={{ ...champ, fontFamily: 'monospace', fontSize: 12 }} />
      {programmes?.length ? (
        <label style={{ fontSize: 13, color: 'var(--text2)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          Phase précédente (facultatif)
          <select value={precedente} onChange={e => setPrecedente(e.target.value)} style={champ}>
            <option value="">Aucune</option>
            {programmes.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
      ) : null}
      <div>
        <button onClick={importer} disabled={!texte.trim() || envoi} style={{ ...bouton, opacity: !texte.trim() || envoi ? 0.6 : 1 }}>
          <UploadSimple size={14} /> {envoi ? 'Import…' : 'Importer'}
        </button>
      </div>
      {retour?.erreur ? (
        <div style={{ color: 'var(--red, #DC2626)', fontSize: 13, display: 'flex', gap: 6, alignItems: 'flex-start' }}><Warning size={15} style={{ flexShrink: 0, marginTop: 1 }} /> {retour.erreur}</div>
      ) : null}
      {retour?.ok ? (
        <div style={{ fontSize: 13, color: 'var(--text)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ color: 'var(--green)', fontWeight: 600 }}>
            {retour.ok.seances} séance{retour.ok.seances > 1 ? 's' : ''} et {retour.ok.exercices} exercice{retour.ok.exercices > 1 ? 's' : ''} importés.{' '}
            <Link href={`/programs/${athleteId}/${retour.ok.programId}`} style={{ color: 'var(--green)' }}>Ouvrir le programme</Link>
          </div>
          {retour.ok.horsBibliotheque?.length ? (
            <div>
              <div style={{ fontWeight: 600 }}>{retour.ok.horsBibliotheque.length} nom{retour.ok.horsBibliotheque.length > 1 ? 's' : ''} absent{retour.ok.horsBibliotheque.length > 1 ? 's' : ''} de la bibliothèque (pas de vidéo) :</div>
              <div style={{ color: 'var(--text2)', fontSize: 12, marginTop: 4 }}>{retour.ok.horsBibliotheque.join(' · ')}</div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
