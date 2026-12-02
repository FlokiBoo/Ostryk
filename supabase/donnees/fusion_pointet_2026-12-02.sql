-- Fusion de la fiche ARCHIVÉE « Nicolas Pointet » (9594f839…) dans la fiche active « Pointet nicolas »
-- (4fdb8ea0…). ÉCRITURE. Lancer d'abord fusion_pointet_apercu_2026-12-02.sql (total_conflits = 0),
-- et faire un export de la base.
-- Toutes les lignes qui référencent la fiche archivée (toute table avec une clé étrangère vers
-- athletes) sont rattachées à la fiche active. La fiche archivée reste, vide, archivée.
-- Un seul bloc DO = une seule transaction :
--   1. garde-fous : la bonne fiche archivée sans compte, la bonne fiche active ;
--   2. refus si une ligne rattachée doublonnerait une ligne de l'active (index unique) ;
--   3. copie de chaque ligne déplacée dans backup_fusion_pointet_2026_12_02 (table, colonne, ligne en
--      JSON ; RLS, aucun droit API) ;
--   4. rattachement, puis contrôle : plus aucune ligne ne pointe vers l'archivée, et autant de lignes
--      rattachées que de lignes copiées. Sinon exception : rien n'est modifié.
-- Relançable : une fois fusionnée, l'archivée n'a plus de lignes, le bloc ne fait plus rien.
do $fusion$
declare
  archivee constant uuid := '9594f839-019b-4e4a-bde2-2570fbf86404';
  active constant uuid := '4fdb8ea0-af62-4142-8f76-9b5272725a75';
  r record;
  u record;
  n int;
  conflits int := 0;
  copiees int := 0;
  deplacees int := 0;
  restes int := 0;
  detail text := '';
begin
  if not exists (select 1 from athletes where id = archivee and name = 'Nicolas Pointet' and archived and auth_user_id is null)
     or not exists (select 1 from athletes where id = active and name = 'Pointet nicolas' and not archived) then
    raise exception 'Garde-fou : fiches introuvables ou dans un état inattendu. Rien n''a été modifié.';
  end if;

  create table if not exists public.backup_fusion_pointet_2026_12_02 (tbl text, col text, ligne jsonb, copie_le timestamptz default now());
  alter table public.backup_fusion_pointet_2026_12_02 enable row level security;
  revoke all on public.backup_fusion_pointet_2026_12_02 from anon, authenticated;

  -- 2. Conflits d'unicité
  for u in
    select c.conrelid::regclass::text as tbl, att.attname as col, i.indexrelid::regclass::text as idx,
      coalesce((select string_agg(format('b.%I is not distinct from a.%I', a2.attname, a2.attname), ' and ')
                from unnest(i.indkey::int2[]) k join pg_attribute a2 on a2.attrelid = c.conrelid and a2.attnum = k
                where k <> att.attnum), 'true') as condition
    from pg_constraint c
    join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
    join pg_index i on i.indrelid = c.conrelid and i.indisunique and att.attnum = any(i.indkey::int2[])
    where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass and array_length(c.conkey, 1) = 1
  loop
    execute format('select count(*) from %s a where a.%I = $1 and exists (select 1 from %s b where b.%I = $2 and %s)',
                   u.tbl, u.col, u.tbl, u.col, u.condition) into n using archivee, active;
    if n > 0 then conflits := conflits + n; detail := detail || format(' %s (%s) : %s ;', u.tbl, u.idx, n); end if;
  end loop;
  if conflits > 0 then
    raise exception 'Fusion refusée : % conflit(s) d''unicité :%. Rien n''a été modifié.', conflits, detail;
  end if;

  -- 3 et 4. Copie puis rattachement, table par table
  for r in
    select c.conrelid::regclass::text as tbl, att.attname as col
    from pg_constraint c
    join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass and array_length(c.conkey, 1) = 1
  loop
    execute format('insert into public.backup_fusion_pointet_2026_12_02 (tbl, col, ligne) select %L, %L, to_jsonb(t) from %s t where t.%I = $1',
                   r.tbl, r.col, r.tbl, r.col) using archivee;
    get diagnostics n = row_count;
    copiees := copiees + n;
    execute format('update %s set %I = $1 where %I = $2', r.tbl, r.col, r.col) using active, archivee;
    get diagnostics n = row_count;
    deplacees := deplacees + n;
    execute format('select count(*) from %s where %I = $1', r.tbl, r.col) into n using archivee;
    restes := restes + n;
  end loop;

  if restes > 0 or copiees <> deplacees then
    raise exception 'Contrôle échoué : % ligne(s) pointent encore vers l''archivée, % copiée(s) pour % rattachée(s). Rien n''a été modifié.', restes, copiees, deplacees;
  end if;
  raise notice 'Fusion OK : % ligne(s) rattachées à « Pointet nicolas » ; « Nicolas Pointet » reste archivée et vide.', deplacees;
end
$fusion$;
