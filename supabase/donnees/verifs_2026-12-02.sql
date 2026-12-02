-- Vérifications du 2026-12-02. LECTURE SEULE, une ligne.
-- 1. Toutes les tables backup_* présentes (lignes exactes, taille).
-- 2. Pointet : les lignes de program_completions en conflit sur program_completions_strava_activity_uidx
--    (même valeur des colonnes de l'index, hors colonne du sportif, sur les deux fiches).
with idx as (
  select (select array_agg(a.attname order by k.ord) from unnest(i.indkey::int2[]) with ordinality as k(attnum, ord)
            join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum where a.attname <> 'athlete_id') as cols,
         pg_get_indexdef(i.indexrelid) as definition
  from pg_index i where i.indexrelid = 'public.program_completions_strava_activity_uidx'::regclass
),
cle as (  -- valeur des colonnes de l'index pour chaque completion des deux fiches
  select pc.*, (select jsonb_object_agg(k, to_jsonb(pc) -> k) from idx, unnest(idx.cols) k) as cle_index
  from program_completions pc
  where pc.athlete_id in ('9594f839-019b-4e4a-bde2-2570fbf86404', '4fdb8ea0-af62-4142-8f76-9b5272725a75')
)
select
  (select jsonb_agg(jsonb_build_object('table', c.relname,
      'lignes', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::int,
      'taille', pg_size_pretty(pg_total_relation_size(c.oid))) order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'backup%') as tables_backup,
  (select definition from idx) as index_conflit,
  (select jsonb_agg(jsonb_build_object(
      'fiche', case when x.athlete_id = '9594f839-019b-4e4a-bde2-2570fbf86404' then 'archivée (Nicolas Pointet)' else 'active (Pointet nicolas)' end,
      'cle_index', x.cle_index,
      'date', to_jsonb(x) -> 'completed_at',
      'programme', p.title, 'seance', s.title, 'ligne', to_jsonb(x)) order by x.athlete_id)
   from cle x
   left join program_sessions s on s.id = x.program_session_id
   left join programs p on p.id = s.program_id
   where x.cle_index is not null and not exists (select 1 from jsonb_each(x.cle_index) v where v.value = 'null'::jsonb)
     and exists (select 1 from cle y where y.athlete_id <> x.athlete_id and y.cle_index = x.cle_index)) as pointet_lignes_en_conflit,
  -- Tables qui référencent program_completions (ce que la suppression d'une completion entraînerait)
  (select jsonb_agg(c.conrelid::regclass::text || ' (' || case c.confdeltype when 'c' then 'cascade' when 'n' then 'mis à null' else 'BLOQUE' end || ')')
     from pg_constraint c where c.contype = 'f' and c.confrelid = 'public.program_completions'::regclass) as dependances_program_completions;
