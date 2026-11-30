-- Tempo : une seule source, program_exercises.tempo. Les tempos par série (set_details[i].tempo)
-- ne sont plus ni écrits ni lus.
--
-- À exécuter APRÈS la mise en ligne du code qui lit program_exercises.tempo : avant, l'éditeur en
-- ligne écrit encore le tempo série par série, et la vue sportif le lit là.

begin;

-- 1. Un coach a pu modifier un tempo avec l'ancien éditeur entre la migration
--    20261130080000 et la mise en ligne : le tempo de série est alors le plus récent.
update program_exercises pe
set tempo = sub.t
from (
  select p2.id,
    (select d->>'tempo' from jsonb_array_elements(p2.set_details) with ordinality as x(d, i)
      where coalesce(d->>'tempo', '') <> '' order by i limit 1) as t
  from program_exercises p2
  where jsonb_typeof(p2.set_details) = 'array'
) sub
where sub.id = pe.id and sub.t is not null and pe.tempo is distinct from sub.t;

-- 2. Retrait de la clé tempo dans chaque série (ordre des séries conservé).
update program_exercises pe
set set_details = (
  select jsonb_agg(d - 'tempo' order by i)
  from jsonb_array_elements(pe.set_details) with ordinality as x(d, i)
)
where jsonb_typeof(pe.set_details) = 'array'
  and exists (select 1 from jsonb_array_elements(pe.set_details) d where d ? 'tempo');

commit;

-- Contrôle : doit renvoyer 0.
--   select count(*) from program_exercises pe, jsonb_array_elements(coalesce(pe.set_details, '[]')) d
--   where d ? 'tempo';
