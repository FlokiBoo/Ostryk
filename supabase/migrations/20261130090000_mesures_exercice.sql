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

begin;

-- B1. metrics, selon la règle de lib/unitesSerie.js (unitesDeSerie) :
--     unités écrites si présentes, sinon sec (+ kg si une charge existe), sinon kg.
--     « sec » de l'éditeur actuel = maintien chronométré → hold_s.
--     reps gardé si des reps sont écrites, ou si l'exercice n'est pas un maintien.
--     Exercices cardio (allure % VMA / structure) : laissés à null, le mode cardio ne change pas.
with calc as (
  select pe.id,
    exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d where coalesce(d->>'reps', '') <> '')
      or coalesce(pe.reps::text, '') <> '' as a_reps,
    (select d->'unites' from jsonb_array_elements(coalesce(pe.set_details, '[]')) d
      where jsonb_typeof(d->'unites') = 'array' and jsonb_array_length(d->'unites') > 0 limit 1) as unites_ecrites,
    exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d where jsonb_typeof(d->'sec') = 'number') as a_sec,
    exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d where jsonb_typeof(d->'kg') = 'number') as a_kg
  from program_exercises pe
  where pe.metrics is null
    and pe.pace_base is null and pe.pct_low is null and pe.pct_high is null and pe.cardio_structure is null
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
  ) cols
)
from unites
where pe.id = unites.id;

-- B2. set_details[i] : values depuis les anciennes clés (sec → hold_s), puis retrait de ces clés.
--     Les séries déjà écrites par le code du lot 2 (qui ont `values`) ne sont pas touchées.
--     La note de série (set_details[i].note) reste où elle est.
update program_exercises pe
set set_details = (
  select jsonb_agg(
    (d - 'reps' - 'kg' - 'sec' - 'unites')
      || jsonb_build_object('values', jsonb_strip_nulls(jsonb_build_object(
           'reps', nullif(d->>'reps', ''),
           'kg', case when jsonb_typeof(d->'kg') = 'number' then d->'kg' end,
           'hold_s', case when jsonb_typeof(d->'sec') = 'number' then d->'sec' end
         )))
    order by i)
  from jsonb_array_elements(pe.set_details) with ordinality as x(d, i)
)
where jsonb_typeof(pe.set_details) = 'array' and jsonb_array_length(pe.set_details) > 0
  and exists (select 1 from jsonb_array_elements(pe.set_details) d
              where not (d ? 'values') and (d ? 'reps' or d ? 'kg' or d ? 'sec' or d ? 'unites'));

commit;

-- ════════════════════════ Contrôles (lecture seule) ════════════════════════
--
-- AVANT B, pour comparer après : photo des prescriptions actuelles.
--   create table _controle_mesures as
--   select pe.id, x.i, d->>'reps' as reps, d->>'kg' as kg, d->>'sec' as sec
--   from program_exercises pe, jsonb_array_elements(coalesce(pe.set_details, '[]')) with ordinality as x(d, i);
--
-- APRÈS B, doit renvoyer 0 ligne (valeurs identiques, sec devenu hold_s) :
--   select c.* from _controle_mesures c
--   join program_exercises pe on pe.id = c.id
--   cross join lateral (select pe.set_details -> (c.i::int - 1) -> 'values' as v) s
--   where coalesce(c.reps, '') is distinct from coalesce(s.v->>'reps', '')
--      or coalesce(c.kg, '')   is distinct from coalesce(s.v->>'kg', '')
--      or coalesce(c.sec, '')  is distinct from coalesce(s.v->>'hold_s', '');
--   puis : drop table _controle_mesures;
--
-- Répartition obtenue :
--   select metrics, count(*) from program_exercises group by 1 order by 2 desc;
