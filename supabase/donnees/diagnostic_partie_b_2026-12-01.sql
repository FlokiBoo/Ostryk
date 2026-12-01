-- Diagnostic avant la partie B (20261130090000_mesures_exercice.sql). LECTURE SEULE, une seule ligne.
with ex as (
  select pe.*,
    (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null) as cardio
  from program_exercises pe
),
series as (   -- séries encore à l'ancien format
  select ex.id, ex.name, ex.cardio, x.i, x.d
  from ex, jsonb_array_elements(case when jsonb_typeof(ex.set_details) = 'array' then ex.set_details else '[]'::jsonb end) with ordinality as x(d, i)
  where not (x.d ? 'values')
),
valeurs as (  -- chaque kg / sec écrit, et s'il se convertit en nombre
  select s.id, s.name, s.cardio, k.cle, s.d->k.cle as v,
    (jsonb_typeof(s.d->k.cle) = 'number'
      or (jsonb_typeof(s.d->k.cle) = 'string' and trim(s.d->>k.cle) ~ '^[0-9]+([.,][0-9]+)?$')) as numerique
  from series s cross join (values ('kg'), ('sec')) as k(cle)
  where s.d ? k.cle and s.d->k.cle <> 'null'::jsonb and coalesce(s.d->>k.cle, '') <> ''
),
non_num as (select * from valeurs where not numerique),
reps_ex as (  -- reps écrites au niveau de l'exercice (muscu)
  select ex.id, ex.name, ex.sets, ex.reps::text as reps, ex.kg::text as kg,
    case
      when jsonb_typeof(ex.set_details) is distinct from 'array' or jsonb_array_length(ex.set_details) = 0 then 'a_sans_series'
      when not exists (select 1 from jsonb_array_elements(ex.set_details) d where coalesce(d->'values'->>'reps', d->>'reps', '') <> '') then 'b_aucune_serie_avec_reps'
      when exists (select 1 from jsonb_array_elements(ex.set_details) d where coalesce(d->'values'->>'reps', d->>'reps', '') = '') then 'c_certaines_series_sans_reps'
      else 'd_toutes_series_avec_reps'
    end as cas
  from ex
  where not ex.cardio and (coalesce(trim(ex.reps::text), '') <> '' or coalesce(trim(ex.kg::text), '') <> '')
)
select
  -- 0. État de la conversion
  (select count(*) from ex where metrics is not null) as etat_exercices_avec_metrics,
  (select count(*) from ex, jsonb_array_elements(case when jsonb_typeof(ex.set_details) = 'array' then ex.set_details else '[]'::jsonb end) d
     where d ? 'values') as etat_series_nouveau_format,
  (select count(*) from series) as etat_series_ancien_format,
  (select count(*) from pg_class where relname like 'backup_program_exercise%') as etat_copies_existantes,
  -- 1. Valeurs non numériques
  (select count(*) from non_num) as non_numeriques_total,
  (select count(*) from non_num where cardio) as non_numeriques_cardio,
  (select jsonb_agg(t) from (
     select cle, v as valeur, count(*) as nb, min(name) as exemple_exercice
     from non_num group by cle, v order by count(*) desc limit 20) t) as non_numeriques_20_exemples,
  -- 2. Cardio : séries à l'ancien format, et lesquelles portent un sec
  (select count(*) from series where cardio) as cardio_series_ancien_format,
  (select count(*) from series where cardio and d ? 'sec') as cardio_series_avec_sec,
  (select jsonb_agg(t) from (select name, d from series where cardio limit 5) t) as cardio_5_exemples,
  -- 2 bis. Muscu avec des secondes : quels exercices (pour trancher sec → hold_s)
  (select jsonb_agg(t) from (
     select name, count(*) as series_avec_sec, bool_or(d ? 'reps' and coalesce(d->>'reps', '') <> '') as avec_reps, bool_or(d ? 'kg') as avec_kg
     from series where not cardio and d ? 'sec' group by name order by count(*) desc limit 40) t) as muscu_sec_40_noms,
  (select count(distinct name) from series where not cardio and d ? 'sec') as muscu_sec_nb_noms,
  -- 2 ter. Ce que l'éditeur pourrait ne pas conserver : clés de série et séries au-delà de `sets`
  (select jsonb_object_agg(cle, nb) from (
     select k as cle, count(*) as nb from series, jsonb_object_keys(case when jsonb_typeof(d) = 'object' then d else '{}'::jsonb end) k
     group by k) t) as cles_des_series_ancien_format,
  (select count(*) from ex where not ex.cardio and jsonb_typeof(ex.set_details) = 'array'
     and jsonb_array_length(ex.set_details) > greatest(1, coalesce(nullif(regexp_replace(ex.sets::text, '\D', '', 'g'), '')::int, 1))) as exercices_plus_de_series_que_sets,
  -- 3. reps / kg au niveau de l'exercice
  (select jsonb_object_agg(cas, nb) from (select cas, count(*) as nb from reps_ex group by cas) t) as reps_exercice_par_cas,
  (select jsonb_agg(t) from (select cas, name, sets, reps, kg, id from reps_ex where cas <> 'd_toutes_series_avec_reps' order by cas, name limit 20) t) as reps_exercice_20_exemples;
