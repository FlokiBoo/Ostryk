-- Notes d'exercice → consigne (program_exercises.instruction).
--
-- Règle : la consigne est la source pour tout l'exercice, set_details[i].note la source série par
-- série. Le résumé program_exercises.note (recalculé par l'éditeur à chaque enregistrement) cesse
-- d'être une source ; la colonne sera supprimée plus tard, dans une migration séparée.
--
-- Comptage du 2026-11-30 (supabase/donnees/controle_notes_2026-11-30.sql) :
--   cardio 624, échauffement / retour au calme 8, note d'exercice seule 4609 → 5241 consignes.
--   Aucune consigne déjà remplie, aucun résumé divergent, aucune note par série.
-- Les cas « même note sur toutes les séries » et « seule la série 1 » (0 aujourd'hui) sont traités
-- quand même : l'éditeur en ligne permet d'en créer d'ici l'exécution.
-- Notes différentes d'une série à l'autre : rien n'est touché.
--
-- Sans risque pour le code en ligne : la vue sportif affiche déjà la consigne (livraison 1).
-- Une consigne déjà saisie n'est jamais écrasée (ligne ignorée).

begin;

-- 1. Note d'exercice sans aucune note de série (cardio, échauffement, notes d'avant les notes
--    par série) : elle devient la consigne.
update program_exercises pe
set instruction = trim(pe.note), note = null
where nullif(trim(pe.note), '') is not null
  and nullif(trim(pe.instruction), '') is null
  and not exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
    where nullif(trim(d->>'note'), '') is not null
  );

-- 2. Même note sur toutes les séries, ou note sur la seule série 1 : elle devient la consigne et
--    quitte les séries.
with stats as (
  select pe.id,
    greatest(
      case when jsonb_typeof(pe.set_details) = 'array' then jsonb_array_length(pe.set_details) else 0 end,
      coalesce(nullif(regexp_replace(pe.sets::text, '\D', '', 'g'), '')::int, 0),
      1
    ) as nb_series,
    array(select nullif(trim(x.d->>'note'), '') from jsonb_array_elements(pe.set_details) with ordinality as x(d, i) order by x.i) as notes
  from program_exercises pe
  where jsonb_typeof(pe.set_details) = 'array'
    and nullif(trim(pe.instruction), '') is null
),
cibles as (
  select id, (select n from unnest(notes) n where n is not null limit 1) as note_commune
  from stats
  where (select count(distinct n) from unnest(notes) n where n is not null) = 1
    and (
      (select count(*) from unnest(notes) n where n is not null) = nb_series   -- toutes les séries
      or ((select count(*) from unnest(notes) n where n is not null) = 1 and notes[1] is not null)  -- série 1 seule
    )
)
update program_exercises pe
set instruction = cibles.note_commune,
    note = null,
    set_details = (select jsonb_agg(x.d - 'note' order by x.i) from jsonb_array_elements(pe.set_details) with ordinality as x(d, i))
from cibles
where pe.id = cibles.id;

commit;

-- Contrôle (lecture seule) : relancer supabase/donnees/controle_notes_2026-11-30.sql.
-- Attendu : les catégories 1 à 5 à 0 (les 5241 exercices passent en « 0. sans note » puisque leur
-- note est vidée) ; seule la catégorie 6 (notes différentes) peut rester.
--   select count(*) from program_exercises where nullif(trim(instruction), '') is not null;  -- ≥ 5241
