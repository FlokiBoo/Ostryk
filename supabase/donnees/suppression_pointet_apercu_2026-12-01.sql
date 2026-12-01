-- Suppression des deux fiches « Nicolas Pointet » / « Pointet nicolas » — APERÇU, LECTURE SEULE, une ligne.
-- Fiches retrouvées par les exercices Hip Rotation RI/RE de l'aperçu du point 5 (pas par le nom).
with cibles as (
  select distinct p.athlete_id as id
  from program_exercises pe
  join program_sessions ps on ps.id = pe.program_session_id
  join programs p on p.id = ps.program_id
  where pe.id in ('c27543b2-e821-49fb-986f-b79e6bad5d75', 'f7865a44-42e0-4fdd-a4aa-68d509376660')
),
liste as (select string_agg(quote_literal(id::text), ', ') as ids from cibles),
fk as (  -- toutes les tables qui pointent vers athletes(id), et ce que fait la suppression
  select c.conrelid::regclass::text as tbl, a.attname as col, c.confdeltype as regle
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass and array_length(c.conkey, 1) = 1
)
select
  (select count(*) from cibles) as fiches_trouvees,
  (select jsonb_agg(to_jsonb(a) order by a.name) from athletes a where a.id in (select id from cibles)) as fiches,
  (select count(*) from auth.users u where u.id in (select a.auth_user_id from athletes a where a.id in (select id from cibles))) as comptes_connexion,
  (select jsonb_agg(jsonb_build_object(
      'table', fk.tbl, 'colonne', fk.col,
      'a_la_suppression', case fk.regle when 'c' then 'supprimé avec la fiche' when 'n' then 'mis à null' when 'd' then 'valeur par défaut' else 'BLOQUE la suppression' end,
      'lignes', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s where %I::text in (%s)', fk.tbl, fk.col, liste.ids), false, true, '')))[1]::text::int)
    order by fk.tbl)
   from fk, liste) as dependances,
  -- Programmes des deux fiches et leur contenu (supprimés en cascade si programs → athletes l'est)
  (select count(*) from programs p where p.athlete_id in (select id from cibles)) as programmes,
  (select count(*) from program_sessions ps join programs p on p.id = ps.program_id where p.athlete_id in (select id from cibles)) as seances,
  (select count(*) from program_exercises pe join program_sessions ps on ps.id = pe.program_session_id join programs p on p.id = ps.program_id
     where p.athlete_id in (select id from cibles)) as exercices;
