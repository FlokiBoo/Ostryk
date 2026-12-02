-- Migration tempo « source unique » (jamais appliquée le 2026-11-30). ÉCRITURE.
-- Lancer d'abord tempo_source_unique_apercu_2026-12-02.sql, et faire un export de la base.
-- Depuis 6739b06, l'app ne lit que program_exercises.tempo. Ce bloc :
--   - met dans program_exercises.tempo, s'il est vide, le tempo de la 1re série qui en a un ;
--   - un tempo de série différent du tempo final de l'exercice n'est pas perdu : il est ajouté à la
--     note de CETTE série (« Tempo : 3010 »), affichée au sportif sur cette série seulement ;
--   - retire la clé tempo de toutes les séries (rien d'autre ne change dans les séries) ;
--   - récupère dans la copie backup_program_exercises_2026_12_01 (2026-12-01 11:20) le tempo des
--     exercices dont la séance a été réenregistrée depuis (clé tempo effacée par l'éditeur) et qui
--     n'ont pas de tempo d'exercice.
-- Un seul bloc DO = une seule transaction. Copie dans backup_tempo_2026_12_02 (une fois ; RLS, aucun
-- droit API). Contrôle interne : au moindre écart, exception et rien n'est modifié. Relançable sans effet.
do $tempo$
declare
  photo jsonb;
  photo_recup jsonb;
  nb int;
  nb_recup int;
  ecarts int;
begin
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
  select coalesce((select jsonb_agg(jsonb_build_object('id', id::text, 'sd', sd, 't_ex', t_ex, 't_final', t_final)) from cible2), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('id', id::text, 't_bk', t_bk)) from recup2), '[]')
    into photo, photo_recup;

  create table if not exists public.backup_tempo_2026_12_02 as
    select pe.id, pe.tempo, pe.set_details, now() as copie_le from program_exercises pe
    where pe.id::text in (select x ->> 'id' from jsonb_array_elements(photo) x union select x ->> 'id' from jsonb_array_elements(photo_recup) x);
  alter table public.backup_tempo_2026_12_02 enable row level security;
  revoke all on public.backup_tempo_2026_12_02 from anon, authenticated;

  update program_exercises pe
  set tempo = c.t_final,
      set_details = (
        select jsonb_agg(
          case when jsonb_typeof(x.d) = 'object' and x.d ? 'tempo' then
            (x.d - 'tempo') || case
              when nullif(trim(x.d ->> 'tempo'), '') is not null and nullif(trim(x.d ->> 'tempo'), '') is distinct from c.t_final
              then jsonb_build_object('note', case when coalesce(x.d ->> 'note', '') <> ''
                                                   then (x.d ->> 'note') || E'\n' || 'Tempo : ' || trim(x.d ->> 'tempo')
                                                   else 'Tempo : ' || trim(x.d ->> 'tempo') end)
              else '{}'::jsonb end
          else x.d end
          order by x.i)
        from jsonb_array_elements(c.sd) with ordinality as x(d, i))
  from jsonb_to_recordset(photo) as c(id text, sd jsonb, t_ex text, t_final text)
  where pe.id::text = c.id;
  get diagnostics nb = row_count;

  update program_exercises pe set tempo = r.t_bk
  from jsonb_to_recordset(photo_recup) as r(id text, t_bk text)
  where pe.id::text = r.id;
  get diagnostics nb_recup = row_count;

  -- Contrôle
  select count(*) into ecarts from (
    -- plus aucune clé tempo dans les séries, nulle part
    select 1 from program_exercises pe, jsonb_array_elements((case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end)) d
    where jsonb_typeof(d) = 'object' and d ? 'tempo'
    union all
    -- tempo final posé sur chaque exercice migré
    select 1 from jsonb_to_recordset(photo) as c(id text, sd jsonb, t_ex text, t_final text)
    join program_exercises pe on pe.id::text = c.id
    where pe.tempo is distinct from c.t_final
       or jsonb_array_length(pe.set_details) <> jsonb_array_length(c.sd)
    union all
    -- chaque série : identique hors tempo et note ; note = ancienne note (+ « Tempo : … » si différent)
    select 1 from jsonb_to_recordset(photo) as c(id text, sd jsonb, t_ex text, t_final text)
    join program_exercises pe on pe.id::text = c.id
    cross join lateral jsonb_array_elements(c.sd) with ordinality as x(d, i)
    cross join lateral (select pe.set_details -> (x.i::int - 1) as apres) a
    where (a.apres - 'note') is distinct from (case when jsonb_typeof(x.d) = 'object' then x.d - 'tempo' - 'note' else x.d end)
       or (jsonb_typeof(x.d) = 'object' and coalesce(a.apres ->> 'note', '') is distinct from
           case when nullif(trim(x.d ->> 'tempo'), '') is not null and nullif(trim(x.d ->> 'tempo'), '') is distinct from c.t_final
                then case when coalesce(x.d ->> 'note', '') <> '' then (x.d ->> 'note') || E'\n' || 'Tempo : ' || trim(x.d ->> 'tempo')
                          else 'Tempo : ' || trim(x.d ->> 'tempo') end
                else coalesce(x.d ->> 'note', '') end)
    union all
    select 1 from jsonb_to_recordset(photo_recup) as r(id text, t_bk text)
    join program_exercises pe on pe.id::text = r.id where pe.tempo is distinct from r.t_bk
  ) e;
  if ecarts > 0 or nb <> jsonb_array_length(photo) or nb_recup <> jsonb_array_length(photo_recup) then
    raise exception 'Contrôle échoué : % écart(s), % exercice(s) migré(s) pour % attendu(s), % récupéré(s) pour %. Rien n''a été modifié.',
      ecarts, nb, jsonb_array_length(photo), nb_recup, jsonb_array_length(photo_recup);
  end if;
  raise notice 'Contrôle OK : % exercices migrés, % tempos récupérés depuis la copie du 2026-12-01.', nb, nb_recup;
end
$tempo$;
