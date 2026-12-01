-- Vérification après le point 5 : copie backup_reps_exercice_2026_12_01 (état d'avant) face à la base.
-- LECTURE SEULE, une ligne. Attendu : copie = 3461, tout le reste à 0.
with b as (
  select b.id, case when jsonb_typeof(b.set_details) = 'array' then b.set_details else '[]'::jsonb end as avant,
    b.metrics as m_avant, pe.id is not null as existe,
    case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end as apres, pe.metrics as m_apres
  from backup_reps_exercice_2026_12_01 b left join program_exercises pe on pe.id = b.id
),
s as (  -- chaque série d'avant face à la même série aujourd'hui
  select b.id, x.i, x.d as avant, b.apres -> (x.i::int - 1) as apres
  from b, jsonb_array_elements(b.avant) with ordinality as x(d, i)
  where b.existe
)
select
  (select count(*) from b) as copie_exercices,
  (select count(*) from b where not existe) as exercices_disparus,
  (select count(*) from b where existe and jsonb_array_length(apres) < jsonb_array_length(avant)) as exercices_series_perdues,
  (select count(*) from s where (apres - 'values') is distinct from (avant - 'values')) as series_note_ou_autre_modifiee,
  (select count(*) from s, jsonb_each(coalesce(s.avant -> 'values', '{}'::jsonb)) v
     where coalesce(v.value #>> '{}', '') <> '' and s.apres -> 'values' -> v.key is distinct from v.value) as valeurs_deja_remplies_modifiees,
  (select count(*) from b, jsonb_array_elements_text(case when jsonb_typeof(m_avant) = 'array' then m_avant else '[]'::jsonb end) m
     where existe and not coalesce(m_apres ? m, false)) as colonnes_retirees,
  (select count(*) from b, jsonb_array_elements(b.apres) d
     where existe and coalesce(d -> 'values', '{}'::jsonb) = '{}'::jsonb) as series_encore_vides,
  (select jsonb_object_agg(k, nb) from (
     select coalesce((select string_agg(key, '+' order by key) from jsonb_object_keys(d -> 'values') key), '∅') as k, count(*) as nb
     from b, jsonb_array_elements(b.apres) d where existe group by 1) t) as series_par_mesures_remplies;
