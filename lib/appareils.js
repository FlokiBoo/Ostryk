import { supabaseAdmin } from '@/lib/supabase-admin'

export const MAX_APPAREILS = 2

// Enregistre un appareil validé pour un sportif, en appliquant la limite (2 par défaut, ou
// athletes.max_devices) : le plus ancien est éjecté si besoin. À n'appeler qu'une fois la preuve
// faite CÔTÉ SERVEUR (code email vérifié ici, ou activation du compte à l'instant) : la route
// acceptait auparavant n'importe quel deviceId d'une session connectée, et le code n'était
// vérifié que dans le navigateur — l'écran « Nouvel appareil » se contournait par un simple POST.
export async function enregistrerAppareil(athlete, deviceId) {
  const max = athlete.max_devices ?? MAX_APPAREILS
  const { data: existants } = await supabaseAdmin.from('athlete_devices')
    .select('id, device_id, created_at').eq('athlete_id', athlete.id).order('created_at', { ascending: true })

  const deja = (existants || []).find(d => d.device_id === deviceId)
  if (deja) {
    await supabaseAdmin.from('athlete_devices').update({ last_seen_at: new Date().toISOString() }).eq('id', deja.id)
    return { ok: true }
  }
  const aEjecter = (existants || []).slice(0, Math.max(0, (existants?.length || 0) - (max - 1)))
  if (aEjecter.length) await supabaseAdmin.from('athlete_devices').delete().in('id', aEjecter.map(d => d.id))
  const { error } = await supabaseAdmin.from('athlete_devices').insert({ athlete_id: athlete.id, device_id: deviceId })
  return error ? { error: error.message } : { ok: true }
}
