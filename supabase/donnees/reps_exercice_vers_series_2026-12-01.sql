-- Point 5 : reps ET kg écrits au niveau de l'exercice (program_exercises.reps / .kg) recopiés dans les
-- séries vides (set_details[i].values.reps / .kg). ÉCRITURE — lancer d'abord l'aperçu
-- reps_exercice_apercu_2026-12-01.sql, et faire un export de la base.
-- Règles (identiques pour reps et kg) :
--   valeur qui ressemble à une durée (« 30s », « 20-40s », « 10sec », « 15-20" ») → values.hold_s, en texte
--     sauf nombre pur ; hold_s ajouté aux mesures s'il manque, Reps jamais ajouté pour elle ;
--   autres valeurs (« 8-10 », « AMRAP », « 10 / Côté », « 8 / 8 » par côté) → values.reps, en texte ;
--   kg → values.kg, en nombre si c'est un nombre (« 80 », « 7,5 »), sinon en texte (« PDC ») ;
--   « 10/12/15 », « 60/70/80 » (valeurs différentes) : une par série, seulement si leur nombre = le nombre
--     de séries ; sinon l'exercice est listé et non touché ;
--   aucune série : `sets` séries créées, seulement si `sets` est connu (1 à 20) ;
--   séries déjà remplies, notes, autres mesures : intactes ; aucune série retirée ;
--   metrics : « reps » (ou « hold_s ») ajouté en tête, « kg » à la fin, s'ils manquent (sinon valeur masquée).
--   Exercices cardio et cas « à lister » : non touchés. Colonnes program_exercises.reps / .kg : inchangées.
-- Un seul bloc DO = une seule transaction. Copie des exercices modifiés dans
-- backup_reps_exercice_2026_12_01 (une fois ; RLS, aucun droit API). Contrôle interne série par série :
-- au moindre écart, exception et rien n'est modifié. Relançable sans effet.
do $reps$
declare
  photo jsonb;
  nb int;
  ecarts int;
begin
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
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id::text, 'sd', coalesce(d.set_details, '[]'::jsonb), 'n', d.n,
           'reps', d.reps, 'kg', d.kg, 'reps_mode', d.reps_mode, 'kg_mode', d.kg_mode,
           'reps_parts', to_jsonb(d.reps_parts), 'kg_parts', to_jsonb(d.kg_parts), 'metrics', d.metrics, 'cle_reps', d.cle_reps)), '[]')
    into photo
  from decision d where d.decision like 'à compléter%';

  create table if not exists public.backup_reps_exercice_2026_12_01 as
    select pe.id, pe.sets, pe.reps, pe.kg, pe.set_details, pe.metrics, now() as copie_le
    from program_exercises pe where pe.id::text in (select x->>'id' from jsonb_array_elements(photo) x);
  alter table public.backup_reps_exercice_2026_12_01 enable row level security;
  revoke all on public.backup_reps_exercice_2026_12_01 from anon, authenticated;

  update program_exercises pe
  set set_details = a.attendu,
      metrics = case when a.metrics is null or jsonb_typeof(a.metrics) <> 'array' then a.metrics
                     else (case when a.reps_mode is not null and not (a.metrics ? a.cle_reps) then jsonb_build_array(a.cle_reps) else '[]'::jsonb end)
                          || a.metrics
                          || (case when a.kg_mode is not null and not (a.metrics ? 'kg') then '["kg"]'::jsonb else '[]'::jsonb end) end
  from (
    select c.id, c.metrics, c.reps_mode, c.kg_mode, c.cle_reps, (
      select jsonb_agg(
        case when jsonb_strip_nulls(jsonb_build_object(
            c.cle_reps, case when c.reps_mode is not null and coalesce(coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) ->> c.cle_reps, '') = '' then (case when c.cle_reps = 'hold_s' and (case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end) ~ '^-?[0-9]+([.,][0-9]+)?$' then to_jsonb(replace((case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end), ',', '.')::numeric) else to_jsonb((case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end)) end) end,
            'kg', case when c.kg_mode is not null and coalesce(coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) ->> 'kg', '') = '' then (case when (case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end) ~ '^-?[0-9]+([.,][0-9]+)?$' then to_jsonb(replace((case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end), ',', '.')::numeric) else to_jsonb((case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end)) end) end)) = '{}'::jsonb and c.sd -> (i - 1) is not null then c.sd -> (i - 1)
             else coalesce(c.sd -> (i - 1), '{}'::jsonb) || jsonb_build_object('values', coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
            c.cle_reps, case when c.reps_mode is not null and coalesce(coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) ->> c.cle_reps, '') = '' then (case when c.cle_reps = 'hold_s' and (case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end) ~ '^-?[0-9]+([.,][0-9]+)?$' then to_jsonb(replace((case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end), ',', '.')::numeric) else to_jsonb((case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end)) end) end,
            'kg', case when c.kg_mode is not null and coalesce(coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) ->> 'kg', '') = '' then (case when (case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end) ~ '^-?[0-9]+([.,][0-9]+)?$' then to_jsonb(replace((case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end), ',', '.')::numeric) else to_jsonb((case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end)) end) end))) end
        order by i)
      from generate_series(1, c.n) i) as attendu
    from jsonb_to_recordset(photo) as c(id text, sd jsonb, n int, reps text, kg text, reps_mode text, kg_mode text, reps_parts jsonb, kg_parts jsonb, metrics jsonb, cle_reps text)
  ) a
  where pe.id::text = a.id;
  get diagnostics nb = row_count;

  -- Contrôle, série par série, contre la photo d'avant modification.
  select count(*) into ecarts
  from jsonb_to_recordset(photo) as c(id text, sd jsonb, n int, reps text, kg text, reps_mode text, kg_mode text, reps_parts jsonb, kg_parts jsonb, metrics jsonb, cle_reps text)
  join program_exercises pe on pe.id::text = c.id
  cross join lateral generate_series(1, c.n) i
  cross join lateral (select pe.set_details -> (i - 1) as apres) s
  where jsonb_array_length(pe.set_details) <> c.n
     or s.apres is null
     or (s.apres - 'values') is distinct from (coalesce(c.sd -> (i - 1), '{}'::jsonb) - 'values')
     or ((s.apres -> 'values') - c.cle_reps - 'kg') is distinct from (coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) - c.cle_reps - 'kg')
     or s.apres -> 'values' -> c.cle_reps is distinct from
        case when coalesce(coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) ->> c.cle_reps, '') <> '' then coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) -> c.cle_reps
             when c.reps_mode is not null then (case when c.cle_reps = 'hold_s' and (case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end) ~ '^-?[0-9]+([.,][0-9]+)?$' then to_jsonb(replace((case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end), ',', '.')::numeric) else to_jsonb((case when c.reps_mode = 'repartir' then c.reps_parts ->> (i - 1) else c.reps end)) end) end
     or s.apres -> 'values' -> 'kg' is distinct from
        case when coalesce(coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) ->> 'kg', '') <> '' then coalesce(coalesce(c.sd -> (i - 1), '{}'::jsonb) -> 'values', '{}'::jsonb) -> 'kg'
             when c.kg_mode is not null then (case when (case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end) ~ '^-?[0-9]+([.,][0-9]+)?$' then to_jsonb(replace((case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end), ',', '.')::numeric) else to_jsonb((case when c.kg_mode = 'repartir' then c.kg_parts ->> (i - 1) else c.kg end)) end) end
     or (pe.metrics is not null and c.reps_mode is not null and not (pe.metrics ? c.cle_reps))
     or (pe.metrics is not null and c.kg_mode is not null and not (pe.metrics ? 'kg'));
  if ecarts > 0 or nb <> jsonb_array_length(photo) then
    raise exception 'Contrôle échoué : % série(s) en écart, % exercice(s) modifié(s) pour % attendu(s). Rien n''a été modifié.', ecarts, nb, jsonb_array_length(photo);
  end if;
  raise notice 'Contrôle OK : % exercices complétés.', nb;
end
$reps$;
