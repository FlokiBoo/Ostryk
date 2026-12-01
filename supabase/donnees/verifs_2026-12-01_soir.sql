-- Vérifications du 2026-12-01 au soir. LECTURE SEULE (SELECT uniquement), une seule ligne.
with
-- 1. Pointet : les deux fiches, et toutes les tables qui les référencent (clé étrangère vers athletes)
fiches as (
  select a.id, a.name, a.archived, a.auth_user_id, a.stripe_customer_id, a.stripe_subscription_id, a.subscription_status
  from athletes a
  where a.id in ('9594f839-019b-4e4a-bde2-2570fbf86404', '4fdb8ea0-af62-4142-8f76-9b5272725a75')
),
fk as (
  select c.conrelid::regclass::text as tbl, att.attname as col, c.confdeltype as regle
  from pg_constraint c
  join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass and array_length(c.conkey, 1) = 1
),
-- A. Colonnes retirées (copie backup_colonnes_vides_2026_12_01 = mesures d'avant)
cv as (
  select b.id, b.metrics as avant, pe.metrics as apres, pe.set_details
  from backup_colonnes_vides_2026_12_01 b join program_exercises pe on pe.id = b.id
),
cv_cols as (
  select cv.id, m.k, cv.apres ? m.k as encore_la,
    exists (select 1 from jsonb_array_elements(case when jsonb_typeof(cv.set_details) = 'array' then cv.set_details else '[]'::jsonb end) d
            where coalesce(d -> 'values' ->> m.k, '') <> '') as prescrit,
    exists (select 1 from program_exercise_sets st where st.program_exercise_id = cv.id and (
              case m.k
                when 'reps' then coalesce(to_jsonb(st) ->> 'reps_done', '') <> '' or coalesce(to_jsonb(st) ->> 'reps_prescribed', '') <> ''
                else coalesce(to_jsonb(st) ->> 'kg_done', '') <> '' or coalesce(to_jsonb(st) ->> 'kg_prescribed', '') <> ''
              end)) as realise
  from cv, jsonb_array_elements_text(cv.avant) as m(k)
  where m.k in ('reps', 'kg')
),
-- B. Séries AJOUTÉES par le point 5 (au-delà de la longueur d'avant), sur des séances déjà réalisées
p5 as (
  select b.id, pe.program_session_id,
    coalesce(jsonb_array_length(case when jsonb_typeof(b.set_details) = 'array' then b.set_details end), 0) as nb_avant,
    coalesce(jsonb_array_length(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details end), 0) as nb_apres
  from backup_reps_exercice_2026_12_01 b join program_exercises pe on pe.id = b.id
),
fait as (  -- une valeur réalisée par un sportif, quelle que soit la mesure
  select st.program_exercise_id, st.athlete_id, st.set_index
  from program_exercise_sets st
  where coalesce(to_jsonb(st) ->> 'reps_done', '') <> '' or coalesce(to_jsonb(st) ->> 'kg_done', '') <> ''
     or coalesce(to_jsonb(st) ->> 'sec_done', '') <> '' or coalesce(st.values_done::text, 'null') not in ('null', '{}')
),
seances_faites as (
  select distinct pe.program_session_id, f.athlete_id
  from fait f join program_exercises pe on pe.id = f.program_exercise_id
)
select
  -- 1. Pointet
  (select jsonb_agg(jsonb_build_object(
      'fiche', f.name, 'archivee', f.archived,
      'auth_users', (select count(*) from auth.users u where u.id = f.auth_user_id),
      'stripe_customer_id_renseigne', f.stripe_customer_id is not null,
      'stripe_subscription_id_renseigne', f.stripe_subscription_id is not null,
      'subscription_status', f.subscription_status,
      'tables', (select jsonb_object_agg(fk.tbl || '.' || fk.col || case fk.regle when 'c' then ' (cascade)' when 'n' then ' (mis à null)' when 'd' then ' (défaut)' else ' (BLOQUE)' end, x.n)
                 from fk cross join lateral (select (xpath('/row/n/text()', query_to_xml(
                   format('select count(*) as n from %s where %I = %L', fk.tbl, fk.col, f.id), false, true, '')))[1]::text::int as n) x
                 where x.n > 0)) order by f.archived)
   from fiches f) as pointet_fiches,
  -- 3. Tailles (offre Free : 500 Mo de base)
  pg_size_pretty(pg_total_relation_size('public.backup_reps_exercice_2026_12_01')) as taille_backup_reps_exercice,
  pg_size_pretty(pg_total_relation_size('public.backup_colonnes_vides_2026_12_01')) as taille_backup_colonnes_vides,
  pg_size_pretty(pg_database_size(current_database())) as taille_base_totale,
  -- A. Contrôle du retrait des colonnes vides : 0 et 0 attendus
  (select count(distinct id) from cv_cols where encore_la and not prescrit and not realise) as a_exercices_colonne_vide_encore_la,
  (select count(distinct id) from cv_cols where not encore_la and (prescrit or realise)) as a_exercices_colonne_retiree_avec_valeur,
  -- B. Effet de bord du point 5
  (select coalesce(sum(nb_apres - nb_avant), 0) from p5 where nb_apres > nb_avant) as b_series_ajoutees_total,
  (select coalesce(sum(p5.nb_apres - p5.nb_avant), 0) from p5
     where p5.nb_apres > p5.nb_avant and exists (select 1 from seances_faites s where s.program_session_id = p5.program_session_id)) as b_series_ajoutees_sur_seances_realisees,
  (select count(distinct p5.id) from p5
     where p5.nb_apres > p5.nb_avant and exists (select 1 from seances_faites s where s.program_session_id = p5.program_session_id)) as b_exercices_concernes,
  (select count(distinct s.athlete_id) from p5 join seances_faites s on s.program_session_id = p5.program_session_id
     where p5.nb_apres > p5.nb_avant) as b_sportifs_concernes,
  (select count(*) from p5 join fait f on f.program_exercise_id = p5.id
     where p5.nb_apres > p5.nb_avant and f.set_index > p5.nb_avant) as b_series_ajoutees_qui_ont_deja_une_saisie,
  -- C. Tempo « source unique » : appliqué si plus aucune série ne porte de clé tempo
  (select count(*) from program_exercises pe, jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
     where d ? 'tempo') as c_series_avec_tempo_restant,
  (select count(*) from program_exercises where coalesce(tempo, '') <> '') as c_exercices_avec_tempo,
  -- D. Heure d'exécution des blocs (copies faites au début de chaque bloc), heure de Paris
  (select min(copie_le) at time zone 'Europe/Paris' from backup_reps_exercice_2026_12_01) as d_point5_lance_a,
  (select min(copie_le) at time zone 'Europe/Paris' from backup_colonnes_vides_2026_12_01) as d_colonnes_vides_lance_a;
