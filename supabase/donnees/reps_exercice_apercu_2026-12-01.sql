-- Point 5 : reps / durée ET kg écrits au niveau de l'exercice → séries vides. APERÇU, LECTURE SEULE, une ligne.
-- Même calcul que reps_exercice_vers_series_2026-12-01.sql. À lancer avant lui.
with ex0 as (
  select pe.id, pe.name, pe.program_session_id, pe.sets, pe.metrics, pe.set_details,
    nullif(trim(pe.reps::text), '') as reps, nullif(trim(pe.kg::text), '') as kg,
    case when jsonb_typeof(pe.set_details) = 'array' then jsonb_array_length(pe.set_details) else 0 end as nb_el,
    case when trim(pe.sets::text) ~ '^[0-9]+$' and trim(pe.sets::text)::int between 1 and 20 then trim(pe.sets::text)::int end as nb_sets,
    pe.set_details is not null and (jsonb_typeof(pe.set_details) <> 'array'
      or exists (select 1 from jsonb_array_elements(pe.set_details) d where jsonb_typeof(d) <> 'object')) as illisible
  from program_exercises pe
  where not (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null) and (coalesce(trim(pe.reps::text), '') <> '' or coalesce(trim(pe.kg::text), '') <> '')
),
ex as (  -- séries affichées par l'éditeur : `sets`, sans jamais en retirer d'existante
  select ex0.*, case when ex0.nb_el = 0 then ex0.nb_sets else greatest(ex0.nb_el, coalesce(ex0.nb_sets, 0)) end as n,
    -- Durée (« 30s », « 20-40s », « 10sec », « 15-20" ») → hold_s ; tout le reste → reps.
    -- Exceptions → reps : « 10 Reps 2" » (contient « rep ») et « 6 x 5s » (N répétitions tenues X s).
    case when ex0.reps ~* 'rep' or ex0.reps ~* '^\s*[0-9]+\s*x\s*[0-9]' then 'reps'
         when ex0.reps ~* '[0-9]\s*(s|secs?|secondes?|")\s*$' or ex0.reps ~* 'sec' then 'hold_s' else 'reps' end as cle_reps
  from ex0
),
cas as (
  select ex.*, m_reps.parts as reps_parts, m_kg.parts as kg_parts,
    case
      when ex.reps is null then null
      when m_reps.repartir and array_length(m_reps.parts, 1) = ex.n then 'repartir'
      when m_reps.repartir then 'liste'
      else 'copie' end as reps_mode,
    case
      when ex.kg is null then null
      when m_kg.repartir and array_length(m_kg.parts, 1) = ex.n then 'repartir'
      when m_kg.repartir then 'liste'
      else 'copie' end as kg_mode
  from ex
  cross join lateral (
    select p.parts,
      -- « 10/12/15 », « 60/70/80 » : valeurs différentes → une par série. « 8 / 8 » (par côté) : recopié tel quel.
      coalesce(array_length(p.parts, 1), 0) >= 2
        and not exists (select 1 from unnest(p.parts) x where x !~ '^[0-9]+([.,][0-9]+)?(\s*-\s*[0-9]+([.,][0-9]+)?)?$')
        and (select count(distinct x) from unnest(p.parts) x) > 1 as repartir
    from (select regexp_split_to_array(ex.reps, '\s*/\s*') as parts) p) m_reps
  cross join lateral (
    select p.parts,
      -- « 10/12/15 », « 60/70/80 » : valeurs différentes → une par série. « 8 / 8 » (par côté) : recopié tel quel.
      coalesce(array_length(p.parts, 1), 0) >= 2
        and not exists (select 1 from unnest(p.parts) x where x !~ '^[0-9]+([.,][0-9]+)?(\s*-\s*[0-9]+([.,][0-9]+)?)?$')
        and (select count(distinct x) from unnest(p.parts) x) > 1 as repartir
    from (select regexp_split_to_array(ex.kg, '\s*/\s*') as parts) p) m_kg
),
decision as (
  select c.*,
    case
      when c.illisible then 'à lister : séries illisibles'
      when c.n is null then 'à lister : nombre de séries inconnu'
      when c.reps_mode = 'liste' then 'à lister : reps ' || array_length(c.reps_parts, 1) || ' valeurs pour ' || c.n || ' séries'
      when c.kg_mode = 'liste' then 'à lister : kg ' || array_length(c.kg_parts, 1) || ' valeurs pour ' || c.n || ' séries'
      when not exists (select 1 from generate_series(1, c.n) i
                       where (c.reps is not null and coalesce(c.set_details -> (i - 1) -> 'values' ->> c.cle_reps, '') = '')
                          or (c.kg is not null and coalesce(c.set_details -> (i - 1) -> 'values' ->> 'kg', '') = '')) then 'rien à faire'
      when c.nb_el = 0 then 'à compléter : séries créées'
      when c.n > c.nb_el then 'à compléter : séries vides remplies et ajoutées jusqu''à sets'
      else 'à compléter : séries vides remplies'
    end as decision
  from cas c
)
select
  (select jsonb_object_agg(decision, nb) from (select decision, count(*) as nb from decision group by 1) t) as exercices_par_decision,
  (select jsonb_object_agg(k, nb) from (
     select concat_ws(' + ', case when reps_mode is not null then cle_reps || ' ' || reps_mode end, case when kg_mode is not null then 'kg ' || kg_mode end) as k, count(*) as nb
     from decision where decision like 'à compléter%' group by 1) t) as a_completer_par_champ,
  (select jsonb_agg(t) from (
     select reps, n as series, count(*) as nb from decision where decision like 'à compléter%' and reps is not null and cle_reps = 'reps'
     group by 1, 2 order by count(*) desc limit 30) t) as vers_reps_30_formats,
  -- TOUS les formats lus comme une durée (→ hold_s) : à vérifier un par un
  (select jsonb_agg(t) from (
     select reps, reps ~ '^-?[0-9]+([.,][0-9]+)?$' as nombre, count(*) as nb, min(name) as exemple from decision where decision like 'à compléter%' and cle_reps = 'hold_s'
     group by 1, 2 order by count(*) desc) t) as vers_duree_tous_formats,
  (select jsonb_agg(t) from (
     select kg, kg ~ '^-?[0-9]+([.,][0-9]+)?$' as nombre, n as series, count(*) as nb from decision where decision like 'à compléter%' and kg is not null
     group by 1, 2, 3 order by count(*) desc) t) as kg_formats,
  (select jsonb_agg(t) from (
     select case when reps_mode = 'repartir' then 'reps ' || reps else 'kg ' || kg end as valeur, n as series, count(*) as nb, min(name) as exemple
     from decision where decision like 'à compléter%' and (reps_mode = 'repartir' or kg_mode = 'repartir')
     group by 1, 2 order by count(*) desc) t) as repartis_par_serie,
  (select jsonb_agg(t) from (
     select d.decision, a.name as sportif, p.title as programme, ps.title as seance, d.name as exercice, d.reps, d.kg, d.sets, d.nb_el as series_existantes, d.id
     from decision d
     left join program_sessions ps on ps.id = d.program_session_id
     left join programs p on p.id = ps.program_id
     left join athletes a on a.id = p.athlete_id
     where d.decision like 'à lister%'
     order by d.decision, a.name, d.name) t) as a_lister;
