-- Suppression des deux fiches « Nicolas Pointet » / « Pointet nicolas ». ÉCRITURE, IRRÉVERSIBLE.
-- Lancer d'abord suppression_pointet_apercu_2026-12-01.sql, et faire un export de la base.
-- Un seul bloc DO = une seule transaction : si une table BLOQUE la suppression, rien n'est supprimé.
-- Supprime les deux fiches (et tout ce qui leur est rattaché en cascade, cf. l'aperçu) et leurs comptes
-- de connexion (auth.users), sans lesquels un compte orphelin resterait.
do $suppression$
declare
  ids uuid[];
  comptes uuid[];
  nb int;
begin
  select array_agg(distinct p.athlete_id) into ids
  from program_exercises pe
  join program_sessions ps on ps.id = pe.program_session_id
  join programs p on p.id = ps.program_id
  where pe.id in ('c27543b2-e821-49fb-986f-b79e6bad5d75', 'f7865a44-42e0-4fdd-a4aa-68d509376660');

  -- Garde-fou : exactement deux fiches, toutes deux « Pointet ».
  if coalesce(array_length(ids, 1), 0) <> 2
     or (select count(*) from athletes where id = any(ids) and name ilike '%pointet%') <> 2 then
    raise exception 'Garde-fou : % fiche(s) trouvée(s), attendu 2 fiches « Pointet ». Rien n''a été supprimé.', coalesce(array_length(ids, 1), 0);
  end if;

  select array_agg(auth_user_id) filter (where auth_user_id is not null) into comptes from athletes where id = any(ids);

  delete from athletes where id = any(ids);
  get diagnostics nb = row_count;
  if nb <> 2 then
    raise exception 'Contrôle : % fiche(s) supprimée(s) au lieu de 2. Rien n''a été supprimé.', nb;
  end if;
  if comptes is not null then
    delete from auth.users where id = any(comptes);
  end if;
  raise notice 'Supprimé : % fiches, % compte(s) de connexion.', nb, coalesce(array_length(comptes, 1), 0);
end
$suppression$;
