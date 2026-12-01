-- Retrait des colonnes Reps / Kg vides sur les exercices en durée du point 5. ÉCRITURE.
-- Lancer d'abord colonnes_vides_apercu_2026-12-01.sql (attendu : 313 exercices, kg 313, reps 306).
-- Périmètre : exercices modifiés par le point 5 (backup_reps_exercice_2026_12_01) dont une série porte une
-- durée (values.hold_s). Une colonne Reps ou Kg n'est retirée que si elle n'a AUCUNE valeur prescrite dans
-- les séries ET aucune valeur réalisée ni prescription figée côté sportif. Seule la liste des colonnes
-- (metrics) change : aucune valeur n'est touchée, et une colonne retirée revient avec ses valeurs si on la
-- remet dans l'éditeur. Les autres exercices (dont toutes les colonnes Kg laissées vides pour que le
-- sportif saisisse sa charge) ne sont pas concernés.
-- Un seul bloc DO = une seule transaction. Copie des mesures d'avant dans backup_colonnes_vides_2026_12_01
-- (une fois ; RLS, aucun droit API). Contrôle interne : au moindre écart, exception et rien n'est modifié.
-- Relançable sans effet.
do $colonnes$
declare
  photo jsonb;
  nb int;
  ecarts int;
begin
  with ex as (
    select pe.id, pe.metrics, pe.set_details
    from program_exercises pe
    where pe.id in (select b.id from backup_reps_exercice_2026_12_01 b)
      and not (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null)
      and jsonb_typeof(pe.metrics) = 'array'
      and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
                  where coalesce(d -> 'values' ->> 'hold_s', '') <> '')
  ),
  cols as (
    select ex.id, ex.metrics, m.k,
      exists (select 1 from jsonb_array_elements(case when jsonb_typeof(ex.set_details) = 'array' then ex.set_details else '[]'::jsonb end) d
              where coalesce(d -> 'values' ->> m.k, '') <> '') as prescrit,
      exists (select 1 from program_exercise_sets st where st.program_exercise_id = ex.id and (
                case m.k
                  when 'reps' then coalesce(to_jsonb(st) ->> 'reps_done', '') <> '' or coalesce(to_jsonb(st) ->> 'reps_prescribed', '') <> ''
                  else coalesce(to_jsonb(st) ->> 'kg_done', '') <> '' or coalesce(to_jsonb(st) ->> 'kg_prescribed', '') <> ''
                end)) as realise
    from ex, jsonb_array_elements_text(ex.metrics) as m(k)
    where m.k in ('reps', 'kg')
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id::text, 'avant', t.metrics, 'retirer', t.retirer)), '[]')
    into photo
  from (select id, metrics, jsonb_agg(k) as retirer from cols where not prescrit and not realise group by id, metrics) t;

  create table if not exists public.backup_colonnes_vides_2026_12_01 as
    select pe.id, pe.metrics, now() as copie_le
    from program_exercises pe where pe.id::text in (select x ->> 'id' from jsonb_array_elements(photo) x);
  alter table public.backup_colonnes_vides_2026_12_01 enable row level security;
  revoke all on public.backup_colonnes_vides_2026_12_01 from anon, authenticated;

  update program_exercises pe
  set metrics = (select jsonb_agg(x order by o) from jsonb_array_elements_text(c.avant) with ordinality as y(x, o) where not (c.retirer ? x))
  from jsonb_to_recordset(photo) as c(id text, avant jsonb, retirer jsonb)
  where pe.id::text = c.id;
  get diagnostics nb = row_count;

  -- Contrôle : mesures = avant moins les colonnes retirées (ordre gardé), hold_s toujours là, jamais vide.
  select count(*) into ecarts
  from jsonb_to_recordset(photo) as c(id text, avant jsonb, retirer jsonb)
  join program_exercises pe on pe.id::text = c.id
  where pe.metrics is distinct from (select jsonb_agg(x order by o) from jsonb_array_elements_text(c.avant) with ordinality as y(x, o) where not (c.retirer ? x))
     or not (pe.metrics ? 'hold_s')
     or jsonb_array_length(pe.metrics) = 0
     or pe.metrics ?| array(select jsonb_array_elements_text(c.retirer));
  if ecarts > 0 or nb <> jsonb_array_length(photo) then
    raise exception 'Contrôle échoué : % exercice(s) en écart, % modifié(s) pour % attendu(s). Rien n''a été modifié.', ecarts, nb, jsonb_array_length(photo);
  end if;
  raise notice 'Contrôle OK : colonnes vides retirées sur % exercices.', nb;
end
$colonnes$;
