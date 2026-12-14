'use client'

import { useState, useEffect, useRef } from 'react'
import { Lightbulb, PencilSimple, Eye, EyeSlash, CaretUp, CaretDown, XCircle } from '@phosphor-icons/react'
import { supabase } from '@/lib/supabase'
import AthletesSidebar from '@/app/components/AthletesSidebar'
import MuscleAnatomyDiagram from '@/app/components/MuscleAnatomyDiagram'
import { SortableGroup, SortableItem, DragHandle } from '@/app/components/SortableItem'
import { notifier, confirmer } from '@/lib/retours'

function emptyForm() {
  return { title: '', content: '', diagram: false }
}

export default function TipsPage() {
  const [tips, setTips] = useState([])
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(emptyForm())
  const [showCreate, setShowCreate] = useState(false)
  const [newForm, setNewForm] = useState(emptyForm())
  const [saving, setSaving] = useState(false)
  const [userId, setUserId] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [hiddenIds, setHiddenIds] = useState(new Set())
  const titleRef = useRef(null)
  const reorderSaveTimer = useRef(null)

  async function loadUser() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setUserId(user.id)
    const { data: coach } = await supabase.from('coaches').select('is_admin').eq('id', user.id).single()
    setIsAdmin(!!coach?.is_admin)
  }

  async function loadHidden() {
    const { data } = await supabase.from('coach_hidden_content').select('content_id').eq('content_type', 'tip')
    setHiddenIds(new Set((data || []).map(r => r.content_id)))
  }

  async function toggleHidden(tipId, hidden) {
    if (hidden) {
      await supabase.from('coach_hidden_content').delete().eq('content_type', 'tip').eq('content_id', tipId)
      setHiddenIds(prev => { const next = new Set(prev); next.delete(tipId); return next })
    } else {
      await supabase.from('coach_hidden_content').insert({ coach_id: userId, content_type: 'tip', content_id: tipId })
      setHiddenIds(prev => new Set(prev).add(tipId))
    }
  }

  async function load() {
    const { data } = await supabase.from('tips').select('*').order('order_index')
    setTips(data || [])
  }

  useEffect(() => { Promise.resolve().then(() => { loadUser(); load(); loadHidden() }) }, [])
  useEffect(() => { if (showCreate) titleRef.current?.focus() }, [showCreate])

  async function create() {
    if (!newForm.title.trim()) return
    setSaving(true)
    const { data, error } = await supabase.from('tips').insert({
      title: newForm.title.trim(),
      content: newForm.content.trim() || null,
      order_index: tips.length,
      diagram: newForm.diagram ? 'muscle_anatomy' : null,
      coach_id: isAdmin ? null : userId,
    }).select().single()
    if (error) { notifier('Erreur : ' + error.message); setSaving(false); return }
    setTips(prev => [...prev, data])
    setNewForm(emptyForm())
    setShowCreate(false)
    setSaving(false)
  }

  function startEdit(t) {
    setEditingId(t.id)
    setEditForm({ title: t.title, content: t.content || '', diagram: t.diagram === 'muscle_anatomy' })
  }

  async function saveEdit() {
    if (!editForm.title.trim()) return
    setSaving(true)
    const diagram = editForm.diagram ? 'muscle_anatomy' : null
    const { error } = await supabase.from('tips').update({
      title: editForm.title.trim(),
      content: editForm.content.trim() || null,
      diagram,
    }).eq('id', editingId)
    if (error) { notifier('Erreur : ' + error.message); setSaving(false); return }
    setTips(prev => prev.map(t => t.id === editingId ? { ...t, title: editForm.title.trim(), content: editForm.content.trim() || null, diagram } : t))
    setEditingId(null)
    setSaving(false)
  }

  async function remove(id) {
    if (!(await confirmer('Supprimer ce tip ?'))) return
    await supabase.from('tips').delete().eq('id', id)
    setTips(prev => prev.filter(t => t.id !== id))
  }

  // Retrouve l'index courant depuis `prev` (pas depuis un `idx` figé par l'appelant) : un
  // glisser-déposer sur plusieurs crans appelle cette fonction plusieurs fois d'affilée avant le
  // prochain rendu, donc tout index calculé en dehors de ce setState reste périmé aux appels
  // suivants — le tip revenait alors à sa position de départ sur les déplacements de plusieurs rangs.
  function move(id, dir) {
    setTips(prev => {
      const idx = prev.findIndex(t => t.id === id)
      if (idx === -1) return prev
      const swapIdx = idx + dir
      if (swapIdx < 0 || swapIdx >= prev.length) return prev
      const next = [...prev]
      ;[next[idx], next[swapIdx]] = [next[swapIdx], next[idx]]
      // Un glisser-déposer sur plusieurs crans déclenche cette fonction en rafale : sauvegarder
      // à chaque cran envoie des requêtes concurrentes qui peuvent s'entremêler et corrompre
      // l'ordre en base. On attend donc la fin de la rafale (debounce) pour sauvegarder l'ordre
      // complet final en une seule passe, cohérente par construction. (Une requête Supabase
      // construite sans être attendue, ni .then(), n'est de toute façon jamais réellement envoyée.)
      clearTimeout(reorderSaveTimer.current)
      reorderSaveTimer.current = setTimeout(() => {
        next.forEach((t, i) => {
          supabase.from('tips').update({ order_index: i }).eq('id', t.id).then(() => {})
        })
      }, 300)
      return next
    })
  }

  return (
    <div className="coach-layout" style={{ background: 'var(--bg2)' }}>
      <AthletesSidebar athleteId={null} />
      <div className="coach-main">
        <div style={{
          padding: '20px 16px 14px', background: 'var(--bg)',
          borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', gap: 12,
          position: 'sticky', top: 0, zIndex: 10
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'var(--font-title)', color: 'var(--title)', fontSize: 21, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}><Lightbulb size={19} /> Conseils</div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>
              Glossaire visible par tes clients sur chaque exercice
            </div>
          </div>
          <button onClick={() => setShowCreate(v => !v)} style={{
            background: 'var(--bordeaux)', color: '#fff', border: 'none',
            borderRadius: 20, padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer'
          }}>+ Tip</button>
        </div>

        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 640 }}>
          {showCreate && (
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                ref={titleRef}
                placeholder="Titre (ex: Tempo, Choix de la charge, Respiration…)"
                value={newForm.title}
                onChange={e => setNewForm(f => ({ ...f, title: e.target.value }))}
                style={{ padding: '10px 12px', border: '1px solid var(--border2)', borderRadius: 'var(--r)', fontSize: 14, outline: 'none', background: 'var(--bg2)' }}
              />
              <textarea
                placeholder="Explication…"
                value={newForm.content}
                onChange={e => setNewForm(f => ({ ...f, content: e.target.value }))}
                rows={4}
                style={{ padding: '10px 12px', border: '1px solid var(--border2)', borderRadius: 'var(--r)', fontSize: 14, outline: 'none', background: 'var(--bg2)', resize: 'vertical', fontFamily: 'inherit' }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text2)', cursor: 'pointer' }}>
                <input type="checkbox" checked={newForm.diagram} onChange={e => setNewForm(f => ({ ...f, diagram: e.target.checked }))}
                  style={{ accentColor: 'var(--green)', width: 16, height: 16 }} />
                Inclure le schéma musculaire (avant/arrière + légende)
              </label>
              <button onClick={create} disabled={saving} style={{
                background: 'var(--green)', color: '#fff', border: 'none',
                borderRadius: 'var(--r)', padding: '10px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer'
              }}>{saving ? '…' : 'Créer'}</button>
            </div>
          )}

          {!tips.length && !showCreate ? (
            <div style={{ textAlign: 'center', color: 'var(--text3)', padding: '60px 20px', border: '1px dashed var(--border2)', borderRadius: 'var(--rl)', background: 'var(--bg)' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><Lightbulb size={36} /></div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Aucun tip</div>
              <div style={{ fontSize: 13 }}>Clique sur « + Tip » pour commencer</div>
            </div>
          ) : (
            <SortableGroup ids={tips.map(t => t.id)} onReorder={(id, dir) => move(id, dir)}>
            {tips.map((t, idx) => (
              <SortableItem key={t.id} id={t.id}>{(dragProps) => (
              <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14 }}>
                {editingId === t.id ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                      value={editForm.title}
                      onChange={e => setEditForm(f => ({ ...f, title: e.target.value }))}
                      style={{ padding: '10px 12px', border: '1px solid var(--border2)', borderRadius: 'var(--r)', fontSize: 14, outline: 'none', background: 'var(--bg2)' }}
                    />
                    <textarea
                      value={editForm.content}
                      onChange={e => setEditForm(f => ({ ...f, content: e.target.value }))}
                      rows={4}
                      style={{ padding: '10px 12px', border: '1px solid var(--border2)', borderRadius: 'var(--r)', fontSize: 14, outline: 'none', background: 'var(--bg2)', resize: 'vertical', fontFamily: 'inherit' }}
                    />
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text2)', cursor: 'pointer' }}>
                      <input type="checkbox" checked={editForm.diagram} onChange={e => setEditForm(f => ({ ...f, diagram: e.target.checked }))}
                        style={{ accentColor: 'var(--green)', width: 16, height: 16 }} />
                      Inclure le schéma musculaire (avant/arrière + légende)
                    </label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={saveEdit} disabled={saving} style={{
                        background: 'var(--green)', color: '#fff', border: 'none',
                        borderRadius: 'var(--r)', padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer'
                      }}>{saving ? '…' : 'Sauvegarder'}</button>
                      <button onClick={() => setEditingId(null)} style={{
                        background: 'var(--bg2)', border: '1px solid var(--border2)', color: 'var(--text2)',
                        borderRadius: 'var(--r)', padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer'
                      }}>Annuler</button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                      <DragHandle dragProps={dragProps} color="var(--green)" icon />
                      <button onClick={() => move(t.id, -1)} disabled={idx === 0}
                        style={{ background: 'none', border: '1px solid var(--border2)', borderRadius: 4, padding: '2px 6px', display: 'flex', color: idx === 0 ? 'var(--border2)' : 'var(--green)', cursor: idx === 0 ? 'default' : 'pointer' }}><CaretUp size={11} weight="light" /></button>
                      <button onClick={() => move(t.id, 1)} disabled={idx === tips.length - 1}
                        style={{ background: 'none', border: '1px solid var(--border2)', borderRadius: 4, padding: '2px 6px', display: 'flex', color: idx === tips.length - 1 ? 'var(--border2)' : 'var(--green)', cursor: idx === tips.length - 1 ? 'default' : 'pointer' }}><CaretDown size={11} weight="light" /></button>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: 'var(--font-title)', fontWeight: 700, fontSize: 15, marginBottom: (t.content || t.diagram) ? 4 : 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {t.title}
                        {t.coach_id === userId && (
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--green)', background: 'var(--green-light)', borderRadius: 20, padding: '2px 8px', flexShrink: 0, fontFamily: 'var(--font-ui)' }}>Perso</span>
                        )}
                        {t.coach_id === null && hiddenIds.has(t.id) && (
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', background: 'var(--bg2)', borderRadius: 20, padding: '2px 8px', flexShrink: 0, fontFamily: 'var(--font-ui)' }}>Masqué</span>
                        )}
                      </div>
                      {t.content && <div style={{ fontSize: 13, color: '#5A5348', lineHeight: 1.6, whiteSpace: 'pre-wrap', marginBottom: t.diagram ? 10 : 0 }}>{t.content}</div>}
                      {t.diagram === 'muscle_anatomy' && <MuscleAnatomyDiagram />}
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      {(isAdmin || t.coach_id === userId) ? (
                        <>
                          <button onClick={() => startEdit(t)} style={{ background: 'none', border: '1px solid var(--border2)', borderRadius: 'var(--r)', padding: '6px 10px', display: 'flex', color: 'var(--green)', cursor: 'pointer' }}><PencilSimple size={12} weight="light" /></button>
                          <button onClick={() => remove(t.id)} style={{ background: 'none', border: 'none', color: 'var(--bordeaux)', display: 'flex', cursor: 'pointer', padding: '0 4px' }}><XCircle size={16} /></button>
                        </>
                      ) : (
                        <button onClick={() => toggleHidden(t.id, hiddenIds.has(t.id))}
                          title={hiddenIds.has(t.id) ? 'Afficher à mes clients' : 'Masquer à mes clients'}
                          style={{ background: 'none', border: '1px solid var(--border2)', borderRadius: 'var(--r)', padding: '6px 10px', display: 'flex', color: 'var(--text2)', cursor: 'pointer' }}>
                          {hiddenIds.has(t.id) ? <EyeSlash size={12} /> : <Eye size={12} />}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              )}</SortableItem>
            ))}
            </SortableGroup>
          )}
        </div>
      </div>
    </div>
  )
}
