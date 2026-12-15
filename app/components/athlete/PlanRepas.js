'use client'

import { useEffect, useRef, useState } from 'react'
import { CaretDown, CaretUp, Check, ForkKnife, Minus, Plus, ShoppingCart } from '@phosphor-icons/react'
import { jourLocal } from '@/lib/nutrition'
import { decalerSemaine, joursParCreneau, listeDeCourses, lundiDe, parCreneau } from '@/lib/planRepas'

// Plan « repas au choix » dans l'onglet Nutrition : le client voit les repas proposés par son coach
// pour chaque moment de la journée, choisit combien de jours il mange chacun cette semaine, en déduit
// sa liste de courses, et peut noter un repas mangé en un geste (« J'ai mangé ça »).
// Rien n'est affiché tant que le coach ne lui a pas assigné de plan.

const carte = { background: 'var(--card-white)', borderRadius: 'var(--ostryk-card-radius, 14px)', padding: 16, border: '1px solid var(--border)' }
const bouton = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 'var(--r)', padding: '10px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
const boutonClair = { ...bouton, background: 'var(--bg2)', color: 'var(--text)', border: '1px solid var(--border)' }
const rond = { width: 34, height: 34, borderRadius: 17, border: '1px solid var(--border)', background: 'var(--bg2)', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }
const fmt = v => (v === null || v === undefined ? '—' : Math.round(v))

