import { supabaseAdmin } from '@/lib/supabase-admin'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function POST(request, { params }) {
  const { token } = await params
  const { exercises, date, activityMode } = await request.json()
  if (!token) return NextResponse.json({ error: 'token requis' }, { status: 400 })

  const { data: athlete } = await supabaseAdmin.from('athletes').select('id, coach_id, auth_user_id').eq('token', token).single()
  if (!athlete) return NextResponse.json({ error: 'introuvable' }, { status: 404 })

  // Auth obligatoire : soit le sportif lui-même, soit un coach
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return cookieStore.getAll() }, setAll(cookiesToSet) { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const isOwner = athlete.auth_user_id === user.id
  let isCoach = false
  if (!isOwner) {
    const { data: coach } = await supabaseAdmin.from('coaches').select('id, is_admin').eq('id', user.id).single()
    isCoach = !!coach && athlete.coach_id === user.id
  }
  if (!isOwner && !isCoach) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const sessionDate = date || new Date().toISOString().slice(0, 10)
  const dateLabel = new Date(sessionDate + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  const { data: prog, error: progErr } = await supabaseAdmin.from('programs')
    .insert({ athlete_id: athlete.id, coach_id: athlete.coach_id, title: `Séance libre — ${dateLabel}` })
    .select().single()
  if (!prog) return NextResponse.json({ error: progErr?.message || 'erreur création programme' }, { status: 400 })

  const { data: sess } = await supabaseAdmin.from('program_sessions')
    .insert({ program_id: prog.id, order_index: 0, title: 'Séance libre', date: sessionDate, activity_mode: activityMode === 'cardio' ? 'cardio' : 'standard' })
    .select().single()
  if (!sess) return NextResponse.json({ error: 'erreur création séance' }, { status: 400 })

  const toInsert = (exercises || []).filter(e => e.name?.trim()).map((e, i) => ({
    program_session_id: sess.id, order_index: i, name: e.name.trim(),
    sets: e.sets ? parseInt(e.sets) : null,
    reps: e.reps || null,
    kg: e.kg !== '' && !isNaN(parseFloat(e.kg)) ? parseFloat(e.kg) : null,
    pace_base: e.pace_base || null,
    pct_low: e.pct_low !== '' && e.pct_low != null && !isNaN(parseFloat(e.pct_low)) ? parseFloat(e.pct_low) : null,
    pct_high: e.pct_high !== '' && e.pct_high != null && !isNaN(parseFloat(e.pct_high)) ? parseFloat(e.pct_high) : null,
  }))
  let insertedExos = []
  if (toInsert.length) {
    const { data: inserted } = await supabaseAdmin.from('program_exercises').insert(toInsert).select()
    insertedExos = inserted || []
  }

  return NextResponse.json({ program: prog, session: { ...sess, exercises: insertedExos } })
}
