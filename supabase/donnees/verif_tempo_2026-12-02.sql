-- Vérification après la migration tempo. LECTURE SEULE, une ligne.
-- Attendu : series_avec_cle_tempo = 0, copie = 637, exercices_avec_tempo inchangé (74 avant).
select
  (select count(*) from program_exercises pe,
     jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
   where jsonb_typeof(d) = 'object' and d ? 'tempo') as series_avec_cle_tempo,
  (select count(*) from backup_tempo_2026_12_02) as copie,
  (select count(*) from program_exercises where coalesce(tempo, '') <> '') as exercices_avec_tempo,
  (select count(*) from backup_tempo_2026_12_02 b join program_exercises pe on pe.id = b.id
     where pe.tempo is distinct from b.tempo) as exercices_dont_le_tempo_a_change;
