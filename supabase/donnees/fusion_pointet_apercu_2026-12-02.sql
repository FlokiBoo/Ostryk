-- Fusion de la fiche ARCHIVÉE « Nicolas Pointet » (9594f839…) dans la fiche active « Pointet nicolas »
-- (4fdb8ea0…). APERÇU, LECTURE SEULE, une ligne.
-- Pour chaque table qui référence athletes(id) : lignes de la fiche archivée à rattacher à la fiche
-- active, et conflits avec une contrainte d'unicité (index unique contenant la colonne du sportif) :
-- une ligne de l'archivée qui, rattachée à l'active, doublonnerait une ligne de l'active.
-- Comparaison comme le fait l'index : deux valeurs vides (null) ne sont PAS en conflit, sauf index
-- NULLS NOT DISTINCT (corrigé le 2026-12-02 : la 1re version comptait null = null comme un conflit).
-- La fusion n'est possible que si conflits = 0 partout.
with ids as (
  select '9594f839-019b-4e4a-bde2-2570fbf86404'::uuid as archivee, '4fdb8ea0-af62-4142-8f76-9b5272725a75'::uuid as active
),
fk as (
  select c.conrelid as relid, c.conrelid::regclass::text as tbl, att.attname as col, att.attnum
  from pg_constraint c
  join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass and array_length(c.conkey, 1) = 1
),
uniques as (  -- index uniques qui contiennent la colonne du sportif, et leurs autres colonnes
  select fk.tbl, fk.col, i.indexrelid::regclass::text as idx,
    coalesce((select string_agg(case when i.indnullsnotdistinct then format('b.%I is not distinct from a.%I', a2.attname, a2.attname) else format('b.%I = a.%I', a2.attname, a2.attname) end, ' and ')
              from unnest(i.indkey::int2[]) k join pg_attribute a2 on a2.attrelid = fk.relid and a2.attnum = k
              where k <> fk.attnum), 'true') as condition,
    0 = any(i.indkey::int2[]) or i.indexprs is not null as index_expression
  from fk join pg_index i on i.indrelid = fk.relid and i.indisunique and fk.attnum = any(i.indkey::int2[])
),
lignes as (
  select fk.tbl, fk.col,
    (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s where %I = %L', fk.tbl, fk.col, ids.archivee), false, true, '')))[1]::text::int as a_deplacer
  from fk, ids
),
conflits as (
  select u.tbl, u.col, u.idx, u.index_expression,
    (xpath('/row/n/text()', query_to_xml(format(
      'select count(*) as n from %s a where a.%I = %L and exists (select 1 from %s b where b.%I = %L and %s)',
      u.tbl, u.col, ids.archivee, u.tbl, u.col, ids.active, u.condition), false, true, '')))[1]::text::int as n
  from uniques u, ids
)
select
  (select count(*) from athletes where id in (select archivee from ids) and archived and auth_user_id is null) as archivee_ok_sans_compte,
  (select count(*) from athletes where id in (select active from ids) and not archived) as active_ok,
  (select jsonb_object_agg(l.tbl || '.' || l.col, l.a_deplacer) from lignes l where l.a_deplacer > 0) as lignes_a_rattacher,
  (select coalesce(sum(a_deplacer), 0) from lignes) as total_lignes,
  (select jsonb_agg(jsonb_build_object('table', tbl, 'index', idx, 'conflits', n)) from conflits where n > 0) as conflits_unicite,
  (select coalesce(sum(n), 0) from conflits) as total_conflits,
  (select jsonb_agg(idx) from conflits where index_expression) as index_a_expression_a_verifier,
  -- Colonnes « athlete » sans clé étrangère (tables backup_* ignorées) et lignes de l'archivée dedans
  (select jsonb_agg(jsonb_build_object('colonne', col.table_name || '.' || col.column_name,
      'lignes_archivee', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I where %I = %L', col.table_name, col.column_name, (select archivee from ids)), false, true, '')))[1]::text::int))
   from information_schema.columns col
   where col.table_schema = 'public' and col.column_name ilike '%athlete%' and col.data_type = 'uuid'
     and col.table_name not like 'backup%' and col.table_name <> 'athletes'
     and not exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
                     where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass
                       and c.conrelid = format('public.%I', col.table_name)::regclass and a.attname = col.column_name)) as colonnes_athlete_sans_cle,
  (select jsonb_agg(jsonb_build_object('programme', p.title, 'seances', (select count(*) from program_sessions s where s.program_id = p.id)))
     from programs p where p.athlete_id in (select archivee from ids)) as programmes_qui_passeront_chez_l_active;
