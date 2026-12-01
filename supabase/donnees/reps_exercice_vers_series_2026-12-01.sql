-- Point 5 : reps écrites au niveau de l'exercice (program_exercises.reps) recopiées EN TEXTE dans
-- les séries vides (set_details[i].values.reps). ÉCRITURE — lancer d'abord l'aperçu
-- reps_exercice_apercu_2026-12-01.sql, et faire un export de la base.
-- Règles :
--   « 8-10 », « AMRAP », « 20-40s », « 10sec », « 10 / Côté » : recopiés tels quels dans chaque série vide
--     (jamais convertis en durée) ;
--   « 10/12/15 » : une valeur par série, seulement si le nombre de valeurs = le nombre de séries ;
--   aucune série : `sets` séries créées, seulement si `sets` est connu ;
--   séries déjà remplies, notes, autres mesures : intactes ; aucune série retirée ;
--   metrics : « reps » ajouté en tête s'il manque (sinon la valeur resterait masquée).
--   Exercices cardio, et cas « à lister » de l'aperçu : non touchés. program_exercises.reps : inchangé.
-- Un seul bloc DO = une seule transaction. Copie des exercices modifiés dans
-- backup_reps_exercice_2026_12_01 (une fois ; RLS, aucun droit API). Contrôle interne : au moindre
-- écart, exception et rien n'est modifié. Relançable sans effet.
do $reps$
declare
  photo jsonb;
  nb int;
  ecarts int;
begin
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
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id::text, 'sd', coalesce(d.set_details, '[]'::jsonb), 'n', d.n,
           'par_serie', d.par_serie, 'morceaux', to_jsonb(d.morceaux), 'reps', d.reps, 'metrics', d.metrics)), '[]')
    into photo
  from decision d where d.decision like 'à compléter%';

  create table if not exists public.backup_reps_exercice_2026_12_01 as
    select pe.id, pe.sets, pe.reps, pe.set_details, pe.metrics, now() as copie_le
    from program_exercises pe where pe.id::text in (select x->>'id' from jsonb_array_elements(photo) x);
  alter table public.backup_reps_exercice_2026_12_01 enable row level security;
  revoke all on public.backup_reps_exercice_2026_12_01 from anon, authenticated;

  update program_exercises pe
  set set_details = a.attendu,
      metrics = case when a.metrics is not null and jsonb_typeof(a.metrics) = 'array' and not (a.metrics ? 'reps')
                     then '["reps"]'::jsonb || a.metrics else a.metrics end
  from (
    select c.id, c.metrics, (
      select jsonb_agg(
        case when coalesce(c.sd -> (i - 1) -> 'values' ->> 'reps', '') = ''
          then coalesce(c.sd -> (i - 1), '{}'::jsonb) || jsonb_build_object('values',
                 coalesce(c.sd -> (i - 1) -> 'values', '{}'::jsonb)
                 || jsonb_build_object('reps', case when c.par_serie then c.morceaux ->> (i - 1) else c.reps end))
          else c.sd -> (i - 1) end
        order by i)
      from generate_series(1, c.n) i) as attendu
    from jsonb_to_recordset(photo) as c(id text, sd jsonb, n int, par_serie boolean, morceaux jsonb, reps text, metrics jsonb)
  ) a
  where pe.id::text = a.id;
  get diagnostics nb = row_count;

  -- Contrôle, série par série, contre la photo d'avant modification.
  select count(*) into ecarts
  from jsonb_to_recordset(photo) as c(id text, sd jsonb, n int, par_serie boolean, morceaux jsonb, reps text, metrics jsonb)
  join program_exercises pe on pe.id::text = c.id
  cross join lateral generate_series(1, c.n) i
  cross join lateral (select coalesce(c.sd -> (i - 1), '{}'::jsonb) as avant, pe.set_details -> (i - 1) as apres) s
  where jsonb_array_length(pe.set_details) <> c.n
     or s.apres is null
     or (s.apres - 'values') is distinct from (s.avant - 'values')
     or ((s.apres -> 'values') - 'reps') is distinct from (coalesce(s.avant -> 'values', '{}'::jsonb) - 'reps')
     or s.apres -> 'values' ->> 'reps' is distinct from
        case when coalesce(s.avant -> 'values' ->> 'reps', '') <> '' then s.avant -> 'values' ->> 'reps'
             when c.par_serie then c.morceaux ->> (i - 1) else c.reps end
     or (pe.metrics is not null and not (pe.metrics ? 'reps'));
  if ecarts > 0 or nb <> jsonb_array_length(photo) then
    raise exception 'Contrôle échoué : % série(s) en écart, % exercice(s) modifié(s) pour % attendu(s). Rien n''a été modifié.', ecarts, nb, jsonb_array_length(photo);
  end if;
  raise notice 'Contrôle OK : % exercices complétés.', nb;
end
$reps$;
