'use client'

import { Target } from '@phosphor-icons/react'
import { MUSCLE_GROUPS } from './MuscleAnatomyDiagram'
import Silhouette from './Silhouette'

export default function FocusBodyDiagram({ groups = [], onClose }) {
  const labels = MUSCLE_GROUPS.filter(g => groups.includes(g.key)).map(g => g.label)

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: 'var(--bg)', borderRadius: 20, padding: 20, maxWidth: 380, width: '100%',
        boxShadow: '0 20px 60px rgba(0,0,0,0.4)', maxHeight: '90svh', overflowY: 'auto',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}><Target size={13} /> Focus</div>
          <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>{labels.join(', ') || '—'}</div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 16 }}>
          <Silhouette vue="face" principaux={groups} largeur={150} />
          <Silhouette vue="dos" principaux={groups} largeur={150} />
        </div>

        <button onClick={onClose} style={{
          marginTop: 18, background: 'var(--green)', color: '#fff', border: 'none', borderRadius: 20,
          padding: '12px 0', fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%',
        }}>
          Fermer
        </button>
      </div>
    </div>
  )
}
