'use client'

import { useState, useEffect, useRef, use, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import AthletesSidebar from '@/app/components/AthletesSidebar'
import ObjectivesBlock from '@/app/components/ObjectivesBlock'
import { buildKnownRaces } from '@/lib/raceEstimates'
import { setUnsavedChanges, guardNavigation } from '@/lib/unsavedChanges'
import { SortableGroup, SortableItem, DragHandle } from '@/app/components/SortableItem'
import { DndContext, DragOverlay, useDraggable, useDroppable, PointerSensor, useSensor, useSensors, closestCenter, pointerWithin } from '@dnd-kit/core'
import { getCoachId } from '@/lib/coach'
import { cloneTemplateToAthlete } from '@/lib/programTemplates'
import ActivityTypeSelect from '@/app/components/ActivityTypeSelect'
import { demanderNotification } from '@/lib/notificationsClient'
import SessionBlockEditor from '@/app/components/SessionBlockEditor'
import SeanceRealisee from '@/app/components/coach/SeanceRealisee'
import { copieExercice } from '@/lib/copieExercice'
import { codeSeance, memePhase } from '@/lib/codeSeance'
import {
  ClipboardText, CalendarBlank, Trash, UsersThree, Repeat,
  CopySimple, ArrowsOutCardinal, Barbell, Heartbeat, Columns, X, CheckCircle,
  Eye, EyeSlash,
} from '@phosphor-icons/react'

function today() {
  const n = new Date()
  return [n.getFullYear(), String(n.getMonth()+1).padStart(2,'0'), String(n.getDate()).padStart(2,'0')].join('-')
}

const PROGRAM_LEVELS = ['Débutant', 'Intermédiaire', 'Avancé']


function emptyExo(order) {
  return { _key: Date.now() + Math.random(), order_index: order, name: '', sets: '', reps: '', kg: '', rest: '', video_url: '', focus_muscles: '', pace_base: null, pct_low: '', pct_high: '' }
}

// Séance sélectionnable/dupliquable/déplaçable de la liste du programme (SessionList). Trois contrôles distincts côte à côte (checkbox, dupliquer,
// poignée ⊕) plutôt qu'une puce entièrement "draggable" — même principe que SortableItem/DragHandle
// ailleurs dans l'app : seule la poignée porte les listeners de glisser, le reste (case à cocher,
// titre cliquable) reste utilisable normalement sans ambiguïté clic/glisser.
//
// La puce est aussi une zone de dépôt (`chip:<id>`) : lâcher une séance dessus la place juste
// au-dessus. Pendant le glisser, c'est le DragOverlay de SessionList qui suit le pointeur (avec le nombre de séances
// emportées) ; les puces d'origine restent en place, estompées.
function SessionChip({ s, selected, onToggleSelect, onOpen, onDuplicate, onToggleVisible, compact, doneAt, dimmed }) {
  const { attributes, listeners, setNodeRef: setDragRef } = useDraggable({ id: s.id })
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `chip:${s.id}` })
  const setNodeRef = (node) => { setDragRef(node); setDropRef(node) }
  const style = {
    opacity: dimmed ? 0.35 : 1,
    boxShadow: isOver && !dimmed ? '0 -3px 0 0 var(--bordeaux)' : undefined,
  }
  const masquee = s.visible_client === false
  const color = selected ? '#fff' : masquee ? 'var(--text3)' : 'var(--green)'
  return (
    <div ref={setNodeRef} style={{
      display: 'flex', alignItems: 'center', gap: 4, position: 'relative',
      background: selected ? 'var(--green)' : masquee ? 'var(--bg2)' : 'var(--green-light)',
      border: masquee ? '1px dashed var(--border2)' : '1px solid var(--green)', color,
      borderRadius: compact ? 20 : 'var(--r)', padding: compact ? '3px 6px 3px 10px' : '5px 6px 5px 8px',
      fontSize: compact ? 11 : 14, fontWeight: 700, lineHeight: 1.25,
      ...style,
    }}>
      <input type="checkbox" checked={selected} onChange={() => onToggleSelect(s.id)}
        style={{ accentColor: color, width: 13, height: 13, flexShrink: 0, cursor: 'pointer' }} />
      {doneAt && (
        <span title={`Terminée le ${new Date(doneAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`} style={{ display: 'flex', flexShrink: 0 }}>
          <CheckCircle size={compact ? 13 : 16} weight="fill" />
        </span>
      )}
      <button onClick={() => onOpen(s.id)} title={s.title || 'Séance'} style={{
        flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: compact ? '2px 0' : '5px 2px',
        font: 'inherit', fontWeight: 'inherit', color: 'inherit', cursor: 'pointer',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: compact ? 'nowrap' : 'normal', wordBreak: compact ? undefined : 'break-word',
      }}>
        {codeSeance(s) && <span style={{ marginRight: 6, fontWeight: 800 }}>{codeSeance(s)}</span>}
        {s.title || (codeSeance(s) ? '' : 'Séance')}
      </button>
      {onToggleVisible && (
        <button onClick={() => onToggleVisible(s.id)} role="switch" aria-checked={!masquee}
          aria-label={`Séance ${s.title || ''} visible par le client`}
          title={masquee ? 'Masquée au client (1:1) — cliquer pour la rendre visible' : 'Visible par le client — cliquer pour la masquer'}
          style={{ background: 'none', border: 'none', padding: 3, display: 'flex', alignItems: 'center', gap: 3, color: 'inherit', cursor: 'pointer', flexShrink: 0, fontSize: 12, fontWeight: 700 }}>
          {masquee ? <><EyeSlash size={compact ? 12 : 14} /> Masquée</> : <Eye size={compact ? 12 : 14} />}
        </button>
      )}
      <button onClick={() => onDuplicate(s.id)} title="Dupliquer cette séance"
        style={{ background: 'none', border: 'none', padding: 3, display: 'flex', color: 'inherit', cursor: 'pointer', flexShrink: 0, opacity: 0.85 }}>
        <CopySimple size={compact ? 12 : 14} />
      </button>
      <span {...listeners} {...attributes} title="Maintenir puis glisser sur une autre séance pour la placer au-dessus"
        style={{ cursor: 'grab', touchAction: 'none', display: 'flex', flexShrink: 0, opacity: 0.85, padding: 3 }}>
        <ArrowsOutCardinal size={compact ? 12 : 14} />
      </span>
    </div>
  )
}

// Tri d'affichage et d'enregistrement : order_index d'abord, id ensuite pour départager les
// doublons d'order_index (séances créées avec order_index = sessions.length après une suppression).
const byOrder = (a, b) => (a.order_index ?? 0) - (b.order_index ?? 0) || String(a.id).localeCompare(String(b.id))

// Détection du dépôt : la puce sous le pointeur l'emporte sur la case (pour « placer au-dessus »).
// Hors de toute zone, on retombe sur la case la plus proche comme avant.
function detectDrop(args) {
  const hits = pointerWithin(args)
  if (hits.length) {
    const chip = hits.find(h => String(h.id).startsWith('chip:'))
    return chip ? [chip] : hits
  }
  return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(c => !String(c.id).startsWith('chip:')) })
}

// Liste des séances du programme, dans l'ordre où le sportif les fera (order_index). Plus de
// calendrier : le sportif voit chaque jour la prochaine séance à faire et les deux suivantes.
// On réordonne en glissant une séance (poignée ⊕) sur une autre — elle se place au-dessus — ou
// sur « Fin du programme ». Les séances récurrentes, hors progression, gardent leur bandeau.
function EndDrop() {
  const { isOver, setNodeRef } = useDroppable({ id: 'fin' })
  return (
    <div ref={setNodeRef} style={{
      padding: '8px 10px', borderRadius: 'var(--r)', border: '1px dashed var(--border2)',
      fontSize: 12, fontWeight: 600, color: 'var(--text3)', textAlign: 'center',
      background: isOver ? 'var(--green-light)' : 'transparent',
    }}>
      Fin du programme
    </div>
  )
}

