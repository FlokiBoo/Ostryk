-- Vérification après la partie B : copies du 2026-12-01 et comparaison avec la base actuelle.
-- LECTURE SEULE, une seule ligne.
with b as (
  select b.*, (b.pace_base is not null or b.pct_low is not null or b.pct_high is not null or b.cardio_structure is not null) as cardio
  from backup_program_exercises_2026_12_01 b
),
s as (   -- toutes les séries de la copie
  select b.id, b.name, b.cardio, x.i, x.d
  from b, jsonb_array_elements(case when jsonb_typeof(b.set_details) = 'array' then b.set_details else '[]'::jsonb end) with ordinality as x(d, i)
),
v as (   -- kg / sec écrits dans la copie (ancien format) et s'ils sont numériques
  select s.*, k.cle, s.d->k.cle as val,
    (jsonb_typeof(s.d->k.cle) = 'number' or (jsonb_typeof(s.d->k.cle) = 'string' and trim(s.d->>k.cle) ~ '^[0-9]+([.,][0-9]+)?$')) as numerique
  from s cross join (values ('kg'), ('sec')) as k(cle)
  where not (s.d ? 'values') and s.d ? k.cle and s.d->k.cle <> 'null'::jsonb and coalesce(s.d->>k.cle, '') <> ''
),
cmp as (  -- chaque série ancien format de la copie face à la même série aujourd'hui
  select s.*, pe.id is not null as existe, a.apres,
    -- avant : valeur numérique si lisible, sinon texte brut
    case when jsonb_typeof(s.d->'kg') = 'number' then (s.d->>'kg')::numeric
         when trim(s.d->>'kg') ~ '^[0-9]+([.,][0-9]+)?$' then replace(trim(s.d->>'kg'), ',', '.')::numeric end as kg_avant,
    case when jsonb_typeof(s.d->'sec') = 'number' then (s.d->>'sec')::numeric
         when trim(s.d->>'sec') ~ '^[0-9]+([.,][0-9]+)?$' then replace(trim(s.d->>'sec'), ',', '.')::numeric end as sec_avant,
    -- après : nouveau format, ou ancien s'il n'a pas été converti
    coalesce(a.apres->'values'->'kg', a.apres->'kg') as kg_apres,
    coalesce(a.apres->'values'->'hold_s', a.apres->'values'->'sec', a.apres->'sec') as sec_apres
  from s
  left join program_exercises pe on pe.id = s.id
  cross join lateral (select pe.set_details -> (s.i::int - 1) as apres) a
  where not (s.d ? 'values')
),
num as (select cmp.*,
  case when jsonb_typeof(kg_apres) = 'number' then (kg_apres #>> '{}')::numeric end as kg_apres_n,
  case when jsonb_typeof(sec_apres) = 'number' then (sec_apres #>> '{}')::numeric end as sec_apres_n
  from cmp where existe and apres is not null)
select
  -- 1. Les copies
  (select string_agg(relname, ', ' order by relname) from pg_class where relname like 'backup_program_exercise%' and relkind = 'r') as copies_noms,
  (select count(*) from b) as copie_exercices,
  (select count(*) from program_exercises) as exercices_actuels,
  (select count(*) from backup_program_exercise_sets_2026_12_01) as copie_sets_lignes,
  (select count(*) from program_exercise_sets) as sets_lignes_actuelles,
  (select count(*) from b where metrics is not null) as copie_exercices_avec_metrics,
  (select count(*) from s where d ? 'values') as copie_series_nouveau_format,
  (select count(*) from s where not (d ? 'values')) as copie_series_ancien_format,
  (select count(*) from s where not (d ? 'values') and cardio) as copie_series_ancien_format_cardio,
  -- 2. Valeurs non numériques dans la copie
  (select count(*) from v where not numerique and not cardio) as copie_non_num_muscu,
  (select count(*) from v where not numerique and cardio) as copie_non_num_cardio,
  (select jsonb_agg(t) from (
     select cle, val as valeur, cardio, count(*) as nb, min(name) as exemple
     from v where not numerique group by cle, val, cardio order by count(*) desc limit 20) t) as copie_non_num_20_exemples,
  -- 3. Copie → base actuelle (séries ancien format de la copie)
  (select count(*) from num where coalesce(nullif(d->>'reps', ''), '∅') is distinct from coalesce(apres->'values'->>'reps', apres->>'reps', '∅')) as ecarts_reps,
  (select count(*) from num where kg_avant is distinct from kg_apres_n and kg_avant is not null) as ecarts_kg,
  (select count(*) from num where sec_avant is distinct from sec_apres_n and sec_avant is not null) as ecarts_duree,
  (select count(*) from num where (kg_avant is null and coalesce(d->>'kg', '') <> '' and d->'kg' <> 'null'::jsonb and kg_apres is null)
                              or (sec_avant is null and coalesce(d->>'sec', '') <> '' and d->'sec' <> 'null'::jsonb and sec_apres is null)) as non_num_perdues,
  (select count(*) from num where d->'note' is distinct from apres->'note') as ecarts_note,
  (select count(*) from num where cardio and apres ? 'values') as cardio_series_converties,
  (select count(*) from num where cardio and d ? 'sec' and apres->'values' ? 'hold_s') as cardio_sec_devenu_hold_s,
  (select count(*) from cmp where existe and apres is null) as series_disparues,
  (select count(*) from b join program_exercises pe on pe.id = b.id
     where coalesce(jsonb_array_length(case when jsonb_typeof(b.set_details) = 'array' then b.set_details end), 0)
        <> coalesce(jsonb_array_length(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details end), 0)) as exercices_nb_series_change,
  (select count(*) from b where not exists (select 1 from program_exercises pe where pe.id = b.id)) as exercices_supprimes_depuis_copie;
