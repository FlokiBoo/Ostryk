-- Point 5 : reps écrites au niveau de l'exercice → séries (en texte). APERÇU, LECTURE SEULE, une ligne.
-- Même calcul que reps_exercice_vers_series_2026-12-01.sql. À lancer avant lui.
with ex as (
  select pe.id, pe.name, pe.program_session_id, pe.sets, pe.metrics, pe.set_details, trim(pe.reps::text) as reps,
    case when jsonb_typeof(pe.set_details) = 'array' then jsonb_array_length(pe.set_details) else 0 end as nb_el,
    case when trim(pe.sets::text) ~ '^[0-9]+$' and trim(pe.sets::text)::int between 1 and 20 then trim(pe.sets::text)::int end as nb_sets,
    pe.set_details is not null and (jsonb_typeof(pe.set_details) <> 'array'
      or exists (select 1 from jsonb_array_elements(pe.set_details) d where jsonb_typeof(d) <> 'object')) as illisible
  from program_exercises pe
  where not (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null) and coalesce(trim(pe.reps::text), '') <> ''
),
cas as (
  select ex.*,
    -- « 10/12/15 » : une valeur par série. « 10 / Côté », « 8 Allers-retours / côté » : un seul texte.
    m.morceaux, coalesce(array_length(m.morceaux, 1), 0) >= 2
      and not exists (select 1 from unnest(m.morceaux) x where x !~ '^[0-9]+(\s*-\s*[0-9]+)?$') as par_serie,
    -- Séries affichées par l'éditeur : `sets`, sans jamais en retirer d'existante.
    case when ex.nb_el = 0 then ex.nb_sets else greatest(ex.nb_el, coalesce(ex.nb_sets, 0)) end as n
  from ex cross join lateral (select regexp_split_to_array(ex.reps, '\s*/\s*') as morceaux) m
),
decision as (
  select c.*,
    case
      when c.illisible then 'à lister : séries illisibles'
      when c.n is null then 'à lister : nombre de séries inconnu'
      when c.par_serie and array_length(c.morceaux, 1) <> c.n then 'à lister : ' || array_length(c.morceaux, 1) || ' valeurs pour ' || c.n || ' séries'
      when not exists (select 1 from generate_series(1, c.n) i
                       where coalesce(c.set_details -> (i - 1) -> 'values' ->> 'reps', '') = '') then 'rien à faire'
      when c.nb_el = 0 then 'à compléter : séries créées'
      when c.n > c.nb_el then 'à compléter : séries vides remplies et ajoutées jusqu''à sets'
      else 'à compléter : séries vides remplies'
    end as decision
  from cas c
)
select
  (select jsonb_object_agg(decision, nb) from (select decision, count(*) as nb from decision group by 1) t) as exercices_par_decision,
  (select count(*) from program_exercises pe where not (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null) and coalesce(trim(pe.kg::text), '') <> '') as exercices_avec_kg_niveau_exercice_non_traites,
  (select jsonb_agg(t) from (
     select d.reps, d.n as series, d.par_serie, count(*) as nb
     from decision d where d.decision like 'à compléter%' group by 1, 2, 3 order by count(*) desc limit 30) t) as a_completer_30_formats,
  -- Formats lus comme « une valeur par série » (10/12/15) : à vérifier, « 8 / 8 » peut vouloir dire « par côté »
  (select jsonb_agg(t) from (
     select d.reps, d.n as series, count(*) as nb, min(d.name) as exemple
     from decision d where d.decision like 'à compléter%' and d.par_serie group by 1, 2 order by count(*) desc) t) as a_completer_reparti_par_serie,
  (select jsonb_agg(t) from (
     select d.decision, a.name as sportif, p.title as programme, ps.title as seance, d.name as exercice, d.reps, d.sets, d.nb_el as series_existantes, d.id
     from decision d
     left join program_sessions ps on ps.id = d.program_session_id
     left join programs p on p.id = ps.program_id
     left join athletes a on a.id = p.athlete_id
     where d.decision like 'à lister%'
     order by d.decision, a.name, d.name) t) as a_lister;
