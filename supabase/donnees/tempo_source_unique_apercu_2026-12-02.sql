-- Migration tempo « source unique » (jamais appliquée) — APERÇU, LECTURE SEULE, une ligne.
-- Même calcul que tempo_source_unique_2026-12-02.sql. Depuis 6739b06 (2026-11-30 20:54), l'app ne lit
-- QUE program_exercises.tempo : un tempo resté dans les séries n'est plus affiché, et l'éditeur le
-- supprime en réenregistrant la séance.
with ex as (  -- exercices dont au moins une série porte encore une clé tempo
  select pe.id, pe.name, pe.program_session_id, nullif(trim(pe.tempo), '') as t_ex, pe.set_details as sd
  from program_exercises pe
  where jsonb_typeof(pe.set_details) = 'array'
    and exists (select 1 from jsonb_array_elements(pe.set_details) d where jsonb_typeof(d) = 'object' and d ? 'tempo')
),
st as (  -- tempo de chaque série (null si la clé est vide)
  select ex.id, x.i, nullif(trim(x.d ->> 'tempo'), '') as t
  from ex, jsonb_array_elements(ex.sd) with ordinality as x(d, i)
  where jsonb_typeof(x.d) = 'object' and x.d ? 'tempo'
),
cible as (
  select ex.*,
    (select st.t from st where st.id = ex.id and st.t is not null order by st.i limit 1) as t_premier,
    (select count(distinct st.t) from st where st.id = ex.id and st.t is not null) as nb_distincts
  from ex
),
cible2 as (
  select c.*,
    -- Tempo de l'exercice après migration : celui de l'exercice s'il existe (c'est lui qu'on voit
    -- aujourd'hui), sinon celui de la première série qui en a un.
    coalesce(c.t_ex, c.t_premier) as t_final,
    case
      when c.t_premier is null then 'clé tempo vide : retirée'
      when c.t_ex is null and c.nb_distincts = 1 then 'A : tempo des séries → exercice'
      when c.t_ex is null then 'B : tempos différents → exercice = 1re série, autres en note de série'
      when c.nb_distincts = 1 and c.t_ex = c.t_premier then 'C : identique à l''exercice : retiré des séries'
      else 'D : différent de l''exercice → en note de la série'
    end as cas
  from cible c
),
recup as (  -- tempo perdu depuis le 2026-12-01 11:20 (série réenregistrée par l'éditeur), retrouvé dans la copie
  select pe.id, pe.name, pe.program_session_id,
    (select nullif(trim(x.d ->> 'tempo'), '') from jsonb_array_elements((case when jsonb_typeof(b.set_details) = 'array' then b.set_details else '[]'::jsonb end)) with ordinality as x(d, i)
      where nullif(trim(x.d ->> 'tempo'), '') is not null order by x.i limit 1) as t_bk,
    (select count(distinct nullif(trim(d ->> 'tempo'), '')) from jsonb_array_elements((case when jsonb_typeof(b.set_details) = 'array' then b.set_details else '[]'::jsonb end)) d) as nb_distincts_bk
  from backup_program_exercises_2026_12_01 b
  join program_exercises pe on pe.id = b.id
  where nullif(trim(pe.tempo), '') is null
    and not exists (select 1 from jsonb_array_elements((case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end)) d where jsonb_typeof(d) = 'object' and d ? 'tempo')
),
recup2 as (select * from recup where t_bk is not null)
select
  (select count(*) from st) as series_avec_cle_tempo,
  (select count(*) from cible2) as exercices_avec_cle_tempo,
  (select jsonb_object_agg(cas, nb) from (select cas, count(*) as nb from cible2 group by 1) t) as exercices_par_cas,
  (select count(*) from st join cible2 c on c.id = st.id where st.t is not null and st.t <> c.t_final) as notes_de_serie_a_creer,
  (select jsonb_agg(t) from (
     select c.cas, c.name as exercice, c.t_ex as tempo_exercice,
       (select jsonb_agg(coalesce(st.t, '∅') order by st.i) from st where st.id = c.id) as tempos_series, c.t_final as tempo_final
     from cible2 c where c.cas like 'B%' or c.cas like 'D%' order by c.cas, c.name limit 30) t) as cas_b_d_30_exemples,
  (select count(*) from recup2) as recuperables_depuis_copie_11h20,
  (select count(*) from recup2 where nb_distincts_bk > 1) as recuperables_avec_tempos_differents,
  (select jsonb_agg(t) from (select name as exercice, t_bk as tempo_retrouve, nb_distincts_bk from recup2 order by name limit 20) t) as recuperables_20_exemples;
