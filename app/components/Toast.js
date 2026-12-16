'use client'

import { useEffect } from 'react'

export default function Toast({ message, show, onDone, position = 'bottom' }) {
  useEffect(() => {
    if (!show) return
    const t = setTimeout(onDone, 2200)
    return () => clearTimeout(t)
  }, [show, onDone])

  if (!show) return null

  return (
    <div style={{
      position: 'fixed', left: '50%', transform: 'translateX(-50%)',
      // 'sousEntete' : sous la barre titre + retour de l'écran de séance (≈ 60 px), que le toast
      // recouvrait en 'top' (test personas, 360×640 et iPhone 13).
      ...(position === 'top' ? { top: 'max(16px, env(safe-area-inset-top))' }
        : position === 'sousEntete' ? { top: 'calc(env(safe-area-inset-top, 0px) + 72px)' }
        : { bottom: 24 }),
      pointerEvents: 'none',
      background: 'var(--green)', color: '#fff', padding: '10px 18px', borderRadius: 999,
      fontSize: 13, fontWeight: 700, boxShadow: '0 4px 20px rgba(0,0,0,0.25)', zIndex: 1000,
      display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
    }}>
      ✓ {message}
    </div>
  )
}