function SessionList({ sessions, onAdd, onAddFromWorkout, onOpenSession, onApplyLayout, onDuplicateSession, onToggleVisible, selectedIds, doneDates, onToggleSelect }) {
  const ordered = sessions.filter(s => s.session_type !== 'recurrent').sort(byOrder)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { delay: 200, tolerance: 6 } }))
  const [movingIds, setMovingIds] = useState([])
  const movingIdsRef = useRef([])
  const lotFor = (activeId) => (selectedIds.has(activeId) && selectedIds.size > 1 ? [...selectedIds] : [activeId])

  const handleDragStart = ({ active }) => {
    const ids = lotFor(active.id)
    movingIdsRef.current = ids
    setMovingIds(ids)
  }
  const handleDragCancel = () => { movingIdsRef.current = []; setMovingIds([]) }

  const handleDragEnd = ({ over }) => {
    const moving = new Set(movingIdsRef.current)
    handleDragCancel()
    if (!over || !moving.size) return
    const beforeId = String(over.id).startsWith('chip:') ? String(over.id).slice(5) : null
    if (beforeId && moving.has(beforeId)) return
    const stay = ordered.filter(s => !moving.has(s.id)).map(s => s.id)
    const arrive = ordered.filter(s => moving.has(s.id)).map(s => s.id)
    const at = beforeId ? stay.indexOf(beforeId) : -1
    const next = at === -1 ? [...stay, ...arrive] : [...stay.slice(0, at), ...arrive, ...stay.slice(at)]
    // order_index renuméroté sur tout le programme ; on n'envoie que ce qui change. Le jour et la
    // semaine (ancien calendrier) sont effacés au passage : ils ne servent plus à rien.
    const changes = []
    next.forEach((id, i) => {
      const s = ordered.find(x => x.id === id)
      if (s.order_index !== i || s.week_number != null || s.day_of_week != null) {
        changes.push({ id, week_number: null, day_of_week: null, order_index: i, moved: s.order_index !== i })
      }
    })
    if (changes.length) onApplyLayout(changes)
  }

  const overlaySession = movingIds.length ? sessions.find(x => x.id === movingIds[0]) : null
  const boutonAjout = {
    display: 'flex', alignItems: 'center', gap: 6, background: 'transparent', border: '1px solid var(--border2)',
    color: 'var(--text2)', borderRadius: 'var(--r)', padding: '8px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
  }

  return (
    <div style={{ margin: '12px 16px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <DndContext sensors={sensors} collisionDetection={detectDrop} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 12, display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 640 }}>
          {ordered.length === 0 && (
            <div style={{ fontSize: 13, color: 'var(--text3)', padding: '6px 2px' }}>Aucune séance pour l&apos;instant.</div>
          )}
          {ordered.map((s, i) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 22, flexShrink: 0, textAlign: 'right', fontSize: 12, fontWeight: 700, color: 'var(--text3)' }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <SessionChip s={s} selected={selectedIds.has(s.id)} doneAt={doneDates[s.id]} onToggleSelect={onToggleSelect} onOpen={onOpenSession} onDuplicate={onDuplicateSession} onToggleVisible={onToggleVisible} dimmed={movingIds.includes(s.id)} />
              </div>
            </div>
          ))}
          {ordered.length > 1 && movingIds.length > 0 && <EndDrop />}
        </div>

        <DragOverlay dropAnimation={null}>
          {overlaySession ? (
            <div style={{
              position: 'relative', display: 'flex', alignItems: 'center', gap: 6, cursor: 'grabbing',
              background: 'var(--green)', color: '#fff', border: '1px solid var(--green)', borderRadius: 'var(--r)',
              padding: '8px 10px', fontSize: 13, fontWeight: 700, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', maxWidth: 260,
            }}>
              <ArrowsOutCardinal size={14} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {movingIds.length > 1 ? `${movingIds.length} séances` : (overlaySession.title || 'Séance')}
              </span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => onAdd('standard')} style={boutonAjout}><Barbell size={13} /> Ajouter une séance</button>
        <button onClick={() => onAdd('cardio')} style={boutonAjout}><Heartbeat size={13} /> Séance cardio</button>
        <button onClick={onAddFromWorkout} style={boutonAjout}><Barbell size={13} /> Depuis une séance type</button>
      </div>
    </div>
  )
}

export default function ProgramEditorPageWrapper({ params }) {
  return <Suspense><ProgramEditorPage params={params} /></Suspense>
}

