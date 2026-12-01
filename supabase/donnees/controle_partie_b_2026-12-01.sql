-- Contrôle de la partie B (20261130090000_mesures_exercice.sql) contre les copies du 2026-12-01.
-- LECTURE SEULE. À lancer juste après la partie B : tout doit valoir 0 sauf series_ancien_format_dans_copie.
-- Un écart sur un exercice modifié par le coach entre-temps (éditeur) est normal : voir le détail en 2.

-- 1. Synthèse
with avant as (
  select b.id, x.i, x.d,
    -- même conversion que la migration, recopiée ici pour ne dépendre d'aucune fonction
    case when jsonb_typeof(x.d->'kg') = 'number' then (x.d->>'kg')::numeric
         when jsonb_typeof(x.d->'kg') = 'string' and trim(x.d->>'kg') ~ '^[0-9]+([.,][0-9]+)?$' then replace(trim(x.d->>'kg'), ',', '.')::numeric end as kg,
    case when jsonb_typeof(x.d->'sec') = 'number' then (x.d->>'sec')::numeric
         when jsonb_typeof(x.d->'sec') = 'string' and trim(x.d->>'sec') ~ '^[0-9]+([.,][0-9]+)?$' then replace(trim(x.d->>'sec'), ',', '.')::numeric end as sec
  from backup_program_exercises_2026_12_01 b,
    jsonb_array_elements(case when jsonb_typeof(b.set_details) = 'array' then b.set_details else '[]'::jsonb end) with ordinality as x(d, i)
),
compare as (
  select a.*, pe.id is not null as existe, pe.set_details -> (a.i::int - 1) as apres
  from avant a left join program_exercises pe on pe.id = a.id
)
select
  (select count(*) from compare where not (d ? 'values')) as series_ancien_format_dans_copie,
  (select count(*) from compare where existe and not (d ? 'values') and (
      coalesce(nullif(d->>'reps', ''), '∅') is distinct from coalesce(apres->'values'->>'reps', '∅')
      or kg is distinct from (apres->'values'->>'kg')::numeric
      or sec is distinct from (apres->'values'->>'hold_s')::numeric
      or d->'note' is distinct from apres->'note')) as series_converties_avec_ecart,
  (select count(*) from compare where existe and d ? 'values' and d is distinct from apres) as series_deja_nouvelles_modifiees,
  (select count(*) from program_exercises pe, jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
     where not (d ? 'values') or d ? 'reps' or d ? 'kg' or d ? 'sec' or d ? 'unites') as series_encore_ancien_format,
  (select count(*) from backup_program_exercises_2026_12_01 b join program_exercises pe on pe.id = b.id
     where coalesce(jsonb_array_length(case when jsonb_typeof(b.set_details) = 'array' then b.set_details end), 0)
        <> coalesce(jsonb_array_length(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details end), 0)) as exercices_nb_series_change,
  (select count(*) from program_exercises pe
     where pe.metrics is null and pe.pace_base is null and pe.pct_low is null and pe.pct_high is null and pe.cardio_structure is null) as exercices_muscu_sans_metrics,
  (select count(*) from backup_program_exercises_2026_12_01 b where not exists (select 1 from program_exercises pe where pe.id = b.id)) as exercices_supprimes_depuis_copie,
  (select count(*) from backup_program_exercise_sets_2026_12_01) as copie_sets_lignes,
  (select count(*) from program_exercise_sets) as sets_lignes_actuelles;


-- 2. SECOURS UNIQUEMENT (écriture) : remettre set_details et metrics comme dans la copie.
-- update program_exercises pe set set_details = b.set_details, metrics = b.metrics
-- from backup_program_exercises_2026_12_01 b where b.id = pe.id;
