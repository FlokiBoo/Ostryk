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
-- Se contrôle elle-même : photo des séries à convertir, conversion, puis comparaison dans la MÊME
-- transaction. Au moindre écart, une exception annule tout (aucune donnée modifiée).
-- Une charge ou une durée écrite en texte (« 80 », « 82,5 ») est convertie en nombre.

begin;

-- Photo : séries encore à l'ancien format (sans `values`).
create temp table _photo on commit drop as
select pe.id, x.i, d->>'reps' as reps, d->>'kg' as kg, d->>'sec' as sec
from program_exercises pe,
  jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) with ordinality as x(d, i)
where not (d ? 'values');

-- Nombre écrit en nombre ou en texte (« 80 », « 82,5 ») → numeric ; sinon null.
create or replace function pg_temp.nombre(v jsonb) returns numeric language sql immutable as $f$
  select case
    when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric
    when jsonb_typeof(v) = 'string' and trim(v #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then replace(trim(v #>> '{}'), ',', '.')::numeric
  end
$f$;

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
    exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d where pg_temp.nombre(d->'sec') is not null) as a_sec,
    exists (select 1 from jsonb_array_elements(coalesce(pe.set_details, '[]')) d where pg_temp.nombre(d->'kg') is not null) as a_kg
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
    where x.v in ('kg', 'sec')
  ) cols
)
from unites
where pe.id = unites.id;

-- B2. set_details[i] : values depuis les anciennes clés (sec → hold_s), puis retrait de ces clés.
--     Les séries déjà écrites par le nouveau code (qui ont `values`) ne sont pas touchées.
--     La note de série (set_details[i].note) reste où elle est.
update program_exercises pe
set set_details = (
  select jsonb_agg(
    case when d ? 'values' then d else
      (d - 'reps' - 'kg' - 'sec' - 'unites')
        || jsonb_build_object('values', jsonb_strip_nulls(jsonb_build_object(
             'reps', nullif(d->>'reps', ''),
             'kg', pg_temp.nombre(d->'kg'),
             'hold_s', pg_temp.nombre(d->'sec')
           )))
    end
    order by i)
  from jsonb_array_elements(pe.set_details) with ordinality as x(d, i)
)
where jsonb_typeof(pe.set_details) = 'array' and jsonb_array_length(pe.set_details) > 0
  and exists (select 1 from jsonb_array_elements(pe.set_details) d
              where not (d ? 'values') and (d ? 'reps' or d ? 'kg' or d ? 'sec' or d ? 'unites'));

-- Contrôle : chaque série photographiée retrouve exactement ses valeurs dans `values`,
-- et plus aucune série ne garde d'ancienne clé. Sinon, tout est annulé.
do $c$
declare
  ecarts int;
  restes int;
begin
  select count(*) into ecarts
  from _photo c
  join program_exercises pe on pe.id = c.id
  cross join lateral (select pe.set_details -> (c.i::int - 1) -> 'values' as v) s
  where coalesce(nullif(c.reps, ''), '∅') is distinct from coalesce(s.v->>'reps', '∅')
     or pg_temp.nombre(to_jsonb(c.kg)) is distinct from (s.v->>'kg')::numeric
     or pg_temp.nombre(to_jsonb(c.sec)) is distinct from (s.v->>'hold_s')::numeric;
  select count(*) into restes
  from program_exercises pe, jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
  where d ? 'reps' or d ? 'kg' or d ? 'sec' or d ? 'unites';
  if ecarts > 0 or restes > 0 then
    raise exception 'Contrôle échoué : % série(s) avec une valeur différente, % série(s) avec une ancienne clé. Migration annulée, rien n''a été modifié.', ecarts, restes;
  end if;
  raise notice 'Contrôle OK : % séries converties à l''identique.', (select count(*) from _photo);
  -- Charge / durée écrite en texte non numérique (ex. « PDC ») : pas de nombre possible, valeur
  -- abandonnée. Signalé pour relecture (0 attendu : l'éditeur n'a jamais écrit que des nombres).
  raise notice 'Charges ou durées non numériques abandonnées : %', (
    select count(*) from _photo
    where (coalesce(kg, '') <> '' and pg_temp.nombre(to_jsonb(kg)) is null)
       or (coalesce(sec, '') <> '' and pg_temp.nombre(to_jsonb(sec)) is null));
end
$c$;

commit;

-- Répartition obtenue (lecture seule, après coup) :
--   select metrics, count(*) from program_exercises group by 1 order by 2 desc;
