import { supabaseAdmin } from '@/lib/supabase-admin'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// Coach dont l'appelant relève : le coach connecté lui-même, ou le coach du sportif connecté
// (ex. un chef de groupe qui envoie un rappel depuis son espace). Sert à borner les routes qui
// reçoivent des ids de sportifs ou de programmes : avec plusieurs coachs, l'un ne doit jamais
// pouvoir atteindre les clients d'un autre — pas même l'admin, dont les coachs invités sont privés.
// → { user, coachId, estCoach, estAdmin } ou null si personne n'est connecté / rattaché.
export async function perimetreCoach() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return cookieStore.getAll() }, setAll(cookiesToSet) { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: coach } = await supabaseAdmin.from('coaches').select('id, is_admin').eq('id', user.id).maybeSingle()
  if (coach) return { user, coachId: coach.id, estCoach: true, estAdmin: !!coach.is_admin }

  const { data: athlete } = await supabaseAdmin.from('athletes').select('coach_id').eq('auth_user_id', user.id).maybeSingle()
  if (athlete?.coach_id) return { user, coachId: athlete.coach_id, estCoach: false, estAdmin: false }
  return null
}
