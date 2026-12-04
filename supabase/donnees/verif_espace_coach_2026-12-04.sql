-- Vérification en lecture seule après la migration espace coach privé (2026-12-04). Ne modifie rien.
select
  (select count(*) from pg_policies where schemaname = 'public') as policies_total,
  (select count(*) from public.backup_rls_2026_12_04 where type = 'policy') as policies_copie,
  (select pg_get_functiondef('public.is_own_or_admin(uuid)'::regprocedure) like '%target_coach_id is null%') as fonction_modifiee,
  (select count(*) from pg_proc where proname = 'gere_programme') as fonction_gere_programme,
  (select count(*) from public.backup_programmes_coach_2026_12_04) as programmes_copies,
  (select count(*) from public.programs p join public.backup_programmes_coach_2026_12_04 b on b.id = p.id where p.coach_id is not null) as programmes_rattaches,
  (select count(*) from public.programs where coach_id is null and athlete_id is not null) as programmes_sans_coach,
  (select count(*) from pg_policies where schemaname = 'public'
     and tablename in ('movements', 'tips', 'recettes', 'aliments', 'activation_presets', 'athletes')
     and coalesce(qual, '') || coalesce(with_check, '') like '%is_admin_user%') as passe_droits_restants;
