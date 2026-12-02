-- Vérification après la fusion Pointet. LECTURE SEULE, une ligne.
-- Attendu : lignes_copiees = 52, lignes_restant_sur_archivee = 0, archivee toujours là et archivée.
with fk as (
  select c.conrelid::regclass::text as tbl, att.attname as col
  from pg_constraint c join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass and array_length(c.conkey, 1) = 1
)
select
  (select count(*) from backup_fusion_pointet_2026_12_02) as lignes_copiees,
  (select jsonb_object_agg(tbl, nb) from (select tbl, count(*) as nb from backup_fusion_pointet_2026_12_02 group by tbl) t) as copiees_par_table,
  (select coalesce(sum((xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s where %I = %L', fk.tbl, fk.col,
     '9594f839-019b-4e4a-bde2-2570fbf86404'), false, true, '')))[1]::text::int), 0) from fk) as lignes_restant_sur_archivee,
  (select jsonb_build_object('nom', name, 'archivee', archived) from athletes where id = '9594f839-019b-4e4a-bde2-2570fbf86404') as fiche_archivee,
  (select jsonb_agg(title order by title) from programs where athlete_id = '4fdb8ea0-af62-4142-8f76-9b5272725a75') as programmes_active,
  (select count(*) from program_completions where athlete_id = '4fdb8ea0-af62-4142-8f76-9b5272725a75') as seances_validees_active,
  (select jsonb_agg(jsonb_build_object('groupe', to_jsonb(g) ->> 'name', 'chef', to_jsonb(gm) ->> 'is_leader'))
     from group_members gm left join groups g on g.id = gm.group_id
     where gm.athlete_id = '4fdb8ea0-af62-4142-8f76-9b5272725a75') as groupes_active;
