-- Avant d'activer la sauvegarde automatique : le rôle de connexion peut-il lire tout le schéma auth ?
-- LECTURE SEULE, une ligne. À lancer avec le même utilisateur que pg_dump (postgres).
select
  current_user as utilisateur,
  current_setting('server_version') as version_serveur,
  current_setting('server_version_num')::int / 10000 as version_majeure_serveur,
  has_schema_privilege('auth', 'USAGE') as acces_schema_auth,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'auth' and c.relkind in ('r', 'p')) as tables_auth,
  (select coalesce(jsonb_agg(c.relname order by c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'auth' and c.relkind in ('r', 'p') and not has_table_privilege(c.oid, 'SELECT')) as tables_auth_non_lisibles,
  (select coalesce(jsonb_agg(c.relname order by c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace
     -- CASE : has_sequence_privilege lève une erreur sur un objet qui n'est pas une séquence, et le
     -- filtre relkind = 'S' n'est pas forcément évalué avant lui.
     where n.nspname = 'auth' and c.relkind = 'S' and case when c.relkind = 'S' then not has_sequence_privilege(c.oid, 'SELECT') else false end) as sequences_auth_non_lisibles,
  (select coalesce(jsonb_agg(c.relname order by c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not has_table_privilege(c.oid, 'SELECT')) as tables_public_non_lisibles;
