-- Consigne et tempo portés par l'exercice, saisis une fois par le coach.
--
-- instruction : consigne de l'exercice (**gras**, liens), affichée au-dessus des séries, côté
--               coach et sportif. Les notes par série (set_details[i].note) restent pour le ponctuel.
-- tempo       : tempo de l'exercice (ex. 30X1). Il était répété dans chaque set_details[i].tempo ;
--               l'éditeur continue d'y recopier le tempo d'exercice pour les écrans qui le lisent
--               encore là (TempoBadge, ancienne vue sportif).
--
-- Additive. À exécuter AVANT de mettre en ligne le code : l'éditeur de séance sélectionne ces
-- colonnes, sans elles il ne s'ouvre plus.

alter table program_exercises
  add column if not exists instruction text,
  add column if not exists tempo text;

comment on column program_exercises.instruction is
  'Consigne de l''exercice, saisie une fois par le coach, affichée au-dessus des séries.';
comment on column program_exercises.tempo is
  'Tempo de l''exercice (ex. 30X1). Recopié dans set_details[i].tempo pour les anciens lecteurs.';

-- Tempo d'exercice = premier tempo de série trouvé (ce que la vue sportif affiche déjà).
update program_exercises pe
set tempo = (
  select d->>'tempo' from jsonb_array_elements(pe.set_details) with ordinality as t(d, i)
  where coalesce(d->>'tempo', '') <> '' order by i limit 1
)
where pe.tempo is null and jsonb_typeof(pe.set_details) = 'array';

-- À lancer AVANT l'update ci-dessus pour voir ce qui sera unifié — exercices dont les séries
-- avaient des tempos différents (seul le premier est gardé comme tempo d'exercice) :
--   select pe.id, pe.name, array_agg(distinct d->>'tempo') as tempos
--   from program_exercises pe, jsonb_array_elements(coalesce(pe.set_details, '[]')) d
--   where coalesce(d->>'tempo', '') <> ''
--   group by pe.id, pe.name having count(distinct d->>'tempo') > 1;
