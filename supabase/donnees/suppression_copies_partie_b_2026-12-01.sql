-- Suppression des copies du 2026-12-01 (prises APRÈS la conversion de 10h : sans utilité). ÉCRITURE.
-- Ne touche qu'à ces deux tables ; les tables de l'application ne sont pas concernées.
do $suppression$
begin
  drop table if exists public.backup_program_exercises_2026_12_01;
  drop table if exists public.backup_program_exercise_sets_2026_12_01;
  raise notice 'Copies restantes : %', (select count(*) from pg_class where relname in ('backup_program_exercises_2026_12_01', 'backup_program_exercise_sets_2026_12_01'));
end
$suppression$;
