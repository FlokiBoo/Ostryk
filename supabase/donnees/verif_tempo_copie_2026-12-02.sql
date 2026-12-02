-- Tempo : contrôle de la migration à partir de sa copie backup_tempo_2026_12_02 (état d'avant).
-- LECTURE SEULE, une ligne.
with b as (
  select b.id, nullif(trim(b.tempo), '') as t_ex_avant, b.set_details, pe.name, pe.program_session_id,
    nullif(trim(pe.tempo), '') as t_ex_apres
  from backup_tempo_2026_12_02 b join program_exercises pe on pe.id = b.id
),
s as (  -- tempos NON VIDES des séries, avant migration
  select b.id, x.i, trim(x.d ->> 'tempo') as t
  from b, jsonb_array_elements(case when jsonb_typeof(b.set_details) = 'array' then b.set_details else '[]'::jsonb end) with ordinality as x(d, i)
  where jsonb_typeof(x.d) = 'object' and nullif(trim(x.d ->> 'tempo'), '') is not null
),
par_ex as (
  select b.id, b.name, b.program_session_id, b.t_ex_avant, b.t_ex_apres,
    count(s.t) as series_avec_tempo, count(distinct s.t) as tempos_distincts,
    jsonb_agg(s.t order by s.i) filter (where s.t is not null) as tempos_series
  from b left join s on s.id = b.id
  group by b.id, b.name, b.program_session_id, b.t_ex_avant, b.t_ex_apres
)
select
  (select count(*) from b) as copie_exercices,
  (select count(*) from s) as series_avec_tempo_non_vide,
  (select count(*) from par_ex where series_avec_tempo > 0) as exercices_avec_tempo_de_serie_non_vide,
  -- 1. tempo non vide dans une série, et aujourd'hui aucun tempo d'exercice
  (select count(*) from par_ex where series_avec_tempo > 0 and t_ex_apres is null) as q1_tempo_serie_sans_tempo_exercice,
  -- 2. pour ceux-là : répartition 1 / plusieurs tempos distincts, et 10 exemples
  (select jsonb_object_agg(case when tempos_distincts = 1 then '1 tempo' else 'plusieurs tempos' end, nb) from (
     select tempos_distincts, count(*) as nb from par_ex where series_avec_tempo > 0 and t_ex_apres is null group by 1) t) as q2_repartition,
  (select jsonb_agg(t) from (
     select p.name as exercice, ps.title as seance, p.tempos_series
     from par_ex p left join program_sessions ps on ps.id = p.program_session_id
     where p.series_avec_tempo > 0 and p.t_ex_apres is null order by p.name limit 10) t) as q2_exemples,
  -- 3. tempo de série différent du tempo de l'exercice (avant migration)
  (select count(*) from par_ex where series_avec_tempo > 0 and t_ex_avant is not null
     and exists (select 1 from s where s.id = par_ex.id and s.t is distinct from par_ex.t_ex_avant)) as q3_tempo_serie_different_exercice,
  -- 4. heure des copies
  (select min(copie_le) at time zone 'Europe/Paris' from backup_tempo_2026_12_02) as copie_tempo_le,
  (select min(copie_le) at time zone 'Europe/Paris' from backup_fusion_pointet_2026_12_02) as copie_fusion_le;
