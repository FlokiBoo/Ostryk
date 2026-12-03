-- Suppression des 6 copies de sécurité des 01 et 02/12. ÉCRITURE, IRRÉVERSIBLE. Prévu le 2026-12-08.
-- Préalables : export récent vérifié ; la migration tempo est vérifiée (q1 = 0, q3 = 0 le 2026-12-02).
-- Liste EXPLICITE : aucune autre table backup_* n'est touchée. Un seul bloc DO = une seule transaction.
-- Contrôle : plus aucune des 6 tables à la fin, sinon exception et rien n'est supprimé.
do $suppression$
declare
  copies constant text[] := array[
    'backup_program_exercises_2026_12_01',     -- 6340 lignes : copie du 01/12 11:20 (après la partie B)
    'backup_program_exercise_sets_2026_12_01', -- 2347 lignes : copie du 01/12 11:20
    'backup_reps_exercice_2026_12_01',         -- 3461 lignes : avant le point 5 (01/12 19:40)
    'backup_colonnes_vides_2026_12_01',        --  313 lignes : avant le retrait des colonnes vides (01/12 19:46)
    'backup_fusion_pointet_2026_12_02',        --   52 lignes : lignes déplacées par la fusion Pointet (02/12 21:41)
    'backup_tempo_2026_12_02'                  --  637 lignes : avant la migration tempo (02/12 21:46)
  ];
  t text;
  detail text := '';
  restantes int;
begin
  foreach t in array copies loop
    if to_regclass('public.' || t) is not null then
      detail := detail || format(' %s (%s lignes) ;', t, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', t), false, true, '')))[1]::text);
      execute format('drop table public.%I', t);
    else
      detail := detail || format(' %s (déjà absente) ;', t);
    end if;
  end loop;
  select count(*) into restantes from unnest(copies) c where to_regclass('public.' || c) is not null;
  if restantes > 0 then
    raise exception 'Contrôle échoué : % copie(s) encore présente(s). Rien n''a été supprimé.', restantes;
  end if;
  raise notice 'Contrôle OK : copies supprimées :%', detail;
end
$suppression$;