function libelleSemaine(lundi) {
  const actuelle = lundiDe()
  if (lundi === actuelle) return 'Cette semaine'
  if (lundi === decalerSemaine(actuelle, 1)) return 'Semaine prochaine'
  const [a, m, j] = lundi.split('-').map(Number)
  return `Semaine du ${new Date(a, m - 1, j).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
}

function ListeCourses({ repas, choix, semaine, onFermer }) {
  const cle = `ostryk-courses-${semaine}`
  const [coches, setCoches] = useState(() => {
    try { return JSON.parse(localStorage.getItem(cle) || '{}') } catch { return {} }
  })
  const lignes = listeDeCourses(repas, choix)
  const basculer = id => setCoches(prev => {
    const n = { ...prev, [id]: !prev[id] }
    try { localStorage.setItem(cle, JSON.stringify(n)) } catch { /* stockage plein ou privé : la coche reste en mémoire */ }
    return n
  })
  const texte = lignes.map(l => `- ${l.nom} : ${l.quantite_g} g`).join('\n')
  const partager = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'Liste de courses', text: texte }) } catch { /* annulé */ } return }
    try { await navigator.clipboard.writeText(texte); alert('Liste copiée.') } catch { alert(texte) }
  }
  return (
    <div style={carte}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <ShoppingCart size={18} />
        <span style={{ fontWeight: 800, fontSize: 15, flex: 1 }}>Liste de courses · {libelleSemaine(semaine).toLowerCase()}</span>
        <button onClick={onFermer} style={{ background: 'none', border: 'none', color: 'var(--text3)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>Fermer</button>
      </div>
      {lignes.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text3)' }}>Choisis d&apos;abord combien de jours tu manges chaque repas.</div>
      ) : (
        <>
          {lignes.map(l => (
            <label key={l.cle} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--border)', cursor: 'pointer' }}>
              <input type="checkbox" checked={!!coches[l.cle]} onChange={() => basculer(l.cle)} style={{ width: 18, height: 18 }} />
              <span style={{ flex: 1, fontSize: 14, textDecoration: coches[l.cle] ? 'line-through' : 'none', color: coches[l.cle] ? 'var(--text3)' : 'var(--text)' }}>{l.nom}</span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{l.quantite_g >= 1000 ? `${(l.quantite_g / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} kg` : `${l.quantite_g} g`}</span>
            </label>
          ))}
          <button onClick={partager} style={{ ...boutonClair, width: '100%', marginTop: 10 }}>Envoyer la liste</button>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 8 }}>Quantités en poids tel qu&apos;indiqué dans les repas (cuit ou cru selon l&apos;aliment).</div>
        </>
      )}
    </div>
  )
}

export default function PlanRepas({ token, onMange }) {
  const [semaine, setSemaine] = useState(() => lundiDe())
  const [donnees, setDonnees] = useState(null)
  const [choix, setChoix] = useState({})
  const [ouvert, setOuvert] = useState(false)
  const [courses, setCourses] = useState(false)
  const [etat, setEtat] = useState(null) // 'enregistrement' | 'ok' | message d'erreur
  const [mange, setMange] = useState({}) // repas_id → true après « J'ai mangé ça » aujourd'hui
  const minuteur = useRef(null)

  useEffect(() => {
    let actif = true
    fetch(`/api/athlete-view/${token}/nutrition/plan?semaine=${semaine}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (actif && j) { setDonnees(j); setChoix(j.choix || {}) } })
      .catch(() => {})
    return () => { actif = false }
  }, [token, semaine])

  if (!donnees?.plan) return null

  const creneaux = parCreneau(donnees.repas)
  const parJour = joursParCreneau(donnees.repas, choix)

  const changer = (r, delta) => {
    const actuel = Number(choix[r.id]) || 0
    const total = parJour[r.creneau] || 0
    const n = Math.max(0, Math.min(7, actuel + delta))
    if (delta > 0 && total >= 7) return
    const nouveaux = { ...choix, [r.id]: n }
    setChoix(nouveaux)
    setEtat('enregistrement')
    // Une seule écriture une fois les tapotements terminés, pas une par « + ».
    clearTimeout(minuteur.current)
    minuteur.current = setTimeout(async () => {
      const res = await fetch(`/api/athlete-view/${token}/nutrition/plan`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ semaine, choix: nouveaux }) }).catch(() => null)
      const j = res ? await res.json().catch(() => ({})) : {}
      setEtat(res?.ok ? 'ok' : (j.error || 'Pas de connexion : ton choix n’est pas enregistré.'))
    }, 700)
  }

  const jaiMange = async (r) => {
    const jour = jourLocal()
    const res = await fetch(`/api/athlete-view/${token}/nutrition/plan/manger`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jour, repas_id: r.id }) }).catch(() => null)
    const j = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { alert(j.error || 'Pas de connexion, réessaie.'); return }
    setMange(m => ({ ...m, [r.id]: true }))
    onMange?.(jour, j.entrees || [])
  }

  const actuelle = lundiDe()
  const complet = creneaux.every(c => (parJour[c.key] || 0) === 7)

  return (
    <>
      <div style={carte}>
        <button onClick={() => setOuvert(o => !o)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text)', fontFamily: 'inherit', textAlign: 'left' }}>
          <ForkKnife size={20} />
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontWeight: 800, fontSize: 15 }}>Mon plan : {donnees.plan.name}</span>
            <span style={{ display: 'block', fontSize: 12, color: complet ? 'var(--green)' : 'var(--text3)', marginTop: 2 }}>
              {complet ? `${libelleSemaine(semaine)} : repas choisis` : `${libelleSemaine(semaine)} : choisis tes repas`}
            </span>
          </span>
          {ouvert ? <CaretUp size={18} /> : <CaretDown size={18} />}
        </button>

        {ouvert ? (
          <div style={{ marginTop: 12 }}>
            {donnees.plan.description ? <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.5, whiteSpace: 'pre-line', marginBottom: 12 }}>{donnees.plan.description}</div> : null}
            <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
              {[actuelle, decalerSemaine(actuelle, 1)].map(s => (
                <button key={s} onClick={() => setSemaine(s)} style={{ ...boutonClair, flex: 1, padding: '8px 10px', background: s === semaine ? 'var(--text)' : 'var(--bg2)', color: s === semaine ? 'var(--bg)' : 'var(--text)' }}>{libelleSemaine(s)}</button>
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 12 }}>
              Pour chaque moment de la journée, répartis tes 7 jours entre les repas proposés. Tous se valent : prends ceux qui t&apos;arrangent.
            </div>

            {creneaux.map(c => {
              const total = parJour[c.key] || 0
              return (
                <div key={c.key} style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontWeight: 800, fontSize: 14, flex: 1 }}>{c.label}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: total === 7 ? 'var(--green)' : 'var(--text3)' }}>{total}/7 jours</span>
                  </div>
                  {c.repas.map(r => {
                    const n = Number(choix[r.id]) || 0
                    return (
                      <div key={r.id} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: 12, marginBottom: 8, background: n ? 'var(--bg)' : 'transparent' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 14 }}>{r.nom}</div>
                            <div style={{ fontSize: 12, color: 'var(--text3)' }}>{r.totaux.kcal} kcal · P {r.totaux.proteines} g · G {r.totaux.glucides} g · L {r.totaux.lipides} g</div>
                          </div>
                          <button aria-label={`Un jour de moins pour ${r.nom}`} onClick={() => changer(r, -1)} disabled={n === 0} style={{ ...rond, opacity: n === 0 ? 0.35 : 1 }}><Minus size={14} weight="bold" /></button>
                          <span aria-live="polite" style={{ minWidth: 34, textAlign: 'center', fontWeight: 800, fontSize: 15 }}>{n} j</span>
                          <button aria-label={`Un jour de plus pour ${r.nom}`} onClick={() => changer(r, 1)} disabled={total >= 7} style={{ ...rond, opacity: total >= 7 ? 0.35 : 1 }}><Plus size={14} weight="bold" /></button>
                        </div>
                        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
                          {r.items.map(it => <li key={it.id}>{it.nom} : {it.mesure || `${fmt(it.quantite_g)} g`}{it.mesure ? ` (${fmt(it.quantite_g)} g)` : ''}</li>)}
                        </ul>
                        {r.consigne ? <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6, whiteSpace: 'pre-line' }}>{r.consigne}</div> : null}
                        <button onClick={() => jaiMange(r)} disabled={mange[r.id]} style={{ ...boutonClair, width: '100%', marginTop: 8, padding: '8px 10px', color: mange[r.id] ? 'var(--green)' : 'var(--text)' }}>
                          {mange[r.id] ? <><Check size={14} weight="bold" /> Noté dans ma journée</> : "J'ai mangé ça aujourd'hui"}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )
            })}

            <div style={{ fontSize: 12, minHeight: 16, marginBottom: 8, color: etat && etat !== 'ok' && etat !== 'enregistrement' ? 'var(--bordeaux)' : 'var(--text3)' }}>
              {etat === 'enregistrement' ? 'Enregistrement…' : etat === 'ok' ? 'Choix enregistrés.' : etat}
            </div>
            <button onClick={() => setCourses(true)} style={{ ...boutonClair, width: '100%' }}><ShoppingCart size={16} /> Ma liste de courses</button>
          </div>
        ) : null}
      </div>
      {courses && ouvert ? <ListeCourses repas={donnees.repas} choix={choix} semaine={semaine} onFermer={() => setCourses(false)} /> : null}
    </>
  )
}
