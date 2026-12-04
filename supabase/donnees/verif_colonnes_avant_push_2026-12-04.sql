-- Lecture seule (2026-12-04) : colonnes dont dépend le code à pousser. Ne modifie rien.
-- Attendu : colonnes_exercice = 4, colonnes_series = 4, colonne_note = 1, copies_backup = 8.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'program_exercises'
     and column_name in ('instruction', 'set_details', 'tempo', 'metrics')) as colonnes_exercice,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'program_exercise_sets'
     and column_name in ('reps_prescribed', 'kg_prescribed', 'sec_done', 'sec_prescribed')) as colonnes_series,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'program_exercises'
     and column_name = 'note') as colonne_note,
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name like 'backup\_%') as copies_backup;