function ProgramEditorPage({ params }) {
  const { athleteId, programId } = use(params)
  const router = useRouter()
  const searchParams = useSearchParams()
  const openFromUrl = searchParams.get('open')
  const [athlete, setAthlete] = useState(null)
  const [program, setProgram] = useState(null)
  const [sessions, setSessions] = useState([])
  const [movementMusclesMap, setMovementMusclesMap] = useState({})
  const [movementFocusGroupsMap, setMovementFocusGroupsMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [pinnedSessions, setPinnedSessions] = useState(new Set())
  const [selectedSessionIds, setSelectedSessionIds] = useState(new Set())
  // Vue côte à côte : liste d'ids affichés en panneaux (SessionBlockEditor) plutôt que la simple
  // sélection ci-dessus, pour survivre à sa remise à zéro (ex: après une action sur la sélection).
  const [sideBySideIds, setSideBySideIds] = useState(null)
  // Séances terminées par le sportif (id -> date de validation). Dans la vue côte à côte, elles
  // s'ouvrent sur ce qui a été réalisé ; editingDoneIds liste celles repassées en édition.
  const [doneDates, setDoneDates] = useState({})
  const [editingDoneIds, setEditingDoneIds] = useState(new Set())
  // Panneaux à recharger après un report d'exercice depuis un autre panneau (voir
  // onExercicesPropages) : sinon leur prochain Save réécrirait l'ancien exercice.
  const [versionsPanneaux, setVersionsPanneaux] = useState({})
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [duplicatingSelected, setDuplicatingSelected] = useState(false)
  const [titleSaving, setTitleSaving] = useState(false)

  // ?open=<id> : ancien lien profond vers le défunt éditeur plein écran — redirige vers la page
  // séance (SessionBlockEditor), seul éditeur de contenu restant.
  useEffect(() => {
    if (openFromUrl) router.replace(`/programs/${athleteId}/${programId}/session/${openFromUrl}`)
  }, [openFromUrl, athleteId, programId, router])

  const [objectives, setObjectives] = useState([])
  const [noteBlocks, setNoteBlocks] = useState([])
  const [raceKnown, setRaceKnown] = useState({})
  const [participants, setParticipants] = useState([])
  const [showAddParticipant, setShowAddParticipant] = useState(false)
  const [otherAthletes, setOtherAthletes] = useState([])
  const [addingParticipantId, setAddingParticipantId] = useState(null)
  const [removingParticipantId, setRemovingParticipantId] = useState(null)

  const isTemplate = athleteId === 'templates'
  // Un programme avec group_id est un "cycle d'entraînement" propre à un groupe (créé depuis
  // /groups/[groupId]) : il ne doit pas être proposable comme template en place (ça le retirerait
  // pas du groupe pour autant) — seule la duplication vers un programme indépendant a du sens ici.
  const isGroupCycle = isTemplate && !!program?.group_id
  const [otherTemplates, setOtherTemplates] = useState([])
  const [duplicatingAsProgram, setDuplicatingAsProgram] = useState(false)

  // Cycle de groupe ou programme d'un client → copie indépendante rangée dans Programmes, comme
  // modèle réutilisable. Le programme d'un client n'y apparaît jamais tout seul (Programmes ne liste
  // que les programmes sans sportif) : c'est le seul chemin pour en faire un modèle.
  const duplicateGroupCycleAsProgram = async () => {
    if (!program) return
    setDuplicatingAsProgram(true)
    const coachId = await getCoachId()
    const copy = await cloneTemplateToAthlete({
      templateProgramId: programId, templateTitle: isTemplate ? program.title : `${program.title} (modèle)`, templateActivityType: program.activity_type,
      athleteId: null, coachId,
    })
    if (!copy) {
      setDuplicatingAsProgram(false)
      alert('Erreur lors de la duplication.')
      return
    }
    await supabase.from('programs').update({ is_template: true }).eq('id', copy.id)
    router.push(`/programs/templates/${copy.id}`)
  }

  useEffect(() => {
    if (!isTemplate) return
    supabase.from('programs').select('id, title').eq('is_template', true).neq('id', programId).order('title')
      .then(({ data }) => setOtherTemplates(data || []))
  }, [isTemplate, programId])

  // Sportifs ayant une copie de ce template (source_program_id) — sert au bandeau "suivi par N
  // sportifs" et à la liste de destinataires quand le coach lance la synchro.
  const [followers, setFollowers] = useState([])
  const [syncing, setSyncing] = useState(false)
  const [removingFollowerId, setRemovingFollowerId] = useState(null)
  const [showAddFollower, setShowAddFollower] = useState(false)
  const [otherAthletesForFollower, setOtherAthletesForFollower] = useState([])
  const [addFollowerSearch, setAddFollowerSearch] = useState('')
  const [addingFollowerId, setAddingFollowerId] = useState(null)
  const [togglingAvailable, setTogglingAvailable] = useState(false)

  useEffect(() => {
    if (!isTemplate) return
    supabase.from('programs').select('id, athlete_id, athletes(name)').eq('source_program_id', programId)
      .then(({ data }) => setFollowers(data || []))
  }, [isTemplate, programId])

  useEffect(() => {
    const rawPinned = localStorage.getItem(`coachpro_pinned_sessions_${programId}`)
    if (rawPinned) setPinnedSessions(new Set(JSON.parse(rawPinned)))
  }, [programId])

  const togglePinnedSession = (id) => {
    setPinnedSessions(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      localStorage.setItem(`coachpro_pinned_sessions_${programId}`, JSON.stringify([...next]))
      return next
    })
  }

  useEffect(() => {
    if (isTemplate || !athleteId) return
    supabase.from('tracked_movements').select('id, name, unit, tracked_movement_entries(value, athlete_id, date)')
      .then(({ data }) => {
        const movements = (data || []).map(m => ({
          ...m,
          entries: (m.tracked_movement_entries || []).filter(e => e.athlete_id === athleteId),
        }))
        setRaceKnown(buildKnownRaces(movements))
      })
  }, [athleteId, isTemplate])

  useEffect(() => {
    async function load() {
      const [{ data: a }, { data: prog }, { data: sess }] = await Promise.all([
        isTemplate ? Promise.resolve({ data: null }) : supabase.from('athletes').select('*').eq('id', athleteId).single(),
        supabase.from('programs').select('*').eq('id', programId).single(),
        supabase.from('program_sessions')
          .select('*, program_exercises(*)')
          .eq('program_id', programId)
          .order('order_index')
      ])
      setAthlete(a)
      setProgram(prog)

      if (!isTemplate && prog?.group_batch_id) {
        const { data: parts } = await supabase.from('programs')
          .select('id, athlete_id, athletes(name)')
          .eq('group_batch_id', prog.group_batch_id)
          .order('created_at')
        setParticipants(parts || [])
      }

      const hasExercises = (sess || []).some(s => (s.program_exercises || []).some(e => e.name))
      let movieMap = {}
      if (hasExercises) {
        // Bibliothèque récupérée en entier (petit volume) plutôt que filtrée par .in('name', …), qui
        // est sensible à la casse côté Postgres et raterait silencieusement un nom mal accordé.
        const { data: movs } = await supabase.from('movements').select('name, youtube_url, muscles, focus_groups')
        ;(movs || []).forEach(m => { movieMap[m.name.trim().toLowerCase()] = m.youtube_url })
        const musclesMap = {}
        ;(movs || []).forEach(m => { if (m.muscles) musclesMap[m.name.trim().toLowerCase()] = m.muscles })
        setMovementMusclesMap(musclesMap)
        const focusMap = {}
        ;(movs || []).forEach(m => { if (m.focus_groups) focusMap[m.name.trim().toLowerCase()] = m.focus_groups })
        setMovementFocusGroupsMap(focusMap)
      }

      const loaded = (sess || []).map(s => ({
        ...s,
        exercises: [...(s.program_exercises || [])]
          .sort((a, b) => a.order_index - b.order_index)
          .map(e => ({ ...e, _key: e.id, sets: e.sets ?? '', reps: e.reps ?? '', kg: e.kg ?? '', rest: e.rest ?? '', materiel: e.materiel ?? '', video_url: (movieMap[e.name?.trim().toLowerCase()] ?? e.video_url) || '', superset_group: e.superset_group || null, pct_low: e.pct_low ?? '', pct_high: e.pct_high ?? '' })),
        activation_videos: s.activation_videos || [],
        circuits: s.circuits || [],
      }))
      setSessions(loaded)

      if (!isTemplate && a && loaded.length) {
        const { data: comps } = await supabase.from('program_completions')
          .select('program_session_id, completed_at, skipped')
          .eq('athlete_id', a.id).in('program_session_id', loaded.map(s => s.id))
        const dates = {}
        ;(comps || []).forEach(c => { if (!c.skipped) dates[c.program_session_id] = c.completed_at || true })
        setDoneDates(dates)
      }

      if (!isTemplate && a) {
        const [{ data: objs }, { data: blocks }] = await Promise.all([
          supabase.from('athlete_objectives').select('*').eq('athlete_id', a.id).order('created_at'),
          supabase.from('athlete_note_blocks').select('*').eq('athlete_id', a.id).order('order_index'),
        ])
        setObjectives(objs || [])
        setNoteBlocks(blocks || [])
      }

      setLoading(false)
    }
    load()
  }, [athleteId, programId])

  const propagateSessionToClients = async (sessId, sessOrderIndex, fields, exos) => {
    const { data: clientPrograms } = await supabase.from('programs').select('id, athlete_id').eq('source_program_id', programId)
    if (!clientPrograms?.length) return

    for (const cp of clientPrograms) {
      let { data: clientSess } = await supabase.from('program_sessions')
        .select('id').eq('program_id', cp.id).eq('source_session_id', sessId).maybeSingle()

      if (!clientSess) {
        // Nouvelle séance côté template, jamais vue par ce client : on la crée
        const { data: created } = await supabase.from('program_sessions')
          .insert({ program_id: cp.id, order_index: sessOrderIndex, visible_client: fields.visible_client !== false, title: fields.title, source_session_id: sessId, seance_lettre: fields.seance_lettre ?? null, seance_numero: fields.seance_numero ?? null, phase_numero: fields.phase_numero ?? null, session_type: fields.session_type || null, materiel: fields.materiel || null, day_of_week: fields.day_of_week ?? null, hidden_until_run: !!fields.hidden_until_run, warmup_content: fields.warmup_content ?? null, cooldown_content: fields.cooldown_content ?? null })
          .select().single()
        clientSess = created
        if (!clientSess) continue
      } else {
        // Séance déjà validée par ce sportif : on ne touche à rien (contenu + historique intacts)
        const { data: completion } = await supabase.from('program_completions')
          .select('program_session_id').eq('program_session_id', clientSess.id).maybeSingle()
        if (completion) continue

        await supabase.from('program_sessions').update({
          title: fields.title, activation: fields.activation, seance_lettre: fields.seance_lettre ?? null, seance_numero: fields.seance_numero ?? null, phase_numero: fields.phase_numero ?? null,
          coach_notes: fields.coach_notes, activation_videos: fields.activation_videos,
          circuits: fields.circuits, session_type: fields.session_type || null,
          materiel: fields.materiel || null, day_of_week: fields.day_of_week ?? null, hidden_until_run: !!fields.hidden_until_run,
          warmup_content: fields.warmup_content ?? null, cooldown_content: fields.cooldown_content ?? null,
        }).eq('id', clientSess.id)
      }

      // Met à jour les exercices EN PLACE (par position) pour ne pas casser l'historique
      // lié à l'id de chaque exercice (program_exercise_logs, exercise_performance_history)
      const { data: existingExos } = await supabase.from('program_exercises')
        .select('id').eq('program_session_id', clientSess.id).order('order_index')
      const existing = existingExos || []
      const maxLen = Math.max(existing.length, exos.length)

      for (let j = 0; j < maxLen; j++) {
        const e = exos[j]
        if (e && existing[j]) {
          await supabase.from('program_exercises').update({ ...e, order_index: j }).eq('id', existing[j].id)
        } else if (e && !existing[j]) {
          await supabase.from('program_exercises').insert({ ...e, program_session_id: clientSess.id, order_index: j })
        } else if (!e && existing[j]) {
          await supabase.from('program_exercises').delete().eq('id', existing[j].id)
        }
      }
    }
  }
  // Réordonnancement par glisser-déposer dans la liste des séances : contrairement à updateSession (qui
  // ne fait que marquer "modifié" en attendant le clic sur Sauvegarder), ici on écrit tout de suite
  // en base — l'utilisateur s'attend à ce qu'un glisser-déposer soit persisté immédiatement.
  // Reçoit en une fois tout ce qu'un glisser-déposer change (ordre, voir SessionList) : un
  // seul setSessions, puis une écriture par séance touchée — des lignes différentes, donc l'ordre
  // d'arrivée des requêtes n'a pas d'importance.
  const applyLayout = async (changes) => {
    const needsSync = isTemplate && followers.length > 0
    const byId = new Map(changes.map(c => [c.id, c]))
    setSessions(prev => prev.map(s => {
      const c = byId.get(s.id)
      if (!c) return s
      return { ...s, week_number: c.week_number, day_of_week: c.day_of_week, order_index: c.order_index, ...(needsSync && c.moved ? { needs_sync: true } : {}) }
    }))
    const results = await Promise.all(changes.map(c => supabase.from('program_sessions')
      .update({ week_number: c.week_number, day_of_week: c.day_of_week, order_index: c.order_index, ...(needsSync && c.moved ? { needs_sync: true } : {}) })
      .eq('id', c.id)))
    const failed = results.find(r => r.error)
    if (failed) alert('Erreur lors de l\'enregistrement du déplacement : ' + failed.error.message)
  }

  const toggleSessionSelected = (id) => {
    setSelectedSessionIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Les copies sont faites l'une après l'autre (pas en parallèle) pour garder des order_index
  // distincts et dans l'ordre de la liste. Une copie qui échoue n'arrête pas les suivantes.
  const duplicateSelectedSessions = async () => {
    if (duplicatingSelected) return
    setDuplicatingSelected(true)
    const ids = sessions.filter(s => selectedSessionIds.has(s.id)).sort(byOrder).map(s => s.id)
    let nextIdx = Math.max(-1, ...sessions.map(s => s.order_index ?? 0)) + 1
    const echecs = []
    try {
      for (const id of ids) {
        const ok = await duplicateSession(id, nextIdx, { skipOpen: true, silent: true })
        if (ok) nextIdx++
        else echecs.push(sessions.find(s => s.id === id)?.title || 'Séance')
      }
    } finally {
      setSelectedSessionIds(new Set())
      setDuplicatingSelected(false)
    }
    if (echecs.length) alert(`${echecs.length} séance${echecs.length > 1 ? 's' : ''} n'${echecs.length > 1 ? 'ont' : 'a'} pas pu être dupliquée${echecs.length > 1 ? 's' : ''} : ${echecs.join(', ')}`)
  }

  // Icône « dupliquer » d'une puce : si la séance fait partie d'une sélection multiple, c'est toute
  // la sélection qui est dupliquée (comme le bouton de la barre de sélection).
  const duplicateFromChip = (id) => {
    if (selectedSessionIds.has(id) && selectedSessionIds.size > 1) return duplicateSelectedSessions()
    return duplicateSession(id, null, { skipOpen: true })
  }

  const runSync = async () => {
    setSyncing(true)
    const pending = sessions.filter(s => s.needs_sync)
    for (const s of pending) {
      const sessFields = {
        visible_client: s.visible_client !== false,
        title: s.title || '', activation: s.activation || null,
        seance_lettre: s.seance_lettre || null, seance_numero: s.seance_numero ?? null, phase_numero: s.phase_numero ?? null,
        coach_notes: s.coach_notes || null, activation_videos: s.activation_videos || [],
        circuits: s.circuits || [], session_type: s.session_type || null,
        materiel: s.materiel || null, day_of_week: s.day_of_week ?? null, hidden_until_run: !!s.hidden_until_run,
        warmup_content: s.warmup_content || null, cooldown_content: s.cooldown_content || null,
      recurring_daily_target: s.session_type === 'recurrent' ? (s.recurring_daily_target || 1) : null,
      }
      // Exercices relus en base (et non depuis l'état de la page) pour transmettre tout ce que le
      // coach a saisi, set_details compris (reps / charge / secondes par série). La note privée
      // reste propre à chaque client : elle n'est jamais écrasée par celle du modèle.
      const { data: srcExos } = await supabase.from('program_exercises')
        .select('*').eq('program_session_id', s.id).order('order_index')
      const exos = (srcExos || []).filter(e => (e.name || '').trim()).map((e, j) => {
        const { private_coach_note: _privee, ...champs } = copieExercice(e, { order_index: j, source_exercise_id: e.id })
        return champs
      })
      await propagateSessionToClients(s.id, s.order_index ?? 0, sessFields, exos)
      await supabase.from('program_sessions').update({ needs_sync: false }).eq('id', s.id)
    }
    setSessions(prev => prev.map(s => s.needs_sync ? { ...s, needs_sync: false } : s))

    if (followers.length > 0) {
      demanderNotification({ athleteIds: followers.map(f => f.athlete_id), kind: 'program_updated', title: program?.title || 'Programme' })
    }
    setSyncing(false)
  }

  const toggleProgramVisible = async () => {
    if (!program) return
    const next = program.visible_client === false
    setProgram(p => ({ ...p, visible_client: next }))
    const { error } = await supabase.from('programs').update({ visible_client: next }).eq('id', programId)
    if (error) {
      setProgram(p => ({ ...p, visible_client: !next }))
      alert('Erreur : ' + error.message)
      return
    }
    // Passer un programme client en visible = le mettre en ligne : on propose de prévenir le client.
    if (next && !isTemplate && program.athlete_id) {
      demanderNotification({ athleteIds: [program.athlete_id], kind: 'program', title: program.title })
    }
  }

  const toggleSessionVisible = async (id) => {
    const seance = sessions.find(s => s.id === id)
    if (!seance) return
    const next = seance.visible_client === false
    setSessions(prev => prev.map(s => s.id === id ? { ...s, visible_client: next } : s))
    const { error } = await supabase.from('program_sessions').update({ visible_client: next }).eq('id', id)
    if (error) {
      setSessions(prev => prev.map(s => s.id === id ? { ...s, visible_client: !next } : s))
      alert('Erreur : ' + error.message)
      return
    }
    // Séance d'un programme client rendue visible (et programme lui-même visible) = mise en ligne.
    if (next && !isTemplate && program?.athlete_id && program.visible_client !== false) {
      demanderNotification({ athleteIds: [program.athlete_id], kind: 'session', title: seance.title?.trim() || program.title })
    }
  }

  const toggleProgramAvailable = async () => {
    if (!program) return
    const next = !program.available_to_clients
    setTogglingAvailable(true)
    setProgram(p => ({ ...p, available_to_clients: next }))
    const { error } = await supabase.from('programs').update({ available_to_clients: next }).eq('id', programId)
    setTogglingAvailable(false)
    if (error) {
      setProgram(p => ({ ...p, available_to_clients: !next }))
      alert('Erreur : ' + error.message)
      return
    }
    if (next) demanderNotification({ tous: true, kind: 'program_available', title: program.title, programId })
  }

  // Retire la copie d'un sportif suiveur de ce template (même nettoyage en cascade que
  // removeParticipant/deleteWholeProgram, appliqué ici à une copie liée par source_program_id).
  const removeFollower = async (follower) => {
    if (!confirm(`Retirer ce programme de "${follower.athletes?.name || 'ce client'}" ? Sa copie et ses résultats seront supprimés.`)) return
    setRemovingFollowerId(follower.id)
    const { data: sess } = await supabase.from('program_sessions').select('id').eq('program_id', follower.id)
    const sessionIds = (sess || []).map(s => s.id)
    if (sessionIds.length) {
      const { data: exos } = await supabase.from('program_exercises').select('id').in('program_session_id', sessionIds)
      const exoIds = (exos || []).map(e => e.id)
      if (exoIds.length) {
        await supabase.from('exercise_performance_history').delete().in('program_exercise_id', exoIds)
        await supabase.from('program_exercise_logs').delete().in('program_exercise_id', exoIds)
        await supabase.from('program_exercises').delete().in('id', exoIds)
      }
      await supabase.from('program_completions').delete().in('program_session_id', sessionIds)
      await supabase.from('program_sessions').delete().in('id', sessionIds)
    }
    await supabase.from('programs').delete().eq('id', follower.id)
    setFollowers(prev => prev.filter(f => f.id !== follower.id))
    setRemovingFollowerId(null)
  }

  const openAddFollower = async () => {
    setShowAddFollower(true)
    setAddFollowerSearch('')
    const { data } = await supabase.from('athletes').select('id, name').neq('archived', true).order('name')
    const followerIds = new Set(followers.map(f => f.athlete_id))
    setOtherAthletesForFollower((data || []).filter(a => !followerIds.has(a.id)))
  }

  const addFollower = async (targetId) => {
    setAddingFollowerId(targetId)
    const coachId = await getCoachId()
    const copy = await cloneTemplateToAthlete({
      templateProgramId: programId, templateTitle: program.title, templateActivityType: program.activity_type,
      athleteId: targetId, coachId,
    })
    if (copy) {
      setFollowers(prev => [...prev, { id: copy.id, athlete_id: targetId, athletes: { name: otherAthletesForFollower.find(a => a.id === targetId)?.name } }])
      setOtherAthletesForFollower(prev => prev.filter(a => a.id !== targetId))
      demanderNotification({ athleteIds: [targetId], kind: 'program', title: program.title })
    }
    setAddingFollowerId(null)
  }

  // Nouvelle séance, ajoutée en fin de programme (week/day restent nuls : plus de calendrier). Ouvre
  // ensuite la nouvelle page séance (blocks) plutôt que l'ancien éditeur plein écran (setOpenId).
  const addSessionAt = async (weekNumber, dayOfWeek, mode = 'standard') => {
    const { data: s } = await supabase.from('program_sessions')
      .insert({ program_id: programId, order_index: Math.max(-1, ...sessions.map(x => x.order_index ?? 0)) + 1, title: '', week_number: weekNumber, day_of_week: dayOfWeek, activity_mode: mode })
      .select().single()
    if (s) router.push(`/programs/${athleteId}/${programId}/session/${s.id}`)
  }

  // Picker "Depuis un workout" (bouton « Depuis un workout » sous la liste) : liste chargée à la
  // demande plutôt qu'au montage de la page, ces workouts ne servant qu'à cette action ponctuelle.
  const [workoutPickerFor, setWorkoutPickerFor] = useState(null) // { week, day } ou null
  const [availableWorkouts, setAvailableWorkouts] = useState([])
  const [loadingWorkouts, setLoadingWorkouts] = useState(false)

  const openWorkoutPicker = async (week, day) => {
    setWorkoutPickerFor({ week, day })
    setLoadingWorkouts(true)
    const { data } = await supabase.from('programs')
      .select('id, title, activity_type, program_sessions(id, title, program_exercises(id))')
      .eq('is_workout', true).order('created_at', { ascending: false })
    setAvailableWorkouts(data || [])
    setLoadingWorkouts(false)
  }

  const addSessionFromWorkout = async (workout) => {
    const { week, day } = workoutPickerFor
    const srcSessionId = workout.program_sessions?.[0]?.id
    setWorkoutPickerFor(null)
    if (!srcSessionId) return
    const { data: srcSession } = await supabase.from('program_sessions')
      .select('*, program_exercises(*)').eq('id', srcSessionId).single()
    if (!srcSession) return

    const { data: newSess } = await supabase.from('program_sessions')
      .insert({
        program_id: programId, order_index: Math.max(-1, ...sessions.map(x => x.order_index ?? 0)) + 1,
        title: srcSession.title || workout.title || '', week_number: week, day_of_week: day,
        activation: srcSession.activation || null, coach_notes: srcSession.coach_notes || null,
        activation_videos: srcSession.activation_videos || [], circuits: srcSession.circuits || [],
        warmup_block: srcSession.warmup_block || null, cooldown_block: srcSession.cooldown_block || null,
        warmup_content: srcSession.warmup_content || null, cooldown_content: srcSession.cooldown_content || null,
        materiel: srcSession.materiel || null, activity_mode: srcSession.activity_mode || 'standard',
      })
      .select().single()
    if (!newSess) return

    const exos = (srcSession.program_exercises || []).sort((a, b) => a.order_index - b.order_index)
    if (exos.length) {
      await supabase.from('program_exercises').insert(exos.map(e => copieExercice(e, { program_session_id: newSess.id })))
    }
    router.push(`/programs/${athleteId}/${programId}/session/${newSess.id}`)
  }

  // Clic sur une séance déjà existante dans la grille : ouvre elle aussi la nouvelle page séance
  // (blocks), pas l'ancien éditeur — cohérent avec la création via addSessionAt ci-dessus.
  const goToSessionPage = (id) => router.push(`/programs/${athleteId}/${programId}/session/${id}`)

  // Copie faite depuis la base (séance + exercices relus en entier), pas depuis l'état de la page :
  // l'état ne garde pas toutes les colonnes et les transforme (champs vides en ''), ce qui faisait
  // perdre à la copie block_type, set_details & co, et un exercice sans nom faisait planter la
  // boucle de duplication multiple dès la première séance. Renvoie true si la copie a réussi.
  const duplicateSession = async (id, forcedIdx = null, opts = {}) => {
    const fail = (msg) => { if (!opts.silent) alert(msg); return false }
    const { data: src, error: readErr } = await supabase.from('program_sessions')
      .select('*, program_exercises(*)').eq('id', id).single()
    if (readErr || !src) return fail('Erreur duplication : ' + (readErr?.message || 'séance introuvable'))

    // Ce qui décrit la séance d'origine elle-même (identité, lien au template, suivi) ne se copie
    // pas. Le jour et la semaine, si : la copie apparaît à côté de l'originale, à glisser ailleurs.
    const {
      id: _id, created_at: _c, updated_at: _u, program_exercises: srcExos,
      source_session_id: _src, needs_sync: _ns, customized_at: _cu, is_coached: _co,
      ...fields
    } = src
    // Séance codée (Upper Sem 1) : la copie prend la semaine suivante de son libellé et garde son titre. Le
    // maximum est relu en base, pas dans `sessions` : la duplication multiple enchaîne les copies
    // sans re-render, l'état y serait périmé et donnerait deux fois le même numéro.
    let code = {}
    if (src.seance_lettre) {
      const { data: memeLettre } = await memePhase(supabase.from('program_sessions')
        .select('seance_numero').eq('program_id', programId).eq('seance_lettre', src.seance_lettre), src.phase_numero ?? null)
      code = { seance_numero: Math.max(0, ...(memeLettre || []).map(x => x.seance_numero ?? 0)) + 1 }
    }
    const { data: newSession, error: sessErr } = await supabase.from('program_sessions')
      .insert({
        ...fields,
        ...code,
        program_id: programId,
        order_index: forcedIdx !== null ? forcedIdx : Math.max(-1, ...sessions.map(s => s.order_index ?? 0)) + 1,
        title: src.seance_lettre ? (src.title || '') : (src.title ? `${src.title} (copie)` : ''),
      })
      .select().single()
    if (sessErr || !newSession) return fail('Erreur duplication : ' + sessErr?.message)

    const toInsert = [...(srcExos || [])].sort((a, b) => a.order_index - b.order_index)
      .map(e => copieExercice(e, { program_session_id: newSession.id }))
    let insertedExos = []
    if (toInsert.length) {
      const { data: inserted, error: insErr } = await supabase.from('program_exercises').insert(toInsert).select()
      if (insErr) {
        // Pas de séance vide laissée derrière une copie ratée.
        await supabase.from('program_sessions').delete().eq('id', newSession.id)
        return fail('Erreur duplication des exercices : ' + insErr.message)
      }
      insertedExos = inserted || []
    }

    const newS = {
      ...newSession,
      activation_videos: newSession.activation_videos || [],
      circuits: newSession.circuits || [],
      exercises: insertedExos.length
        ? [...insertedExos].sort((a, b) => a.order_index - b.order_index).map(e => ({
          ...e, _key: e.id, sets: e.sets ?? '', reps: e.reps ?? '', kg: e.kg ?? '', rest: e.rest ?? '',
          materiel: e.materiel ?? '', video_url: e.video_url || '', superset_group: e.superset_group || null,
          pct_low: e.pct_low ?? '', pct_high: e.pct_high ?? '',
        }))
        : [emptyExo(0)],
    }
    setSessions(prev => [...prev, newS])
    if (!opts.skipOpen) router.push(`/programs/${athleteId}/${programId}/session/${newSession.id}`)
    return true
  }

  const saveTitle = async () => {
    if (!program) return
    setTitleSaving(true)
    await supabase.from('programs').update({ title: program.title }).eq('id', programId)
    setTitleSaving(false)
  }

  const saveActivityType = async (value) => {
    setProgram(p => ({ ...p, activity_type: value }))
    const { error } = await supabase.from('programs').update({ activity_type: value }).eq('id', programId)
    if (error) alert('Erreur lors de l\'enregistrement de l\'activité : ' + error.message)
  }

  // Alternative aux jours fixés séance par séance : le coach conseille juste un rythme
  // (ex: 2 séances/semaine, 48h d'écart mini), et c'est l'athlète qui choisit ses jours dans
  // son espace — utile pour les templates existants qu'on ne veut pas réorganiser séance par séance.
  const saveScheduleHint = async (field, value) => {
    setProgram(p => ({ ...p, [field]: value }))
    await supabase.from('programs').update({ [field]: value }).eq('id', programId)
  }

  // "Template" est un statut explicite (is_template) que le coach coche lui-même — un programme
  // sans sportif assigné n'apparaît pas automatiquement dans la galerie de /programs/new tant qu'il
  // n'a pas été marqué comme tel (voir demande du coach : pas tous les programmes = des templates).
  const saveIsTemplate = async (value) => {
    setProgram(p => ({ ...p, is_template: value }))
    const { error } = await supabase.from('programs').update({ is_template: value }).eq('id', programId)
    if (error) {
      setProgram(p => ({ ...p, is_template: !value }))
      alert('Erreur : ' + error.message)
    }
  }

  // Cascade partagée par deleteSession (une séance) et deleteSelectedSessions (plusieurs) — pas de
  // confirm() ici, chaque appelant gère sa propre confirmation (une seule pour tout le lot en bulk).
  const deleteSessionCascade = async (id) => {
    const { data: linked } = await supabase.from('program_sessions').select('id').eq('source_session_id', id)
    for (const l of (linked || [])) {
      const { data: completion } = await supabase.from('program_completions')
        .select('program_session_id').eq('program_session_id', l.id).maybeSingle()
      if (!completion) await supabase.from('program_sessions').delete().eq('id', l.id)
    }
    await supabase.from('program_sessions').delete().eq('id', id)
  }

  const deleteSession = async (id) => {
    if (!confirm('Supprimer cette séance ? Elle sera aussi supprimée chez les clients à qui ce programme est lié (sauf s\'ils l\'ont déjà validée).')) return
    await deleteSessionCascade(id)
    setSessions(prev => prev.filter(s => s.id !== id))
  }

  const deleteSelectedSessions = async () => {
    const n = selectedSessionIds.size
    if (!confirm(`Supprimer ${n} séance${n > 1 ? 's' : ''} ? Elles seront aussi supprimées chez les clients à qui ce programme est lié (sauf s'ils les ont déjà validées).`)) return
    for (const id of selectedSessionIds) await deleteSessionCascade(id)
    setSessions(prev => prev.filter(s => !selectedSessionIds.has(s.id)))
    setSelectedSessionIds(new Set())
  }

  const deleteWholeProgram = async () => {
    if (!confirm(isGroupCycle ? 'Supprimer ce cycle d\'entraînement et toutes ses séances ? Cette action est définitive.' : 'Supprimer ce programme et toutes ses séances ? Cette action est définitive.')) return

    const sessionIds = sessions.map(s => s.id)
    if (sessionIds.length) {
      const { data: exos } = await supabase.from('program_exercises').select('id').in('program_session_id', sessionIds)
      const exoIds = (exos || []).map(e => e.id)
      if (exoIds.length) {
        await supabase.from('exercise_performance_history').delete().in('program_exercise_id', exoIds)
        await supabase.from('program_exercise_logs').delete().in('program_exercise_id', exoIds)
        await supabase.from('program_exercises').delete().in('id', exoIds)
      }
      await supabase.from('program_completions').delete().in('program_session_id', sessionIds)
      await supabase.from('program_sessions').delete().in('id', sessionIds)
    }

    const { error } = await supabase.from('programs').delete().eq('id', programId)
    if (error) { alert('Erreur : ' + error.message); return }
    router.push(isGroupCycle ? `/groups/${program.group_id}` : isTemplate ? '/programs' : `/programs/${athleteId}`)
  }

  const openAddParticipant = async () => {
    setShowAddParticipant(true)
    const { data } = await supabase.from('athletes').select('id, name').neq('archived', true).order('name')
    const participantIds = new Set(participants.map(p => p.athlete_id))
    setOtherAthletes((data || []).filter(a => !participantIds.has(a.id)))
  }

  const addParticipant = async (targetId) => {
    if (!program?.group_batch_id) return
    setAddingParticipantId(targetId)
    const coachId = await getCoachId()

    const { data: sourceSessions } = await supabase
      .from('program_sessions')
      .select('*, program_exercises(*)')
      .eq('program_id', programId)
      .order('order_index')

    const { data: newProg } = await supabase.from('programs')
      .insert({
        athlete_id: targetId, title: program.title, coach_id: coachId,
        source_program_id: programId, activity_type: program.activity_type,
        group_id: program.group_id, group_batch_id: program.group_batch_id,
        visible_client: program.visible_client !== false,
      })
      .select().single()

    if (newProg) {
      for (const sess of (sourceSessions || [])) {
        const { data: newSess } = await supabase.from('program_sessions')
          .insert({
            program_id: newProg.id, order_index: sess.order_index, visible_client: sess.visible_client !== false, title: sess.title || '', source_session_id: sess.id,
            activation: sess.activation || null, coach_notes: sess.coach_notes || null,
            activation_videos: sess.activation_videos || [], circuits: sess.circuits || [],
            warmup_content: sess.warmup_content || null, cooldown_content: sess.cooldown_content || null,
            session_type: sess.session_type || null, recurring_daily_target: sess.recurring_daily_target ?? null,
            week_number: sess.week_number, day_of_week: sess.day_of_week ?? null, hidden_until_run: !!sess.hidden_until_run,
          })
          .select().single()
        if (!newSess) continue

        const exos = (sess.program_exercises || []).sort((a, b) => a.order_index - b.order_index)
        if (exos.length > 0) {
          await supabase.from('program_exercises').insert(
            exos.map(e => copieExercice(e, { program_session_id: newSess.id, source_exercise_id: e.id }))
          )
        }
      }
      setParticipants(prev => [...prev, { id: newProg.id, athlete_id: targetId, athletes: { name: otherAthletes.find(a => a.id === targetId)?.name } }])
      setOtherAthletes(prev => prev.filter(a => a.id !== targetId))
      if (program.visible_client !== false) demanderNotification({ athleteIds: [targetId], kind: 'program', title: program.title })
    }
    setAddingParticipantId(null)
  }

  const removeParticipant = async (participant) => {
    if (!confirm(`Retirer ${participant.athletes?.name || 'ce client'} de cette séance ? Sa copie et ses résultats seront supprimés.`)) return
    setRemovingParticipantId(participant.id)

    const { data: sess } = await supabase.from('program_sessions').select('id').eq('program_id', participant.id)
    const sessionIds = (sess || []).map(s => s.id)
    if (sessionIds.length) {
      const { data: exos } = await supabase.from('program_exercises').select('id').in('program_session_id', sessionIds)
      const exoIds = (exos || []).map(e => e.id)
      if (exoIds.length) {
        await supabase.from('exercise_performance_history').delete().in('program_exercise_id', exoIds)
        await supabase.from('program_exercise_logs').delete().in('program_exercise_id', exoIds)
        await supabase.from('program_exercises').delete().in('id', exoIds)
      }
      await supabase.from('program_completions').delete().in('program_session_id', sessionIds)
      await supabase.from('program_sessions').delete().in('id', sessionIds)
    }
    await supabase.from('programs').delete().eq('id', participant.id)
    setParticipants(prev => prev.filter(p => p.id !== participant.id))
    setRemovingParticipantId(null)
  }

  const inp ={ border: '1px solid var(--border2)', borderRadius: 'var(--r)', padding: '8px 10px', fontSize: 13, outline: 'none', background: 'var(--bg2)', color: 'var(--text)', width: '100%' }
  const stepBtn = { width: 24, height: 24, borderRadius: '50%', border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text2)', fontSize: 14, fontWeight: 700, lineHeight: 1, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, flexShrink: 0 }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100svh', color: 'var(--text3)' }}>Chargement…</div>
  )

  return (
    <div className="coach-layout" style={{ background: 'var(--bg2)' }}>
      <AthletesSidebar athleteId={athleteId} date={today()} />
      <div className="coach-main" style={{ paddingBottom: 60 }}>

        {/* Header */}
        <div style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)', padding: '14px 16px', position: 'sticky', top: 0, zIndex: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* router.back() plutôt qu'un href fixe : cette page est atteignable depuis plusieurs
                endroits (liste des programmes, mais aussi un groupe via son programme lié) —
                un lien fixe vers /programs ramenait toujours à la liste complète même en venant
                d'un groupe, au lieu d'y revenir (retour terrain). */}
            <button onClick={() => { if (guardNavigation({ preventDefault() {} })) router.back() }} style={{ fontSize: 22, color: 'var(--text2)', textDecoration: 'none', background: 'none', border: 'none', cursor: 'pointer', padding: 0, lineHeight: 1 }}>←</button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <input
                value={program?.title || ''}
                onChange={e => setProgram(p => ({ ...p, title: e.target.value }))}
                onBlur={saveTitle}
                onKeyDown={e => e.key === 'Enter' && e.target.blur()}
                style={{ fontFamily: 'var(--font-title)', fontWeight: 700, fontSize: 19, border: 'none', outline: 'none', background: 'transparent', width: '100%', color: 'var(--title)' }}
                placeholder={isGroupCycle ? 'Nom du cycle' : 'Nom du programme'}
              />
              {titleSaving && <div style={{ fontSize: 12, color: 'var(--text3)' }}>Enregistrement…</div>}
              <div style={{ fontSize: 12, color: 'var(--text3)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                {isGroupCycle
                  ? <><UsersThree size={11} /> Cycle d&apos;entraînement</>
                  : isTemplate ? <><ClipboardText size={11} /> {program?.is_template ? 'Template' : 'Brouillon'}</> : athlete?.name} · {sessions.length} séance{sessions.length !== 1 ? 's' : ''}
              </div>
              <ActivityTypeSelect
                value={program?.activity_type || 'Musculation 🏋️'}
                onChange={saveActivityType}
                style={{ marginTop: 6 }}
                inputStyle={{ fontSize: 12, fontWeight: 600, borderRadius: 20, color: 'var(--text2)', padding: '4px 10px' }}
              />
            </div>
            {isGroupCycle ? (
              <button onClick={duplicateGroupCycleAsProgram} disabled={duplicatingAsProgram}
                title="Créer un programme indépendant, identique à ce cycle, réutilisable en dehors du groupe"
                style={{
                  background: 'none', border: '1px solid var(--border2)', color: 'var(--text2)',
                  borderRadius: 'var(--r)', padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: duplicatingAsProgram ? 'default' : 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4,
                }}>
                <CopySimple size={12} /> {duplicatingAsProgram ? 'Duplication…' : 'Dupliquer en programme'}
              </button>
            ) : !isTemplate ? (
              <button onClick={duplicateGroupCycleAsProgram} disabled={duplicatingAsProgram || !program}
                title="Créer une copie de ce programme dans Programmes, réutilisable pour d'autres clients"
                style={{
                  background: 'none', border: '1px solid var(--border2)', color: 'var(--text2)',
                  borderRadius: 'var(--r)', padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: duplicatingAsProgram ? 'default' : 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4,
                }}>
                <CopySimple size={12} /> {duplicatingAsProgram ? 'Duplication…' : 'Dupliquer en modèle'}
              </button>
            ) : (
              <button onClick={() => saveIsTemplate(!program?.is_template)}
                title={program?.is_template ? 'Retirer de la galerie de templates' : 'Proposer ce programme comme template réutilisable'}
                style={{
                  background: program?.is_template ? 'var(--green-light)' : 'none',
                  border: `1px solid ${program?.is_template ? 'var(--green)' : 'var(--border2)'}`,
                  color: program?.is_template ? 'var(--green)' : 'var(--text3)',
                  borderRadius: 'var(--r)', padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4,
                }}>
                <ClipboardText size={12} weight={program?.is_template ? 'fill' : 'regular'} /> {program?.is_template ? 'Modèle' : 'En faire un modèle'}
              </button>
            )}
            <button onClick={deleteWholeProgram} title="Supprimer le programme"
              style={{ background: 'none', border: '1px solid var(--border2)', borderRadius: 'var(--r)', padding: '6px 10px', fontSize: 12, fontWeight: 700, color: '#DC2626', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Trash size={12} /> Supprimer
            </button>
          </div>
        </div>

        {/* Stats — Azeoo affiche ces champs en lecture seule avec un bouton "Edit" séparé ; ici ils
            restent éditables en place, cohérent avec le reste de l'app (pas de flux d'édition à part). */}
        <div style={{ margin: '12px 16px 0', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 4 }}>Durée</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <input type="number" min="0" placeholder="—" defaultValue={program?.duration_weeks ?? ''}
                  onBlur={e => saveScheduleHint('duration_weeks', e.target.value ? parseInt(e.target.value) : null)}
                  style={{ width: 40, border: 'none', borderBottom: '1px dashed var(--border2)', background: 'transparent', fontSize: 14, fontWeight: 700, color: 'var(--text)', outline: 'none', padding: '2px 0' }} />
                <span style={{ fontSize: 12, color: 'var(--text3)' }}>semaines</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 4 }}>Niveau</div>
              <select value={program?.level || ''} onChange={e => saveScheduleHint('level', e.target.value || null)}
                style={{ border: 'none', borderBottom: '1px dashed var(--border2)', background: 'transparent', fontSize: 14, fontWeight: 700, color: 'var(--text)', outline: 'none', padding: '2px 0' }}>
                <option value="">—</option>
                {PROGRAM_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 4 }}>Objectif</div>
              <input placeholder="—" defaultValue={program?.goal || ''}
                onBlur={e => saveScheduleHint('goal', e.target.value.trim() || null)}
                style={{ width: 140, border: 'none', borderBottom: '1px dashed var(--border2)', background: 'transparent', fontSize: 14, fontWeight: 700, color: 'var(--text)', outline: 'none', padding: '2px 0' }} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 4 }}>Matériel</div>
              <input placeholder="—" defaultValue={program?.equipment || ''}
                onBlur={e => saveScheduleHint('equipment', e.target.value.trim() || null)}
                style={{ width: 140, border: 'none', borderBottom: '1px dashed var(--border2)', background: 'transparent', fontSize: 14, fontWeight: 700, color: 'var(--text)', outline: 'none', padding: '2px 0' }} />
            </div>
          </div>

          {isTemplate && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--text3)', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><ClipboardText size={11} /> Phase précédente conseillée :</span>
              <select value={program?.previous_phase_program_id || ''}
                onChange={e => saveScheduleHint('previous_phase_program_id', e.target.value || null)}
                style={{ maxWidth: 200, padding: '2px 6px', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 12, outline: 'none', background: 'var(--bg2)', color: 'var(--text)' }}>
                <option value="">Aucune</option>
                {otherTemplates.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: isTemplate ? 8 : 14, paddingTop: isTemplate ? 0 : 12, borderTop: isTemplate ? 'none' : '1px solid var(--border)', fontSize: 12, color: 'var(--text3)', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><CalendarBlank size={11} /> Rythme conseillé :</span>
            <input type="number" min="1" max="7" placeholder="X" value={program?.recommended_sessions_per_week ?? ''}
              onChange={e => saveScheduleHint('recommended_sessions_per_week', e.target.value ? parseInt(e.target.value) : null)}
              style={{ width: 44, boxSizing: 'border-box', padding: '2px 4px', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 12, outline: 'none', background: 'var(--bg2)', color: 'var(--text)', textAlign: 'center' }} />
            <span>séances/sem., mini</span>
            <input type="number" min="0" placeholder="48" value={program?.min_hours_between_sessions ?? ''}
              onChange={e => saveScheduleHint('min_hours_between_sessions', e.target.value ? parseInt(e.target.value) : null)}
              style={{ width: 44, boxSizing: 'border-box', padding: '2px 4px', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 12, outline: 'none', background: 'var(--bg2)', color: 'var(--text)', textAlign: 'center' }} />
            <span>h d&apos;écart</span>
          </div>
        </div>

        {!isTemplate && program?.group_batch_id && (
          <div style={{ margin: '12px 16px 0', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', flex: 1, display: 'flex', alignItems: 'center', gap: 4 }}>
                <UsersThree size={12} /> Participants ({participants.length})
              </div>
              <button onClick={openAddParticipant} style={{ background: 'none', border: 'none', color: 'var(--green)', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
                + Ajouter un client
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {participants.map(p => (
                <div key={p.id} style={{
                  display: 'flex', alignItems: 'center', gap: 6, background: p.athlete_id === athleteId ? 'var(--green-light)' : 'var(--bg2)',
                  border: '1px solid ' + (p.athlete_id === athleteId ? 'var(--green)' : 'var(--border2)'), borderRadius: 20, padding: '5px 6px 5px 12px',
                }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: p.athlete_id === athleteId ? 'var(--green)' : 'var(--text2)' }}>{p.athletes?.name || '—'}</span>
                  {p.athlete_id !== athleteId && (
                    <button onClick={() => removeParticipant(p)} disabled={removingParticipantId === p.id}
                      style={{ background: 'none', border: 'none', color: 'var(--text3)', fontSize: 15, cursor: 'pointer', padding: '0 4px', lineHeight: 1 }}>
                      {removingParticipantId === p.id ? '…' : '×'}
                    </button>
                  )}
                </div>
              ))}
            </div>
            {showAddParticipant && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--border)', display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                {otherAthletes.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--text3)', fontStyle: 'italic' }}>Tous les clients participent déjà</div>
                ) : otherAthletes.map(a => (
                  <button key={a.id} onClick={() => addParticipant(a.id)} disabled={addingParticipantId === a.id}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 'var(--r)', padding: '8px 12px', fontSize: 13, fontWeight: 600, color: 'var(--text)', cursor: 'pointer', textAlign: 'left' }}>
                    {a.name}
                    <span style={{ color: 'var(--green)', fontSize: 12 }}>{addingParticipantId === a.id ? '…' : '+ Ajouter'}</span>
                  </button>
                ))}
                <button onClick={() => setShowAddParticipant(false)} style={{ background: 'none', border: 'none', color: 'var(--text3)', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '2px 0', textAlign: 'left' }}>
                  Fermer
                </button>
              </div>
            )}
          </div>
        )}

        {!isTemplate && athlete && (objectives.length > 0 || noteBlocks.length > 0) && (
          <div style={{ margin: '12px 16px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {objectives.length > 0 && (
              <ObjectivesBlock athleteId={athlete.id} objectives={objectives} setObjectives={setObjectives} />
            )}
            {noteBlocks.map(b => (
              <div key={b.id} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', overflow: 'hidden' }}>
                {b.title && (
                  <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{b.title}</span>
                  </div>
                )}
                {b.content && (
                  <div style={{ padding: 14, fontSize: 14, color: 'var(--text)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{b.content}</div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Partage + Client(s) — pendant Ostryk du panneau "Enable sharing" / "Client(s)" d'Azeoo,
            adapté au modèle de copie (pas de lien live) : le coach active la disponibilité et voit/gère
            les sportifs qui ont une copie de ce template. */}
        {isTemplate && (
          <div style={{ margin: '12px 16px 0', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>Disponible aux clients</div>
                <div style={{ fontSize: 12, color: 'var(--text3)' }}>Visible dans la liste des programmes que les clients peuvent démarrer eux-mêmes.</div>
              </div>
              <button onClick={toggleProgramAvailable} disabled={togglingAvailable} role="switch" aria-checked={!!program?.available_to_clients}
                style={{
                  width: 40, height: 22, borderRadius: 20, border: 'none', flexShrink: 0, cursor: 'pointer', position: 'relative',
                  background: program?.available_to_clients ? 'var(--green)' : 'var(--border2)', transition: 'background 0.15s',
                }}>
                <span style={{
                  position: 'absolute', top: 2, left: program?.available_to_clients ? 20 : 2, width: 18, height: 18, borderRadius: '50%',
                  background: '#fff', transition: 'left 0.15s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                }} />
              </button>
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, fontSize: 12, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <UsersThree size={12} /> Client(s) {followers.length > 0 && `(${followers.length})`}
                </div>
                <button onClick={openAddFollower} style={{ background: 'none', border: 'none', color: 'var(--green)', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
                  + Ajouter un client
                </button>
              </div>

              {showAddFollower && (() => {
                const filtered = addFollowerSearch.trim()
                  ? otherAthletesForFollower.filter(a => a.name.toLowerCase().includes(addFollowerSearch.trim().toLowerCase()))
                  : otherAthletesForFollower
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 4, borderBottom: '1px dashed var(--border)' }}>
                    {otherAthletesForFollower.length > 5 && (
                      <input autoFocus value={addFollowerSearch} onChange={e => setAddFollowerSearch(e.target.value)}
                        placeholder="Rechercher un client…"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: '1px solid var(--border2)', borderRadius: 'var(--r)', fontSize: 13, outline: 'none', background: 'var(--bg2)', color: 'var(--text)' }} />
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                      {otherAthletesForFollower.length === 0 ? (
                        <div style={{ fontSize: 12, color: 'var(--text3)', fontStyle: 'italic' }}>Tous les clients ont déjà ce programme</div>
                      ) : filtered.length === 0 ? (
                        <div style={{ fontSize: 12, color: 'var(--text3)', fontStyle: 'italic' }}>Aucun client ne correspond à cette recherche</div>
                      ) : filtered.map(a => (
                        <button key={a.id} onClick={() => addFollower(a.id)} disabled={addingFollowerId === a.id}
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 'var(--r)', padding: '8px 12px', fontSize: 13, fontWeight: 600, color: 'var(--text)', cursor: 'pointer', textAlign: 'left' }}>
                          {a.name}
                          <span style={{ color: 'var(--green)', fontSize: 12 }}>{addingFollowerId === a.id ? '…' : '+ Ajouter'}</span>
                        </button>
                      ))}
                    </div>
                    <button onClick={() => setShowAddFollower(false)} style={{ background: 'none', border: 'none', color: 'var(--text3)', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '2px 0', textAlign: 'left' }}>
                      Fermer
                    </button>
                  </div>
                )
              })()}

              {followers.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text3)', fontStyle: 'italic' }}>Aucun client n&apos;a encore ce programme.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {followers.map(f => (
                    <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 'var(--r)', padding: '8px 10px' }}>
                      <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{f.athletes?.name || '—'}</span>
                      <Link href={`/programs/${f.athlete_id}/${f.id}`} style={{ fontSize: 12, fontWeight: 600, color: 'var(--green)', textDecoration: 'none' }}>Voir</Link>
                      <button onClick={() => removeFollower(f)} disabled={removingFollowerId === f.id}
                        style={{ background: 'none', border: 'none', color: '#DC2626', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                        {removingFollowerId === f.id ? '…' : 'Retirer'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sessions.some(s => s.needs_sync) && (
                <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 13, color: 'var(--text2)' }}>
                    Une séance a été modifiée après que des clients ont programmé ce programme :
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                      {sessions.filter(s => s.needs_sync).map(s => (
                        <li key={s.id} style={{ fontWeight: 600 }}>{s.title || 'Séance sans titre'}</li>
                      ))}
                    </ul>
                  </div>
                  <button onClick={runSync} disabled={syncing} style={{
                    alignSelf: 'flex-start', background: '#F59E0B', color: '#fff', border: 'none', borderRadius: 'var(--r)',
                    padding: '9px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  }}>
                    {syncing ? 'Synchronisation…' : '⟳ Lancer la synchro'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Une séance récurrente vit hors calendrier (week_number/day_of_week toujours nuls, voir
            handleSave dans SessionBlockEditor) donc n'apparaîtrait sinon que noyée dans "Non
            planifiées" au bas de la grille — ce bandeau la rend facile à retrouver et rouvrir. */}
        {sessions.some(s => s.session_type === 'recurrent') && (
          <div style={{ margin: '12px 16px 0', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 'var(--rl)', background: 'var(--bg2)', border: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Repeat size={12} /> Séances récurrentes :</span>
            {sessions.filter(s => s.session_type === 'recurrent').map(s => (
              <button key={s.id} onClick={() => goToSessionPage(s.id)}
                title="Ouvrir cette séance"
                style={{ background: 'var(--bg)', border: '1px solid var(--border2)', borderRadius: 20, padding: '4px 10px', fontSize: 12, fontWeight: 600, color: 'var(--text2)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {s.title || `Séance ${sessions.indexOf(s) + 1}`}
              </button>
            ))}
          </div>
        )}

        {!isTemplate && (
          <div style={{ margin: '12px 16px 0', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)', padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>Visible par le client</div>
              <div style={{ fontSize: 12, color: 'var(--text3)' }}>
                {program?.visible_client === false
                  ? 'Programme masqué : le client ne le voit pas. Vous pouvez toujours lancer ses séances.'
                  : "L'œil de chaque séance permet de masquer les séances de 1:1."}
              </div>
            </div>
            <button onClick={toggleProgramVisible} role="switch" aria-checked={program?.visible_client !== false} aria-label="Programme visible par le client"
              style={{
                width: 40, height: 22, borderRadius: 20, border: 'none', flexShrink: 0, cursor: 'pointer', position: 'relative',
                background: program?.visible_client !== false ? 'var(--green)' : 'var(--border2)', transition: 'background 0.15s',
              }}>
              <span style={{
                position: 'absolute', top: 2, left: program?.visible_client !== false ? 20 : 2, width: 18, height: 18, borderRadius: '50%',
                background: '#fff', transition: 'left 0.15s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
              }} />
            </button>
          </div>
        )}

        <SessionList
          sessions={sessions}
          onAdd={mode => addSessionAt(null, null, mode)}
          onAddFromWorkout={() => openWorkoutPicker(null, null)}
          onOpenSession={goToSessionPage}
          onApplyLayout={applyLayout}
          onDuplicateSession={duplicateFromChip}
          onToggleVisible={isGroupCycle ? undefined : toggleSessionVisible}
          selectedIds={selectedSessionIds}
          doneDates={doneDates}
          onToggleSelect={toggleSessionSelected}
        />

        {selectedSessionIds.size > 0 && (
          <div style={{
            position: 'sticky', bottom: 12, zIndex: 50, margin: '12px 16px 0',
            background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--rl)',
            boxShadow: '0 4px 20px rgba(0,0,0,0.12)', padding: '10px 14px',
            display: 'flex', alignItems: 'center', gap: 14,
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--green)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, flexShrink: 0 }}>
                {selectedSessionIds.size}
              </span>
              séance{selectedSessionIds.size > 1 ? 's' : ''} sélectionnée{selectedSessionIds.size > 1 ? 's' : ''}
            </span>
            <button onClick={() => setSelectedSessionIds(new Set())} style={{ background: 'none', border: 'none', color: 'var(--text3)', fontSize: 12, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>
              Effacer la sélection
            </button>
            <div style={{ flex: 1 }} />
            <button
              onClick={() => {
                setSideBySideIds(sessions.filter(s => selectedSessionIds.has(s.id)).map(s => s.id))
                setEditingDoneIds(new Set())
                setSelectedSessionIds(new Set())
              }}
              title="Ouvrir les séances sélectionnées côte à côte"
              style={{ background: 'var(--green-light)', border: '1px solid var(--green)', color: 'var(--green)', borderRadius: 'var(--r)', padding: 8, display: 'flex', cursor: 'pointer' }}>
              <Columns size={16} />
            </button>
            <button onClick={duplicateSelectedSessions} disabled={duplicatingSelected} title="Dupliquer la sélection"
              style={{ background: 'var(--green-light)', border: '1px solid var(--green)', color: 'var(--green)', borderRadius: 'var(--r)', padding: 8, display: 'flex', cursor: 'pointer' }}>
              <CopySimple size={16} />
            </button>
            <button onClick={deleteSelectedSessions} title="Supprimer la sélection"
              style={{ background: 'none', border: '1px solid #F1B8B8', color: '#DC2626', borderRadius: 'var(--r)', padding: 8, display: 'flex', cursor: 'pointer' }}
            >
              <Trash size={16} />
            </button>
          </div>
        )}

        {/* Vue côte à côte : un SessionBlockEditor par séance sélectionnée, en panneaux de largeur
            fixe défilant horizontalement — chaque panneau gère son propre scroll vertical (voir
            son header "sticky") et se ferme indépendamment des autres via onClose (pas de
            navigation qui fermerait toute la vue). Fermer le dernier panneau ferme la vue entière. */}
        {sideBySideIds && sideBySideIds.length > 0 && (
          <div style={{ position: 'fixed', inset: 0, background: 'var(--bg2)', zIndex: 250, display: 'flex', flexDirection: 'column' }}>
            <div style={{
              background: 'var(--bg)', borderBottom: '1px solid var(--border)', padding: '10px 16px',
              display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
            }}>
              <button onClick={() => setSideBySideIds(null)} style={{ background: 'none', border: 'none', fontSize: 22, color: 'var(--text2)', cursor: 'pointer', padding: 0, lineHeight: 1, display: 'flex' }}>←</button>
              <span style={{ fontFamily: 'var(--font-title)', color: 'var(--title)', fontWeight: 700, fontSize: 15 }}>
                Retour au programme
              </span>
              <span style={{ fontSize: 12, color: 'var(--text3)' }}>
                — {sideBySideIds.length} séance{sideBySideIds.length > 1 ? 's' : ''} côte à côte
              </span>
            </div>
            {/* Panneaux centrés par marges auto, pas par justifyContent: 'center' : quand ils
                débordent, les marges retombent à 0 et le défilement horizontal reste complet, là
                où justifyContent couperait le début du premier panneau, hors d'atteinte. */}
            <div style={{ flex: 1, display: 'flex', overflowX: 'auto' }}>
              <div style={{ display: 'flex', margin: '0 auto', height: '100%', borderLeft: '1px solid var(--border)' }}>
              {sideBySideIds.map(id => {
                const closePanel = () => setSideBySideIds(prev => {
                  const next = (prev || []).filter(x => x !== id)
                  return next.length ? next : null
                })
                return (
                  <div key={id} style={{ width: 480, flexShrink: 0, height: '100%', overflowY: 'auto', borderRight: '1px solid var(--border)' }}>
                    {doneDates[id] && !editingDoneIds.has(id) ? (
                      <SeanceRealisee
                        sessionId={id}
                        athleteId={athleteId}
                        onEdit={() => setEditingDoneIds(prev => new Set(prev).add(id))}
                        onClose={closePanel}
                      />
                    ) : (
                      <SessionBlockEditor
                        key={versionsPanneaux[id] || 0}
                        sessionId={id}
                        backHref={`/programs/${athleteId}/${programId}`}
                        athleteId={isTemplate ? null : athleteId}
                        onClose={closePanel}
                        onExercicesPropages={ids => setVersionsPanneaux(prev => {
                          const next = { ...prev }
                          ids.forEach(x => { next[x] = (next[x] || 0) + 1 })
                          return next
                        })}
                      />
                    )}
                  </div>
                )
              })}
              </div>
            </div>
          </div>
        )}

      </div>
      {workoutPickerFor && (
        <div onClick={() => setWorkoutPickerFor(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg)', borderRadius: 'var(--rl)', padding: 20, width: '100%', maxWidth: 420, maxHeight: '80svh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, fontFamily: 'var(--font-title)', color: 'var(--title)', fontWeight: 700, fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}><Barbell size={16} /> Choisir une séance type</div>
              <button onClick={() => setWorkoutPickerFor(null)} style={{ background: 'none', border: 'none', fontSize: 20, color: 'var(--text3)', cursor: 'pointer', padding: '2px 4px', lineHeight: 1 }}><X size={18} /></button>
            </div>
            {loadingWorkouts ? (
              <div style={{ fontSize: 13, color: 'var(--text3)' }}>Chargement…</div>
            ) : availableWorkouts.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text3)', fontStyle: 'italic' }}>Aucune séance type dans ta bibliothèque pour l&apos;instant.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {availableWorkouts.map(w => {
                  const sess = w.program_sessions?.[0]
                  const exoCount = sess?.program_exercises?.length || 0
                  return (
                    <button key={w.id} onClick={() => addSessionFromWorkout(w)} style={{
                      textAlign: 'left', background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 'var(--r)',
                      padding: '10px 12px', cursor: 'pointer', fontFamily: 'inherit',
                    }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>{sess?.title || w.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{w.activity_type || 'Musculation 🏋️'} · {exoCount} exercice{exoCount !== 1 ? 's' : ''}</div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
