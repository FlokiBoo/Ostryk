-- Suppression de la fiche ARCHIVÉE « Nicolas Pointet » (doublon de « Pointet nicolas », qui est gardée).
-- APERÇU, LECTURE SEULE, une ligne.
with cible as (select '9594f839-019b-4e4a-bde2-2570fbf86404'::uuid as id),
fk as (  -- toutes les tables qui pointent vers athletes(id), et ce que fait la suppression
  select c.conrelid::regclass::text as tbl, a.attname as col, c.confdeltype as regle
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass and array_length(c.conkey, 1) = 1
)
select
  -- Laquelle est la plus complète ? (on garde celle-là)
  (select jsonb_agg(jsonb_build_object('fiche', a.name, 'archivee', a.archived, 'compte_connexion', a.auth_user_id is not null,
      'seances_validees', (select count(*) from program_completions x where x.athlete_id = a.id),
      'derniere_seance_validee', (select max(x.completed_at) from program_completions x where x.athlete_id = a.id),
      'series_realisees', (select count(*) from program_exercise_sets x where x.athlete_id = a.id),
      'historique_performance', (select count(*) from exercise_performance_history x where x.athlete_id = a.id),
      'programmes', (select count(*) from programs x where x.athlete_id = a.id)) order by a.created_at)
   from athletes a where a.id in ('9594f839-019b-4e4a-bde2-2570fbf86404', '4fdb8ea0-af62-4142-8f76-9b5272725a75')) as comparaison,
  (select jsonb_build_object('name', a.name, 'archived', a.archived, 'auth_user_id', a.auth_user_id, 'created_at', a.created_at)
     from athletes a where a.id = (select id from cible)) as fiche,
  (select jsonb_agg(jsonb_build_object(
      'table', fk.tbl, 'colonne', fk.col,
      'a_la_suppression', case fk.regle when 'c' then 'supprimé avec la fiche' when 'n' then 'mis à null' when 'd' then 'valeur par défaut' else 'BLOQUE (supprimé d''abord par le bloc)' end,
      'lignes', x.n)
    order by fk.tbl)
   from fk cross join lateral (select (xpath('/row/n/text()', query_to_xml(
       format('select count(*) as n from %s where %I = %L', fk.tbl, fk.col, (select id from cible)), false, true, '')))[1]::text::int as n) x
   where x.n > 0) as dependances_non_vides,
  (select jsonb_agg(jsonb_build_object('programme', p.title, 'seances', (select count(*) from program_sessions ps where ps.program_id = p.id), 'cree_le', to_jsonb(p)->>'created_at') order by to_jsonb(p)->>'created_at')
     from programs p where p.athlete_id = (select id from cible)) as programmes,
  -- Tables qui pointent vers programs / program_sessions / program_exercises et BLOQUERAIENT la cascade
  (select jsonb_agg(c.conrelid::regclass::text || ' → ' || c.confrelid::regclass::text)
     from pg_constraint c
     where c.contype = 'f' and c.confdeltype not in ('c', 'n', 'd')
       and c.confrelid in ('public.programs'::regclass, 'public.program_sessions'::regclass, 'public.program_exercises'::regclass)) as liens_bloquants_en_aval;
