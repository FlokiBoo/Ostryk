'use client'

import { use, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { CaretLeft, Plus, Trash, Warning, UploadSimple } from '@phosphor-icons/react'
import { supabase } from '@/lib/supabase'
import AthletesSidebar from '@/app/components/AthletesSidebar'
import { REPAS, jourLocal } from '@/lib/nutrition'
import { TOLERANCE_CRENEAU, TOLERANCE_OBJECTIF, ecartCreneau, ecartPlanObjectif, journeeMoyenne, parCreneau } from '@/lib/planRepas'

// Éditeur d'un plan « repas au choix » : pour chaque créneau, plusieurs repas que le client choisit
// librement. Les repas d'un même créneau doivent rester à ± 10 % en kcal et protéines (alerte sinon),
// pour que n'importe quelle combinaison tienne la cible du jour.

const champ = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: '1px solid var(--border2)', borderRadius: 6, fontSize: 13, outline: 'none', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit' }
const carte = { border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14, background: 'var(--card-white)' }
const petitBouton = { display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 6, padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', color: 'var(--text)', fontFamily: 'inherit' }
const etiquette = { fontSize: 12, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 4 }
const fmt = v => (v === null || v === undefined ? '—' : Math.round(v))

const EXEMPLE_IMPORT = `{
  "repas": [
    { "creneau": "petit_dejeuner", "nom": "Petit-déj A", "items": [
      { "aliment": "Flocons d'avoine", "grammes": 60, "mesure": "6 c. à soupe" }
    ] }
  ]
}`

async function api(planId, chemin, options) {
  const res = await fetch(`/api/nutrition/plans/${planId}/${chemin}`, { headers: { 'Content-Type': 'application/json' }, ...options })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(j.error || 'Erreur'), { details: j })
  return j
}

function AjoutAliment({ planId, repasId, onAjout }) {
  const [q, setQ] = useState('')
  const [resultats, setResultats] = useState([])
  const [choisi, setChoisi] = useState(null)
  const [grammes, setGrammes] = useState('')
  const [mesure, setMesure] = useState('')
  const [occupe, setOccupe] = useState(false)

  useEffect(() => {
    if (choisi || q.trim().length < 2) return
    let actif = true
    const t = setTimeout(async () => {
      const motif = q.replace(/[,()%*\\]/g, ' ').trim()
      const [{ data: aliments }, ciqual] = await Promise.all([
        supabase.from('aliments').select('id, name, marque').ilike('name', `%${motif}%`).limit(5),
        fetch(`/api/ciqual/search?query=${encodeURIComponent(q)}`).then(r => r.json()).catch(() => ({})),
      ])
      if (!actif) return
      setResultats([
        ...(aliments || []).map(a => ({ source: 'aliment', id: a.id, nom: a.marque ? `${a.name} · ${a.marque}` : a.name })),
        ...(ciqual.results || []).map(c => ({ source: 'ciqual', id: c.id, nom: c.name })),
      ])
    }, 250)
    return () => { actif = false; clearTimeout(t) }
  }, [q, choisi])

  const valider = async () => {
    if (!choisi || !(Number(grammes) > 0)) return
    setOccupe(true)
    try {
      const { item } = await api(planId, 'items', { method: 'POST', body: JSON.stringify({ repas_id: repasId, source: choisi.source, id: choisi.id, quantite_g: Number(String(grammes).replace(',', '.')), mesure }) })
      onAjout(item)
      setQ(''); setChoisi(null); setGrammes(''); setMesure(''); setResultats([])
    } catch (e) { alert(e.message) } finally { setOccupe(false) }
  }

  if (choisi) {
    return (
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        <span style={{ flex: '1 1 160px', fontSize: 13, fontWeight: 600 }}>{choisi.nom}</span>
        <input autoFocus value={grammes} onChange={e => setGrammes(e.target.value)} placeholder="g" inputMode="decimal" style={{ ...champ, width: 70 }} onKeyDown={e => e.key === 'Enter' && valider()} />
        <input value={mesure} onChange={e => setMesure(e.target.value)} placeholder="Mesure (ex. 1 pomme moyenne)" style={{ ...champ, flex: '1 1 160px' }} onKeyDown={e => e.key === 'Enter' && valider()} />
        <button onClick={valider} disabled={occupe} style={{ ...petitBouton, background: 'var(--green)', color: '#fff', border: 'none' }}>{occupe ? '…' : 'Ajouter'}</button>
        <button onClick={() => setChoisi(null)} style={petitBouton}>✕</button>
      </div>
    )
  }
  return (
    <div style={{ position: 'relative', marginTop: 8 }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="+ Ajouter un aliment (CIQUAL ou bibliothèque)" style={champ} />
      {q.trim().length >= 2 && resultats.length ? (
        <div style={{ position: 'absolute', zIndex: 5, left: 0, right: 0, top: '100%', background: 'var(--card-white)', border: '1px solid var(--border)', borderRadius: 6, maxHeight: 240, overflowY: 'auto', boxShadow: '0 6px 18px rgba(0,0,0,.08)' }}>
          {resultats.map(r => (
            <button key={`${r.source}-${r.id}`} onClick={() => setChoisi(r)} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', borderTop: '1px solid var(--border)', padding: '8px 10px', fontSize: 13, cursor: 'pointer', color: 'var(--text)', fontFamily: 'inherit' }}>
              {r.nom} <span style={{ fontSize: 11, color: 'var(--text3)' }}>{r.source === 'ciqual' ? 'CIQUAL' : 'Bibliothèque'}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function Repas({ planId, repas, onChange, onSupprime }) {
  const [nom, setNom] = useState(repas.nom)
  const [consigne, setConsigne] = useState(repas.consigne || '')

  const enregistrer = async (champs) => {
    const { error } = await supabase.from('nutrition_plan_repas').update(champs).eq('id', repas.id)
    if (error) alert('Erreur : ' + error.message)
    else onChange({ ...repas, ...champs })
  }
  const majItem = async (it, quantite) => {
    const q = Number(String(quantite).replace(',', '.'))
    if (!(q > 0) || q === Number(it.quantite_g)) return
    try {
      const { item } = await api(planId, 'items', { method: 'PATCH', body: JSON.stringify({ id: it.id, quantite_g: q }) })
      onChange({ ...repas, items: repas.items.map(x => (x.id === it.id ? item : x)) })
    } catch (e) { alert(e.message) }
  }
  const retirer = async (it) => {
    try {
      await api(planId, `items?id=${it.id}`, { method: 'DELETE' })
      onChange({ ...repas, items: repas.items.filter(x => x.id !== it.id) })
    } catch (e) { alert(e.message) }
  }

  return (
    <div style={carte}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input value={nom} onChange={e => setNom(e.target.value)} onBlur={() => nom.trim() && nom !== repas.nom && enregistrer({ nom: nom.trim() })} style={{ ...champ, fontWeight: 700, flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--text2)', whiteSpace: 'nowrap' }}>{repas.totaux.kcal} kcal · P {repas.totaux.proteines} · G {repas.totaux.glucides} · L {repas.totaux.lipides}</span>
        <button aria-label={`Supprimer ${repas.nom}`} onClick={onSupprime} style={{ background: 'none', border: 'none', color: '#991B1B', cursor: 'pointer', display: 'flex' }}><Trash size={15} /></button>
      </div>
      <input value={consigne} onChange={e => setConsigne(e.target.value)} onBlur={() => consigne !== (repas.consigne || '') && enregistrer({ consigne: consigne.trim() || null })} placeholder="Consigne (préparation, option restaurant…)" style={{ ...champ, marginTop: 6, fontSize: 12 }} />
      <div style={{ marginTop: 8 }}>
        {repas.items.map(it => (
          <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{it.nom}</div>
              <div style={{ fontSize: 11, color: 'var(--text3)' }}>{it.mesure ? `${it.mesure} · ` : ''}{fmt(it.kcal)} kcal · P {fmt(it.proteines)} · G {fmt(it.glucides)} · L {fmt(it.lipides)}</div>
            </div>
            <input defaultValue={it.quantite_g} key={it.quantite_g} onBlur={e => majItem(it, e.target.value)} inputMode="decimal" aria-label={`Grammes de ${it.nom}`} style={{ ...champ, width: 64, textAlign: 'right' }} />
            <span style={{ fontSize: 12, color: 'var(--text3)' }}>g</span>
            <button aria-label={`Retirer ${it.nom}`} onClick={() => retirer(it)} style={{ background: 'none', border: 'none', color: 'var(--text3)', cursor: 'pointer', display: 'flex' }}><Trash size={14} /></button>
          </div>
        ))}
      </div>
      <AjoutAliment planId={planId} repasId={repas.id} onAjout={item => onChange({ ...repas, items: [...repas.items, item] })} />
    </div>
  )
}

export default function PlanEditeur({ params }) {
  const { planId } = use(params)
  const [plan, setPlan] = useState(null)
  const [repas, setRepas] = useState([])
  const [athletes, setAthletes] = useState([])
  const [erreur, setErreur] = useState(null)
  const [importOuvert, setImportOuvert] = useState(false)
  const [texteImport, setTexteImport] = useState('')
  const [retourImport, setRetourImport] = useState(null)

  const lire = useCallback(() => Promise.all([
    supabase.from('nutrition_plans').select('*').eq('id', planId).maybeSingle(),
    supabase.from('nutrition_plan_repas').select('*, items:nutrition_plan_items(*)').eq('plan_id', planId).order('ordre'),
    supabase.from('athletes').select('id, name, nutrition_plan_id, is_test, objectif_kcal').neq('archived', true).order('name'),
  ]), [planId])

  const appliquer = useCallback(([{ data: p, error }, { data: r }, { data: a }]) => {
    if (error || !p) { setErreur(error?.message || 'Plan introuvable.'); return }
    setPlan(p)
    setRepas((r || []).map(x => ({ ...x, items: (x.items || []).sort((m, n) => m.ordre - n.ordre) })))
    setAthletes(a || [])
  }, [])

  const charger = () => lire().then(appliquer)

  useEffect(() => {
    let actif = true
    lire().then(res => actif && appliquer(res))
    return () => { actif = false }
  }, [lire, appliquer])

  const creneaux = parCreneau(repas)
  const moyenne = journeeMoyenne(creneaux)

  const ajouterRepas = async (creneau) => {
    const n = repas.filter(r => r.creneau === creneau).length
    const label = REPAS.find(c => c.key === creneau).label
    const { data, error } = await supabase.from('nutrition_plan_repas')
      .insert({ plan_id: planId, creneau, nom: `${label} ${String.fromCharCode(65 + n)}`, ordre: repas.length }).select('*').single()
    if (error) { alert('Erreur : ' + error.message); return }
    setRepas(prev => [...prev, { ...data, items: [] }])
  }
  const supprimerRepas = async (r) => {
    if (!window.confirm(`Supprimer « ${r.nom} » et ses aliments ?`)) return
    const { error } = await supabase.from('nutrition_plan_repas').delete().eq('id', r.id)
    if (error) { alert('Erreur : ' + error.message); return }
    setRepas(prev => prev.filter(x => x.id !== r.id))
  }
  const majPlan = async (champs) => {
    const { error } = await supabase.from('nutrition_plans').update({ ...champs, updated_at: new Date().toISOString() }).eq('id', planId)
    if (error) alert('Erreur : ' + error.message)
    else setPlan(p => ({ ...p, ...champs }))
  }
  const assigner = async (athleteId, valeur) => {
    const { error } = await supabase.from('athletes').update({ nutrition_plan_id: valeur }).eq('id', athleteId)
    if (error) { alert('Erreur : ' + error.message); return }
    setAthletes(prev => prev.map(a => (a.id === athleteId ? { ...a, nutrition_plan_id: valeur } : a)))
  }
  const importer = async () => {
    setRetourImport(null)
    let corps
    try { corps = JSON.parse(texteImport) } catch { setRetourImport({ erreur: 'JSON invalide.' }); return }
    try {
      const { importes } = await api(planId, 'import', { method: 'POST', body: JSON.stringify(corps) })
      setRetourImport({ ok: `${importes} repas importé${importes > 1 ? 's' : ''}.` })
      setTexteImport('')
      charger()
    } catch (e) { setRetourImport({ erreur: e.message, inconnus: e.details?.inconnus }) }
  }

  if (erreur) return <div style={{ padding: 40 }}>{erreur}</div>
  if (!plan) return <div style={{ padding: 40, color: 'var(--text3)' }}>Chargement…</div>

  const assignes = athletes.filter(a => a.nutrition_plan_id === planId)
  const disponibles = athletes.filter(a => a.nutrition_plan_id !== planId)

  return (
    <div className="coach-layout">
      <AthletesSidebar athleteId={null} date={jourLocal()} />
      <main className="coach-main" style={{ padding: '18px 24px 60px', display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1100 }}>
        <Link href="/nutrition/plans" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--text3)', textDecoration: 'none' }}><CaretLeft size={14} /> Plans nutritionnels</Link>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
          <div style={carte}>
            <div style={etiquette}>Nom du plan</div>
            <input defaultValue={plan.name} onBlur={e => e.target.value.trim() && e.target.value !== plan.name && majPlan({ name: e.target.value.trim() })} style={{ ...champ, fontSize: 16, fontWeight: 700 }} />
            <div style={{ ...etiquette, marginTop: 10 }}>Description (visible par le client)</div>
            <textarea defaultValue={plan.description || ''} onBlur={e => e.target.value !== (plan.description || '') && majPlan({ description: e.target.value.trim() || null })} rows={3} style={{ ...champ, resize: 'vertical' }} />
          </div>
          <div style={carte}>
            <div style={etiquette}>Journée moyenne</div>
            <div style={{ fontSize: 26, fontWeight: 800, fontFamily: 'var(--font-title)', color: 'var(--title)' }}>{moyenne.kcal} <span style={{ fontSize: 13, color: 'var(--text3)', fontWeight: 600 }}>kcal{plan.target_kcal ? ` / cible ${fmt(plan.target_kcal)}` : ''}</span></div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 4 }}>P {moyenne.proteines} g{plan.target_proteines ? ` (cible ${fmt(plan.target_proteines)})` : ''} · G {moyenne.glucides} g · L {moyenne.lipides} g</div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 8 }}>Moyenne des repas de chaque créneau. Les objectifs du client restent ceux de sa fiche.</div>
          </div>
          <div style={carte}>
            <div style={etiquette}>Clients qui suivent ce plan</div>
            {assignes.length === 0 ? <div style={{ fontSize: 13, color: 'var(--text3)' }}>Aucun.</div> : null}
            {assignes.map(a => {
              const ecart = ecartPlanObjectif(moyenne.kcal, a.objectif_kcal)
              const alerte = ecart !== null && Math.abs(ecart) > TOLERANCE_OBJECTIF
              return (
                <div key={a.id} style={{ padding: '4px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{a.name}{a.is_test ? ' (test)' : ''}</span>
                    <button onClick={() => assigner(a.id, null)} style={{ ...petitBouton, padding: '3px 8px' }}>Retirer</button>
                  </div>
                  {alerte ? (
                    <div style={{ fontSize: 12, color: '#9A5B00', marginTop: 2 }}>
                      ⚠ Objectif fiche {fmt(a.objectif_kcal)} kcal, plan {moyenne.kcal} kcal (plan {Math.abs(Math.round(ecart * 100))}&nbsp;% {ecart > 0 ? 'au-dessus' : 'en dessous'}). Le client voit les deux chiffres.{' '}
                      <Link href={`/athletes/${a.id}`} style={{ color: 'inherit' }}>Ouvrir sa fiche</Link>
                    </div>
                  ) : null}
                </div>
              )
            })}
            <select value="" onChange={e => e.target.value && assigner(e.target.value, planId)} style={{ ...champ, marginTop: 8 }}>
              <option value="">+ Assigner à un client…</option>
              {disponibles.map(a => <option key={a.id} value={a.id}>{a.name}{a.is_test ? ' (test)' : ''}{a.nutrition_plan_id ? ' · a déjà un plan' : ''}</option>)}
            </select>
          </div>
        </div>

        <div>
          <button onClick={() => setImportOuvert(v => !v)} style={petitBouton}><UploadSimple size={14} /> Importer des repas (JSON)</button>
          {importOuvert ? (
            <div style={{ ...carte, marginTop: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 6 }}>Noms d&apos;aliments = libellés CIQUAL exacts (ou « ciqual_id »). Créneaux : {REPAS.map(r => r.key).join(', ')}. Si un nom est inconnu, rien n&apos;est importé.</div>
              <textarea value={texteImport} onChange={e => setTexteImport(e.target.value)} placeholder={EXEMPLE_IMPORT} rows={10} style={{ ...champ, fontFamily: 'monospace', fontSize: 12 }} />
              <button onClick={importer} disabled={!texteImport.trim()} style={{ ...petitBouton, marginTop: 8, background: 'var(--green)', color: '#fff', border: 'none' }}>Importer</button>
              {retourImport?.ok ? <div style={{ color: 'var(--green)', fontSize: 13, marginTop: 8 }}>{retourImport.ok}</div> : null}
              {retourImport?.erreur ? (
                <div style={{ color: '#991B1B', fontSize: 13, marginTop: 8 }}>
                  {retourImport.erreur}
                  {(retourImport.inconnus || []).map((x, i) => (
                    <div key={i} style={{ color: 'var(--text2)', marginTop: 4 }}>« {x.aliment} » ({x.repas}){x.suggestions?.length ? ` → peut-être : ${x.suggestions.join(' / ')}` : ''}</div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {REPAS.map(c => {
          const creneau = creneaux.find(x => x.key === c.key)
          const ecart = creneau ? ecartCreneau(creneau.repas) : 0
          return (
            <section key={c.key}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-title)', color: 'var(--title)', fontSize: 17 }}>{c.label}</h2>
                {ecart > TOLERANCE_CRENEAU ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 700, color: '#9A3412' }}>
                    <Warning size={14} /> Écart de {Math.round(ecart * 100)} % entre les repas (max 10 %) : une combinaison peut sortir de la cible
                  </span>
                ) : null}
                <button onClick={() => ajouterRepas(c.key)} style={{ ...petitBouton, marginLeft: 'auto' }}><Plus size={13} /> Repas au choix</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
                {(creneau?.repas || []).map(r => (
                  <Repas key={r.id} planId={planId} repas={r}
                    onChange={maj => setRepas(prev => prev.map(x => (x.id === maj.id ? { ...maj, totaux: undefined } : x)))}
                    onSupprime={() => supprimerRepas(r)} />
                ))}
              </div>
              {!creneau ? <div style={{ fontSize: 13, color: 'var(--text3)' }}>Aucun repas pour ce créneau.</div> : null}
            </section>
          )
        })}
      </main>
    </div>
  )
}
