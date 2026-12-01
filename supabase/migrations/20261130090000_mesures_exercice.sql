-- BROUILLON À RELIRE — LIVRAISON 2 (colonnes de mesure configurables). Rien n'est encore exécuté.
--
-- Une seule source par donnée :
--   Prescription  → program_exercises.metrics (colonnes affichées, dans l'ordre)
--                   + set_details[i].values (valeurs de chaque série, y compris celles des colonnes
--                   masquées). Les anciennes clés reps / kg / sec / unites sont retirées (partie B).
--   Réalisé       → reps_done / kg_done / sec_done restent LA source de reps / kg / hold_s
--                   (historique, records et stats les lisent : 13 fichiers). values_done ne porte
--                   QUE les autres mesures (rpe, rir, distance_m, calories, sec, pct_1rm, bpm) :
--                   jamais deux endroits pour la même valeur.
--
-- Deux parties, à exécuter à deux moments :
--   A. AVANT la mise en ligne du code du lot 2 (l'éditeur sélectionne `metrics`).
--   B. APRÈS la mise en ligne (le code lit `values` et, tant que B n'est pas passé, retrouve les
--      valeurs dans les anciennes clés en lecture seule ; il n'écrit plus jamais ces clés).

-- ════════════════════════ PARTIE A — avant déploiement ════════════════════════

alter table program_exercises
  add column if not exists metrics jsonb;

alter table program_exercise_sets
  add column if not exists values_done jsonb,
  add column if not exists values_prescribed jsonb;

comment on column program_exercises.metrics is
  'Mesures affichées, dans l''ordre des colonnes (clés de lib/mesuresSerie.js). Null = cardio (allure % VMA) ou séance pas encore migrée.';
comment on column program_exercise_sets.values_done is
  'Mesures réalisées SANS colonne dédiée (rpe, rir, distance_m, calories, sec, pct_1rm, bpm). reps / kg / hold_s restent dans reps_done / kg_done / sec_done.';
comment on column program_exercise_sets.values_prescribed is
  'Prescription figée à la saisie pour ces mêmes mesures (comme reps_prescribed / kg_prescribed / sec_prescribed).';

-- ════════════════════════ PARTIE B — après déploiement ════════════════════════
--
-- Un seul bloc DO = une seule instruction = une seule transaction, quel que soit l'outil qui
-- l'exécute. (1re tentative du 2026-11-30 : l'éditeur SQL Supabase a perdu la table temporaire
-- entre deux instructions → « relation _photo does not exist ».)
--   1. Copies permanentes de program_exercises et program_exercise_sets, faites UNE fois
--      (relancer ne les écrase pas : elles gardent l'état d'avant la toute première conversion).
--      RLS activée sans policy + droits retirés : invisibles depuis l'API.
--   2. Conversion des seules séries encore à l'ancien format → relançable sans effet.
--   3. Contrôle interne (photo en variable) : au moindre écart, exception = rien de modifié.
--   Le contrôle détaillé contre les copies est une requête séparée :
--   supabase/donnees/controle_partie_b_2026-12-01.sql

do $migration$
declare
  photo jsonb;
  ecarts int;
  restes int;
  nb_metrics int;
  nb_exercices int;
begin
  create table if not exists public.backup_program_exercises_2026_12_01 as table public.program_exercises;
  create table if not exists public.backup_program_exercise_sets_2026_12_01 as table public.program_exercise_sets;
  alter table public.backup_program_exercises_2026_12_01 enable row level security;
  alter table public.backup_program_exercise_sets_2026_12_01 enable row level security;
  revoke all on public.backup_program_exercises_2026_12_01, public.backup_program_exercise_sets_2026_12_01 from anon, authenticated;

  -- Nombre écrit en nombre ou en texte (« 80 », « 82,5 ») → numeric ; sinon null. Supprimée en fin de bloc.
  create or replace function public._nombre_migration_2026_12_01(v jsonb) returns numeric language sql immutable as $f$
    select case
      when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric
      when jsonb_typeof(v) = 'string' and trim(v #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then replace(trim(v #>> '{}'), ',', '.')::numeric
    end
  $f$;

  -- Photo des séries encore à l'ancien format, gardée en mémoire pour le contrôle interne.
  select coalesce(jsonb_agg(jsonb_build_object('id', pe.id::text, 'i', x.i, 'reps', d->>'reps', 'kg', d->>'kg', 'sec', d->>'sec')), '[]')
    into photo
  from program_exercises pe,
    jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) with ordinality as x(d, i)
  where not (d ? 'values');

  -- B1. metrics des exercices qui n'en ont pas encore, règle de lib/unitesSerie.js (unitesDeSerie) :
  --     unités écrites si présentes, sinon sec (+ kg si une charge existe), sinon kg ; « sec » → hold_s ;
  --     reps gardé si des reps sont écrites ou si l'exercice n'est pas un maintien.
  --     Lit l'ancien ET le nouveau format (cas d'une conversion partielle). Cardio : laissé à null.
  with calc as (
    select pe.id,
      exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d
              where coalesce(d->'values'->>'reps', d->>'reps', '') <> '')
        or coalesce(pe.reps::text, '') <> '' as a_reps,
      (select d->'unites' from jsonb_array_elements(coalesce(pe.set_details, '[]')) d
        where jsonb_typeof(d->'unites') = 'array' and jsonb_array_length(d->'unites') > 0 limit 1) as unites_ecrites,
      exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d
              where public._nombre_migration_2026_12_01(coalesce(d->'values'->'hold_s', d->'sec')) is not null) as a_sec,
      exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d
              where public._nombre_migration_2026_12_01(coalesce(d->'values'->'kg', d->'kg')) is not null) as a_kg
    from program_exercises pe
    where pe.metrics is null
      and pe.pace_base is null and pe.pct_low is null and pe.pct_high is null and pe.cardio_structure is null
      and jsonb_typeof(coalesce(pe.set_details, '[]')) = 'array'
  ),
  unites as (
    select id, a_reps,
      coalesce(unites_ecrites, case when a_sec and a_kg then '["sec","kg"]'::jsonb when a_sec then '["sec"]'::jsonb else '["kg"]'::jsonb end) as u
    from calc
  )
  update program_exercises pe
  set metrics = (
    select jsonb_agg(m order by rang)
    from (
      select 'reps' as m, 0 as rang where unites.a_reps or not (unites.u ? 'sec')
      union all
      select case when x.v = 'sec' then 'hold_s' else x.v end, x.n
      from jsonb_array_elements_text(unites.u) with ordinality as x(v, n)
      where x.v in ('kg', 'sec')
    ) cols
  )
  from unites
  where pe.id = unites.id;
  get diagnostics nb_metrics = row_count;

  -- B2. Séries à l'ancien format → values (sec → hold_s), anciennes clés retirées.
  --     Séries déjà au nouveau format et notes de série : intactes.
  update program_exercises pe
  set set_details = (
    select jsonb_agg(
      case when d ? 'values' then d else
        (d - 'reps' - 'kg' - 'sec' - 'unites')
          || jsonb_build_object('values', jsonb_strip_nulls(jsonb_build_object(
               'reps', nullif(d->>'reps', ''),
               'kg', public._nombre_migration_2026_12_01(d->'kg'),
               'hold_s', public._nombre_migration_2026_12_01(d->'sec')
             )))
      end
      order by i)
    from jsonb_array_elements(pe.set_details) with ordinality as x(d, i)
  )
  where jsonb_typeof(pe.set_details) = 'array' and jsonb_array_length(pe.set_details) > 0
    and exists (select 1 from jsonb_array_elements(pe.set_details) d where not (d ? 'values'));
  get diagnostics nb_exercices = row_count;

  -- Contrôle interne : chaque série photographiée retrouve ses valeurs, aucune ancienne clé ne reste.
  select count(*) into ecarts
  from jsonb_to_recordset(photo) as c(id text, i int, reps text, kg text, sec text)
  join program_exercises pe on pe.id::text = c.id
  cross join lateral (select pe.set_details -> (c.i - 1) -> 'values' as v) s
  where coalesce(nullif(c.reps, ''), '∅') is distinct from coalesce(s.v->>'reps', '∅')
     or public._nombre_migration_2026_12_01(to_jsonb(c.kg)) is distinct from (s.v->>'kg')::numeric
     or public._nombre_migration_2026_12_01(to_jsonb(c.sec)) is distinct from (s.v->>'hold_s')::numeric;
  select count(*) into restes
  from program_exercises pe, jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
  where not (d ? 'values') or d ? 'reps' or d ? 'kg' or d ? 'sec' or d ? 'unites';
  if ecarts > 0 or restes > 0 then
    raise exception 'Contrôle échoué : % série(s) avec une valeur différente, % série(s) encore à l''ancien format. Migration annulée, rien n''a été modifié.', ecarts, restes;
  end if;

  raise notice 'Contrôle OK : % séries converties dans % exercices ; metrics ajoutées à % exercices.',
    jsonb_array_length(photo), nb_exercices, nb_metrics;
  -- Charge / durée en texte non numérique (ex. « PDC ») : valeur abandonnée, signalée pour relecture.
  raise notice 'Charges ou durées non numériques abandonnées : %', (
    select count(*) from jsonb_to_recordset(photo) as c(kg text, sec text)
    where (coalesce(c.kg, '') <> '' and public._nombre_migration_2026_12_01(to_jsonb(c.kg)) is null)
       or (coalesce(c.sec, '') <> '' and public._nombre_migration_2026_12_01(to_jsonb(c.sec)) is null));

  drop function public._nombre_migration_2026_12_01(jsonb);
end
$migration$;
