-- Cardio : remise des séries converties à 10h dans leur ancien format (values.hold_s → sec). ÉCRITURE.
-- À lancer seulement après le correctif éditeur b2a52c7 (en ligne depuis le 2026-12-01 17:05) :
-- avant lui, l'éditeur vidait les séries cardio à chaque enregistrement.
-- Un seul bloc DO = une seule transaction (l'éditeur SQL Supabase valide sinon instruction par instruction).
--   1. Copie des lignes concernées dans backup_cardio_2026_12_01 (une fois ; RLS, aucun droit API).
--   2. Chaque série cardio au format `values` → { reps, kg, sec } + ses autres clés (note…).
--   3. Contrôle : chaque valeur retrouvée à l'identique, plus aucune série cardio en `values`,
--      aucune ligne non cardio modifiée. Sinon exception : rien n'est modifié.
-- Relançable : une série déjà remise n'a plus de `values`.
do $cardio$
declare
  photo jsonb;
  ecarts int;
  restes int;
  nb int;
begin
  create table if not exists public.backup_cardio_2026_12_01 as
    select id, set_details, now() as copie_le from public.program_exercises
    where (pace_base is not null or pct_low is not null or pct_high is not null or cardio_structure is not null)
      and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(set_details) = 'array' then set_details else '[]'::jsonb end) d where d ? 'values');
  alter table public.backup_cardio_2026_12_01 enable row level security;
  revoke all on public.backup_cardio_2026_12_01 from anon, authenticated;

  -- Photo des séries à remettre (en mémoire, pas de table temporaire)
  select coalesce(jsonb_agg(jsonb_build_object('id', pe.id::text, 'i', x.i, 'v', x.d->'values', 'reste', x.d - 'values')), '[]')
    into photo
  from program_exercises pe,
    jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) with ordinality as x(d, i)
  where (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null)
    and x.d ? 'values';

  update program_exercises pe
  set set_details = (
    select jsonb_agg(
      case when d ? 'values' then
        (d - 'values')
          || jsonb_strip_nulls(jsonb_build_object('reps', d->'values'->'reps', 'kg', d->'values'->'kg', 'sec', coalesce(d->'values'->'hold_s', d->'values'->'sec')))
          || ((d->'values') - 'reps' - 'kg' - 'hold_s' - 'sec')   -- autre mesure éventuelle : gardée telle quelle
      else d end
      order by i)
    from jsonb_array_elements(pe.set_details) with ordinality as x(d, i))
  where (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null)
    and jsonb_typeof(pe.set_details) = 'array'
    and exists (select 1 from jsonb_array_elements(pe.set_details) d where d ? 'values');
  get diagnostics nb = row_count;

  select count(*) into ecarts
  from jsonb_to_recordset(photo) as c(id text, i int, v jsonb, reste jsonb)
  join program_exercises pe on pe.id::text = c.id
  cross join lateral (select pe.set_details -> (c.i - 1) as d) s
  where s.d ? 'values'
     or s.d->'reps' is distinct from c.v->'reps'
     or s.d->'kg' is distinct from c.v->'kg'
     or s.d->'sec' is distinct from coalesce(c.v->'hold_s', c.v->'sec')
     or (s.d - 'reps' - 'kg' - 'sec') is distinct from (c.reste || ((c.v) - 'reps' - 'kg' - 'hold_s' - 'sec'));
  select count(*) into restes
  from program_exercises pe, jsonb_array_elements(case when jsonb_typeof(pe.set_details) = 'array' then pe.set_details else '[]'::jsonb end) d
  where (pe.pace_base is not null or pe.pct_low is not null or pe.pct_high is not null or pe.cardio_structure is not null) and d ? 'values';
  if ecarts > 0 or restes > 0 or nb <> (select count(distinct c.id) from jsonb_to_recordset(photo) as c(id text)) then
    raise exception 'Contrôle échoué : % série(s) avec écart, % série(s) cardio encore en values, % exercice(s) modifié(s). Rien n''a été modifié.', ecarts, restes, nb;
  end if;
  raise notice 'Contrôle OK : % séries cardio remises en sec dans % exercices.', jsonb_array_length(photo), nb;
end
$cardio$;
