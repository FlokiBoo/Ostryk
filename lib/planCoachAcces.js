import { supabaseAdmin } from '@/lib/supabase-admin'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// Contrôle d'accès des routes coach /api/nutrition/plans/[planId]/* : le coach propriétaire du plan
// uniquement (même absence de passe-droit admin que accesAthlete). → { plan, user } ou { reponse }.
export async function accesPlanCoach(planId) {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return cookieStore.getAll() }, setAll(cookiesToSet) { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { reponse: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) }
  const { data: coach } = await supabaseAdmin.from('coaches').select('id').eq('id', user.id).maybeSingle()
  if (!coach) return { reponse: NextResponse.json({ error: 'forbidden' }, { status: 403 }) }
  const { data: plan } = await supabaseAdmin.from('nutrition_plans').select('id, coach_id').eq('id', planId).maybeSingle()
  if (!plan) return { reponse: NextResponse.json({ error: 'plan introuvable' }, { status: 404 }) }
  if (plan.coach_id !== user.id) return { reponse: NextResponse.json({ error: 'forbidden' }, { status: 403 }) }
  return { plan, user }
}
