-- Suppression de la fiche ARCHIVÉE « Nicolas Pointet » (9594f839…), doublon de « Pointet nicolas », qui est GARDÉE.
-- ÉCRITURE, IRRÉVERSIBLE. Lancer d'abord suppression_pointet_apercu_2026-12-01.sql, et faire un export.
-- Un seul bloc DO = une seule transaction : au moindre blocage, rien n'est supprimé.
-- exercise_performance_history ne se supprime pas en cascade (elle bloquerait) : ses lignes de CETTE
-- fiche sont supprimées d'abord. Le reste suit la cascade décrite par l'aperçu. Aucun compte de connexion
-- (la fiche n'en a pas).
do $suppression$
declare
  cible constant uuid := '9594f839-019b-4e4a-bde2-2570fbf86404';   -- « Nicolas Pointet », archivée
  gardee constant uuid := '4fdb8ea0-af62-4142-8f76-9b5272725a75';  -- « Pointet nicolas », active
  nb_hist int;
  nb int;
begin
  -- Garde-fous : la bonne fiche, archivée, sans compte de connexion.
  if not exists (select 1 from athletes where id = cible and name = 'Nicolas Pointet' and archived and auth_user_id is null) then
    raise exception 'Garde-fou : fiche % introuvable, ou plus archivée, ou avec un compte de connexion. Rien n''a été supprimé.', cible;
  end if;

  -- On garde la fiche la plus complète : refus si l'archivée a plus d'historique que l'active.
  if (select count(*) from program_completions where athlete_id = cible)
       > (select count(*) from program_completions where athlete_id = gardee)
     or (select count(*) from program_exercise_sets where athlete_id = cible)
       > (select count(*) from program_exercise_sets where athlete_id = gardee) then
    raise exception 'Garde-fou : la fiche archivée a plus de séances ou de séries réalisées que « Pointet nicolas ». Rien n''a été supprimé : il faut fusionner, pas supprimer.';
  end if;

  delete from exercise_performance_history where athlete_id = cible;
  get diagnostics nb_hist = row_count;
  delete from athletes where id = cible;
  get diagnostics nb = row_count;
  if nb <> 1 then
    raise exception 'Contrôle : % fiche(s) supprimée(s) au lieu de 1. Rien n''a été supprimé.', nb;
  end if;
  if not exists (select 1 from athletes where id = gardee and not archived) then
    raise exception 'Contrôle : la fiche active « Pointet nicolas » n''est plus là. Rien n''a été supprimé.';
  end if;
  raise notice 'Supprimé : fiche « Nicolas Pointet » (archivée) et % ligne(s) d''historique de performance. « Pointet nicolas » gardée.', nb_hist;
end
$suppression$;
