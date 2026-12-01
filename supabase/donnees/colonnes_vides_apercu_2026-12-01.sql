-- Retrait des colonnes de mesure vides — APERÇU, LECTURE SEULE, une ligne.
-- Colonne « vide » = aucune valeur prescrite dans les séries (set_details[i].values) ET aucune valeur
-- réalisée ni prescription figée côté sportif (program_exercise_sets).
-- Deux périmètres comparés :
--   tous    : tous les exercices hors cardio — ATTENTION, une colonne Kg vide sur une séance pas encore
--             faite est souvent voulue (le sportif saisit sa charge) ;
--   durée   : les exercices du point 5 dont la valeur est passée en durée (hold_s), où Reps / Kg vides
--             n'ont pas de sens.
-- Jamais retiré : la dernière colonne d'un exercice (mesures vides = repli sur les défauts de l'éditeur).
with ex as (
  select pe.id, pe.name, pe.metrics, pe.set_details,
    pe.id in (select b.id from backup_reps_exercice_2026_12_01 b) as point5,
    exists (select 1 from jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
            where coalesce(d -> 'values' ->> 'hold_s', '') <> '') as a_duree
  from program_exercises pe
  where not (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null)
    and jsonb_typeof(pe.metrics) = 'array' and jsonb_array_length(pe.metrics) > 0
),
cols as (
  select ex.id, ex.name, ex.metrics, ex.point5, ex.a_duree, m.k,
    exists (select 1 from jsonb_array_elements(case when jsonb_typeof(ex.set_details) = 'array' then ex.set_details else '[]'::jsonb end) d
            where coalesce(d -> 'values' ->> m.k, '') <> '') as prescrit,
    exists (select 1 from program_exercise_sets st where st.program_exercise_id = ex.id and (
              case m.k
                when 'reps' then coalesce(to_jsonb(st) ->> 'reps_done', '') <> '' or coalesce(to_jsonb(st) ->> 'reps_prescribed', '') <> ''
                when 'kg' then coalesce(to_jsonb(st) ->> 'kg_done', '') <> '' or coalesce(to_jsonb(st) ->> 'kg_prescribed', '') <> ''
                when 'hold_s' then coalesce(to_jsonb(st) ->> 'sec_done', '') <> '' or coalesce(to_jsonb(st) ->> 'sec_prescribed', '') <> ''
                else coalesce(st.values_done ->> m.k, '') <> '' or coalesce(st.values_prescribed ->> m.k, '') <> ''
              end)) as realise
  from ex, jsonb_array_elements_text(ex.metrics) as m(k)
),
par_ex as (
  select id, name, metrics, point5, a_duree,
    jsonb_agg(k) filter (where not prescrit and not realise) as vides,
    count(*) as nb_cols,
    count(*) filter (where not prescrit and not realise) as nb_vides
  from cols group by id, name, metrics, point5, a_duree
)
select
  -- Périmètre « tous »
  (select count(*) from par_ex where nb_vides > 0) as tous_exercices_avec_colonne_vide,
  (select jsonb_object_agg(k, nb) from (select k, count(*) as nb from cols where not prescrit and not realise group by k) t) as tous_colonnes_vides_par_mesure,
  (select count(*) from par_ex where nb_vides = nb_cols) as tous_exercices_entierement_vides_non_touches,
  -- Périmètre « durée » (point 5, valeur passée en hold_s) : Reps / Kg vides
  (select count(*) from par_ex where point5 and a_duree) as duree_exercices,
  (select count(*) from par_ex where point5 and a_duree and vides ?| array['reps', 'kg']) as duree_exercices_a_nettoyer,
  (select jsonb_object_agg(k, nb) from (select k, count(*) as nb from cols where point5 and a_duree and not prescrit and not realise and k in ('reps', 'kg') group by k) t) as duree_colonnes_retirees,
  (select jsonb_agg(t) from (
     select name, metrics as avant,
       (select jsonb_agg(x order by o) from jsonb_array_elements_text(metrics) with ordinality as y(x, o) where not (vides ? x and x in ('reps', 'kg'))) as apres,
       count(*) as nb
     from par_ex where point5 and a_duree and vides ?| array['reps', 'kg']
     group by name, metrics, vides order by count(*) desc limit 20) t) as duree_20_exemples;
