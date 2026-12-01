-- Contrôle partiel de la conversion de 10h (partie B appliquée sans contrôle) + vérifications.
-- LECTURE SEULE, une seule ligne.
-- Principe : program_exercise_sets.kg_prescribed / sec_prescribed = prescription figée par l'app au
-- moment où le sportif a saisi la série, donc AVANT la conversion pour les saisies d'avant 10h.
-- On la compare à values.kg / values.hold_s actuels de la même série (set_index commence à 1).
-- Écart légitime possible : le coach a changé la prescription après la saisie du sportif.
-- « absent aujourd'hui » peut aussi venir de l'app sportif, qui reprend les valeurs du tour
-- précédent quand le coach n'a rien prescrit pour une série.
with sets as (
  select st.*,
    coalesce((to_jsonb(st)->>'updated_at')::timestamptz, (to_jsonb(st)->>'logged_at')::timestamptz, (to_jsonb(st)->>'created_at')::timestamptz) as horodatage
  from program_exercise_sets st
),
cmp as (
  select st.id, st.set_index, st.horodatage, pe.name,
    (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null) as cardio,
    k.cle, k.prescrit,
    case when jsonb_typeof(k.actuel) = 'number' then (k.actuel #>> '{}')::numeric end as actuel_n,
    k.actuel
  from sets st
  join program_exercises pe on pe.id = st.program_exercise_id
  cross join lateral (select pe.set_details -> (st.set_index - 1) as d) s
  cross join lateral (values
    ('kg', case when trim(st.kg_prescribed::text) ~ '^-?[0-9]+([.,][0-9]+)?$' then replace(trim(st.kg_prescribed::text), ',', '.')::numeric end, coalesce(s.d->'values'->'kg', s.d->'kg')),
    ('durée', case when trim(st.sec_prescribed::text) ~ '^-?[0-9]+([.,][0-9]+)?$' then replace(trim(st.sec_prescribed::text), ',', '.')::numeric end, coalesce(s.d->'values'->'hold_s', s.d->'values'->'sec', s.d->'sec'))
  ) as k(cle, prescrit, actuel)
  where st.horodatage < timestamptz '2026-12-01 09:00:00+00'   -- 10:00 heure de Paris
    and k.prescrit is not null
)
select
  -- Fonctions utilitaires des migrations : 0 attendu
  (select count(*) from pg_proc where proname in ('_nombre_migration_2026_12_01', 'nombre') and pronamespace <> 'pg_catalog'::regnamespace) as fonctions_migration_restantes,
  -- Horodatage disponible sur program_exercise_sets
  (select string_agg(column_name, ', ') from information_schema.columns
     where table_schema = 'public' and table_name = 'program_exercise_sets' and column_name in ('updated_at', 'logged_at', 'created_at')) as colonnes_horodatage,
  (select count(*) from sets where horodatage is null) as sets_sans_horodatage,
  -- Comparaison prescription figée / valeur actuelle
  (select count(*) from cmp) as valeurs_comparees,
  (select count(*) from cmp where actuel_n = prescrit) as identiques,
  (select count(*) from cmp where actuel_n is distinct from prescrit and actuel is not null and actuel <> 'null'::jsonb) as differentes,
  (select count(*) from cmp where actuel is null or actuel = 'null'::jsonb) as absentes_aujourdhui,
  (select jsonb_object_agg(cle, nb) from (select cle || case when cardio then ' cardio' else ' muscu' end as cle, count(*) as nb from cmp group by 1) t) as comparees_par_type,
  (select jsonb_agg(t) from (
     select name as exercice, set_index as serie, cle, prescrit, actuel, horodatage
     from cmp where actuel_n is distinct from prescrit and actuel is not null and actuel <> 'null'::jsonb
     order by horodatage desc limit 20) t) as differentes_20_exemples,
  (select jsonb_agg(t) from (
     select name as exercice, set_index as serie, cle, prescrit, horodatage
     from cmp where actuel is null or actuel = 'null'::jsonb
     order by horodatage desc limit 10) t) as absentes_10_exemples,
  -- Périmètre de la remise hold_s → sec sur le cardio
  (select count(*) from program_exercises pe, jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
     where (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null) and d ? 'values') as cardio_series_a_remettre,
  (select count(*) from program_exercises pe
     where (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null)
       and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d where d ? 'values')) as cardio_exercices_a_remettre;
