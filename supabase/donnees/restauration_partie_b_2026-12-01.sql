-- Restauration ciblée de la partie B depuis backup_program_exercises_2026_12_01. ÉCRITURE.
-- Lancer d'abord restauration_partie_b_liste_2026-12-01.sql (même calcul, en lecture).
-- Un seul bloc = une seule transaction. Ne touche QUE les exercices au statut « à restaurer » :
--   cardio → set_details remis à l'identique de la copie (sec reste sec) ;
--   muscu  → chaque valeur non numérique abandonnée (« PDC », « 20-24 »…) remise telle qu'écrite
--            dans sa série (values.kg ou values.hold_s) ; metrics recalculées en comptant ces valeurs
--            comme présentes (sinon leur colonne resterait masquée). Rien d'autre ne change.
-- Les exercices « modifié depuis » ne sont jamais écrasés. Relançable sans effet.
do $restauration$
declare
  restes int; nb_cardio int; nb_muscu int; nb_modifies int;
begin
  with r as (
    with copie as (
      select b.*,
        (b.pace_base is not null or b.pct_low is not null or b.pct_high is not null or b.cardio_structure is not null) as cardio,
        jsonb_typeof(b.set_details) = 'array' and jsonb_array_length(b.set_details) > 0
          and exists (select 1 from jsonb_array_elements(b.set_details) d where not (d ? 'values')) as avait_ancien_format
      from backup_program_exercises_2026_12_01 b
    ),
    -- Ce que la partie B de ce matin a produit à partir de la copie (même règle, recalculée ici).
    partie_b as (
      select c.*,
        case when c.avait_ancien_format then (
          select jsonb_agg(case when d ? 'values' then d else
            (d - 'reps' - 'kg' - 'sec' - 'unites') || jsonb_build_object('values', jsonb_strip_nulls(jsonb_build_object(
              'reps', to_jsonb(nullif(d->>'reps', '')), 'kg', (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end), 'hold_s', (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end))))
            end order by i)
          from jsonb_array_elements(c.set_details) with ordinality as x(d, i))
        else c.set_details end as sd_partie_b,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where coalesce(d->'values'->>'reps', d->>'reps', '') <> '')
          or coalesce(c.reps::text, '') <> '' as a_reps,
        (select d->'unites' from jsonb_array_elements(coalesce(c.set_details, '[]')) d
          where jsonb_typeof(d->'unites') = 'array' and jsonb_array_length(d->'unites') > 0 limit 1) as unites_ecrites,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (case when jsonb_typeof(coalesce(d->'values'->'hold_s', d->'sec')) = 'number' then coalesce(d->'values'->'hold_s', d->'sec') when jsonb_typeof(coalesce(d->'values'->'hold_s', d->'sec')) = 'string' and trim(coalesce(d->'values'->'hold_s', d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim(coalesce(d->'values'->'hold_s', d->'sec') #>> '{}'), ',', '.')::numeric) end) is not null) as a_sec_num,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (case when jsonb_typeof(coalesce(d->'values'->'kg', d->'kg')) = 'number' then coalesce(d->'values'->'kg', d->'kg') when jsonb_typeof(coalesce(d->'values'->'kg', d->'kg')) = 'string' and trim(coalesce(d->'values'->'kg', d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim(coalesce(d->'values'->'kg', d->'kg') #>> '{}'), ',', '.')::numeric) end) is not null) as a_kg_num,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (coalesce(d->'values'->'hold_s', d->'sec') is not null and coalesce(d->'values'->'hold_s', d->'sec') <> 'null'::jsonb and coalesce(coalesce(d->'values'->'hold_s', d->'sec') #>> '{}', '') <> '')) as a_sec,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (coalesce(d->'values'->'kg', d->'kg') is not null and coalesce(d->'values'->'kg', d->'kg') <> 'null'::jsonb and coalesce(coalesce(d->'values'->'kg', d->'kg') #>> '{}', '') <> '')) as a_kg,
        exists (select 1 from jsonb_array_elements(case when jsonb_typeof(c.set_details) = 'array' then c.set_details else '[]'::jsonb end) d
                where not (d ? 'values') and ((((d->'kg') is not null and (d->'kg') <> 'null'::jsonb and coalesce((d->'kg') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end) is null) or (((d->'sec') is not null and (d->'sec') <> 'null'::jsonb and coalesce((d->'sec') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end) is null))) as avait_non_num
      from copie c
    ),
    calcul as (
      select p.*,
        -- metrics posées ce matin (B1 ne touchait ni le cardio ni les exercices qui en avaient déjà)
        case when p.metrics is not null or p.cardio or jsonb_typeof(coalesce(p.set_details, '[]')) <> 'array' then p.metrics else (select jsonb_agg(m order by rang) from (
              select 'reps' as m, 0 as rang where p.a_reps or not (coalesce(p.unites_ecrites, case when p.a_sec_num and p.a_kg_num then '["sec","kg"]'::jsonb when p.a_sec_num then '["sec"]'::jsonb else '["kg"]'::jsonb end) ? 'sec')
              union all
              select case when x.v = 'sec' then 'hold_s' else x.v end, x.n
              from jsonb_array_elements_text(coalesce(p.unites_ecrites, case when p.a_sec_num and p.a_kg_num then '["sec","kg"]'::jsonb when p.a_sec_num then '["sec"]'::jsonb else '["kg"]'::jsonb end)) with ordinality as x(v, n) where x.v in ('kg', 'sec')) cols) end as metrics_partie_b,
        -- metrics restaurées : même règle, une valeur non numérique comptant comme présente
        case when p.metrics is not null or p.cardio or jsonb_typeof(coalesce(p.set_details, '[]')) <> 'array' then p.metrics else (select jsonb_agg(m order by rang) from (
              select 'reps' as m, 0 as rang where p.a_reps or not (coalesce(p.unites_ecrites, case when p.a_sec and p.a_kg then '["sec","kg"]'::jsonb when p.a_sec then '["sec"]'::jsonb else '["kg"]'::jsonb end) ? 'sec')
              union all
              select case when x.v = 'sec' then 'hold_s' else x.v end, x.n
              from jsonb_array_elements_text(coalesce(p.unites_ecrites, case when p.a_sec and p.a_kg then '["sec","kg"]'::jsonb when p.a_sec then '["sec"]'::jsonb else '["kg"]'::jsonb end)) with ordinality as x(v, n) where x.v in ('kg', 'sec')) cols) end as metrics_restaure,
        case
          when p.cardio then p.set_details  -- cardio : à l'identique de la copie (sec reste sec)
          else (select jsonb_agg(case when not (d ? 'values') and ((((d->'kg') is not null and (d->'kg') <> 'null'::jsonb and coalesce((d->'kg') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end) is null) or (((d->'sec') is not null and (d->'sec') <> 'null'::jsonb and coalesce((d->'sec') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end) is null))
                      then n || jsonb_build_object('values', coalesce(n->'values', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
                        'kg', case when (((d->'kg') is not null and (d->'kg') <> 'null'::jsonb and coalesce((d->'kg') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end) is null) then d->'kg' end,
                        'hold_s', case when (((d->'sec') is not null and (d->'sec') <> 'null'::jsonb and coalesce((d->'sec') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end) is null) then d->'sec' end)))
                      else n end order by i)
                from jsonb_array_elements(p.set_details) with ordinality as x(d, i)
                join jsonb_array_elements(p.sd_partie_b) with ordinality as y(n, j) on j = i)
        end as sd_restaure
      from partie_b p
      where p.avait_ancien_format and (p.cardio or p.avait_non_num)   -- seuls exercices concernés
    ),
    statut as (
      select k.*, pe.set_details as sd_actuel, pe.metrics as metrics_actuel,
        case
          when pe.id is null then 'supprimé depuis'
          when pe.set_details is not distinct from k.sd_restaure and pe.metrics is not distinct from k.metrics_restaure then 'déjà restauré'
          when pe.set_details is not distinct from k.sd_partie_b and pe.metrics is not distinct from k.metrics_partie_b then 'à restaurer'
          else 'modifié depuis : non touché'
        end as statut
      from calcul k left join program_exercises pe on pe.id = k.id
    )
    select * from statut where statut = 'à restaurer'
  )
  update program_exercises pe
  set set_details = r.sd_restaure, metrics = r.metrics_restaure
  from r where pe.id = r.id;

  with r as (
    with copie as (
      select b.*,
        (b.pace_base is not null or b.pct_low is not null or b.pct_high is not null or b.cardio_structure is not null) as cardio,
        jsonb_typeof(b.set_details) = 'array' and jsonb_array_length(b.set_details) > 0
          and exists (select 1 from jsonb_array_elements(b.set_details) d where not (d ? 'values')) as avait_ancien_format
      from backup_program_exercises_2026_12_01 b
    ),
    -- Ce que la partie B de ce matin a produit à partir de la copie (même règle, recalculée ici).
    partie_b as (
      select c.*,
        case when c.avait_ancien_format then (
          select jsonb_agg(case when d ? 'values' then d else
            (d - 'reps' - 'kg' - 'sec' - 'unites') || jsonb_build_object('values', jsonb_strip_nulls(jsonb_build_object(
              'reps', to_jsonb(nullif(d->>'reps', '')), 'kg', (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end), 'hold_s', (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end))))
            end order by i)
          from jsonb_array_elements(c.set_details) with ordinality as x(d, i))
        else c.set_details end as sd_partie_b,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where coalesce(d->'values'->>'reps', d->>'reps', '') <> '')
          or coalesce(c.reps::text, '') <> '' as a_reps,
        (select d->'unites' from jsonb_array_elements(coalesce(c.set_details, '[]')) d
          where jsonb_typeof(d->'unites') = 'array' and jsonb_array_length(d->'unites') > 0 limit 1) as unites_ecrites,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (case when jsonb_typeof(coalesce(d->'values'->'hold_s', d->'sec')) = 'number' then coalesce(d->'values'->'hold_s', d->'sec') when jsonb_typeof(coalesce(d->'values'->'hold_s', d->'sec')) = 'string' and trim(coalesce(d->'values'->'hold_s', d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim(coalesce(d->'values'->'hold_s', d->'sec') #>> '{}'), ',', '.')::numeric) end) is not null) as a_sec_num,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (case when jsonb_typeof(coalesce(d->'values'->'kg', d->'kg')) = 'number' then coalesce(d->'values'->'kg', d->'kg') when jsonb_typeof(coalesce(d->'values'->'kg', d->'kg')) = 'string' and trim(coalesce(d->'values'->'kg', d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim(coalesce(d->'values'->'kg', d->'kg') #>> '{}'), ',', '.')::numeric) end) is not null) as a_kg_num,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (coalesce(d->'values'->'hold_s', d->'sec') is not null and coalesce(d->'values'->'hold_s', d->'sec') <> 'null'::jsonb and coalesce(coalesce(d->'values'->'hold_s', d->'sec') #>> '{}', '') <> '')) as a_sec,
        exists (select 1 from jsonb_array_elements(coalesce(c.set_details, '[]')) d where (coalesce(d->'values'->'kg', d->'kg') is not null and coalesce(d->'values'->'kg', d->'kg') <> 'null'::jsonb and coalesce(coalesce(d->'values'->'kg', d->'kg') #>> '{}', '') <> '')) as a_kg,
        exists (select 1 from jsonb_array_elements(case when jsonb_typeof(c.set_details) = 'array' then c.set_details else '[]'::jsonb end) d
                where not (d ? 'values') and ((((d->'kg') is not null and (d->'kg') <> 'null'::jsonb and coalesce((d->'kg') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end) is null) or (((d->'sec') is not null and (d->'sec') <> 'null'::jsonb and coalesce((d->'sec') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end) is null))) as avait_non_num
      from copie c
    ),
    calcul as (
      select p.*,
        -- metrics posées ce matin (B1 ne touchait ni le cardio ni les exercices qui en avaient déjà)
        case when p.metrics is not null or p.cardio or jsonb_typeof(coalesce(p.set_details, '[]')) <> 'array' then p.metrics else (select jsonb_agg(m order by rang) from (
              select 'reps' as m, 0 as rang where p.a_reps or not (coalesce(p.unites_ecrites, case when p.a_sec_num and p.a_kg_num then '["sec","kg"]'::jsonb when p.a_sec_num then '["sec"]'::jsonb else '["kg"]'::jsonb end) ? 'sec')
              union all
              select case when x.v = 'sec' then 'hold_s' else x.v end, x.n
              from jsonb_array_elements_text(coalesce(p.unites_ecrites, case when p.a_sec_num and p.a_kg_num then '["sec","kg"]'::jsonb when p.a_sec_num then '["sec"]'::jsonb else '["kg"]'::jsonb end)) with ordinality as x(v, n) where x.v in ('kg', 'sec')) cols) end as metrics_partie_b,
        -- metrics restaurées : même règle, une valeur non numérique comptant comme présente
        case when p.metrics is not null or p.cardio or jsonb_typeof(coalesce(p.set_details, '[]')) <> 'array' then p.metrics else (select jsonb_agg(m order by rang) from (
              select 'reps' as m, 0 as rang where p.a_reps or not (coalesce(p.unites_ecrites, case when p.a_sec and p.a_kg then '["sec","kg"]'::jsonb when p.a_sec then '["sec"]'::jsonb else '["kg"]'::jsonb end) ? 'sec')
              union all
              select case when x.v = 'sec' then 'hold_s' else x.v end, x.n
              from jsonb_array_elements_text(coalesce(p.unites_ecrites, case when p.a_sec and p.a_kg then '["sec","kg"]'::jsonb when p.a_sec then '["sec"]'::jsonb else '["kg"]'::jsonb end)) with ordinality as x(v, n) where x.v in ('kg', 'sec')) cols) end as metrics_restaure,
        case
          when p.cardio then p.set_details  -- cardio : à l'identique de la copie (sec reste sec)
          else (select jsonb_agg(case when not (d ? 'values') and ((((d->'kg') is not null and (d->'kg') <> 'null'::jsonb and coalesce((d->'kg') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end) is null) or (((d->'sec') is not null and (d->'sec') <> 'null'::jsonb and coalesce((d->'sec') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end) is null))
                      then n || jsonb_build_object('values', coalesce(n->'values', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
                        'kg', case when (((d->'kg') is not null and (d->'kg') <> 'null'::jsonb and coalesce((d->'kg') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'kg')) = 'number' then (d->'kg') when jsonb_typeof((d->'kg')) = 'string' and trim((d->'kg') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'kg') #>> '{}'), ',', '.')::numeric) end) is null) then d->'kg' end,
                        'hold_s', case when (((d->'sec') is not null and (d->'sec') <> 'null'::jsonb and coalesce((d->'sec') #>> '{}', '') <> '') and (case when jsonb_typeof((d->'sec')) = 'number' then (d->'sec') when jsonb_typeof((d->'sec')) = 'string' and trim((d->'sec') #>> '{}') ~ '^[0-9]+([.,][0-9]+)?$' then to_jsonb(replace(trim((d->'sec') #>> '{}'), ',', '.')::numeric) end) is null) then d->'sec' end)))
                      else n end order by i)
                from jsonb_array_elements(p.set_details) with ordinality as x(d, i)
                join jsonb_array_elements(p.sd_partie_b) with ordinality as y(n, j) on j = i)
        end as sd_restaure
      from partie_b p
      where p.avait_ancien_format and (p.cardio or p.avait_non_num)   -- seuls exercices concernés
    ),
    statut as (
      select k.*, pe.set_details as sd_actuel, pe.metrics as metrics_actuel,
        case
          when pe.id is null then 'supprimé depuis'
          when pe.set_details is not distinct from k.sd_restaure and pe.metrics is not distinct from k.metrics_restaure then 'déjà restauré'
          when pe.set_details is not distinct from k.sd_partie_b and pe.metrics is not distinct from k.metrics_partie_b then 'à restaurer'
          else 'modifié depuis : non touché'
        end as statut
      from calcul k left join program_exercises pe on pe.id = k.id
    )
    select statut, cardio from statut
  )
  select count(*) filter (where statut = 'à restaurer'),
         count(*) filter (where statut = 'déjà restauré' and cardio),
         count(*) filter (where statut = 'déjà restauré' and not cardio),
         count(*) filter (where statut like 'modifié%')
    into restes, nb_cardio, nb_muscu, nb_modifies
  from r;
  if restes > 0 then
    raise exception 'Contrôle échoué : % exercice(s) encore à restaurer. Rien n''a été modifié.', restes;
  end if;
  raise notice 'Restauration OK : % exercices cardio et % exercices muscu restaurés ; % modifiés depuis, non touchés.', nb_cardio, nb_muscu, nb_modifies;
end
$restauration$;
