-- Espace coach privé (multi-coach). ÉCRITURE — resserre des droits.
-- Faire un export de la base juste avant. Retour arrière : 20261204090000_espace_coach_prive_retour.sql.
--
-- Jusqu'ici, l'admin voyait tout : is_own_or_admin() laissait passer is_admin_user() sur les données
-- de n'importe quel coach. Décision du 2026-12-04 : l'espace d'un coach invité est privé, y compris
-- pour l'admin (qui ne voit plus que la liste des coachs et leur nombre de clients, via
-- /api/admin/coachs, côté serveur). Ce bloc :
--   1. is_own_or_admin(x) : x = moi, OU x est null (contenu commun / plateforme) et je suis admin.
--      L'admin garde donc la main sur la bibliothèque commune (coach_id null), plus sur le reste.
--   2. Lecture des bibliothèques (movements, tips, recettes, aliments, activation_presets) : retire le
--      « OR is_admin_user() » — l'admin lit le commun et les siens, pas les ajouts privés des autres.
--   3. athletes_insert : un coach ne crée de sportif que pour lui-même.
--   4. programs / program_sessions / program_exercises : le coach du sportif garde la main sur un
--      programme même si programs.coach_id est vide (programme créé par le sportif, ou ancien
--      MicrocyclesBlock qui n'écrivait pas coach_id) — jusqu'ici seul le passe-droit admin couvrait
--      ces lignes. Et rattrapage de coach_id sur ces programmes (18 au 2026-12-01).
--   5. offer_requests / offer_purchases : réservés à l'admin (ses offres, son Stripe) au lieu de
--      « n'importe quel coach ».
--   6. tracked_movements / activity_definitions : tout coach peut toujours en ajouter, seul l'admin
--      modifie ou supprime (un coach invité ne doit pas pouvoir effacer les records des autres).
-- Copies : backup_rls_2026_12_04 (policies + fonctions avant), backup_programmes_coach_2026_12_04
-- (RLS, aucun droit API). Contrôle interne en fin de bloc, en simulant l'admin et un autre coach :
-- au moindre écart, exception et rien n'est modifié. Relançable sans effet.
do $espace_coach$
declare
  admin_id uuid;
  autre_id uuid := gen_random_uuid();  -- coach fictif : seulement pour évaluer les fonctions
  nb int;
  nb_rattrapes int;
  nb_policies_avant int;
  nb_policies_apres int;
  def text;
begin
  select id into admin_id from public.coaches where is_admin order by created_at limit 1;
  if admin_id is null then raise exception 'Aucun coach admin trouvé : arrêt.'; end if;

  -- État de départ attendu (dump du 2026-12-01). Si la base a bougé, on s'arrête plutôt que
  -- d'écraser une policy qu'on ne connaît pas.
  select count(*) into nb from pg_policies where schemaname = 'public' and (tablename, policyname) in (
    ('programs', 'coach owns program'), ('program_sessions', 'coach owns program_session'),
    ('program_exercises', 'coach owns program_exercise'), ('athletes', 'athletes_insert'),
    ('movements', 'movements_select'), ('tips', 'tips_select'), ('recettes', 'recettes_select'),
    ('aliments', 'aliments_select'), ('activation_presets', 'activation_presets_select'),
    ('offer_requests', 'offer_requests_select'), ('offer_requests', 'offer_requests_update'),
    ('offer_requests', 'offer_requests_delete'), ('offer_purchases', 'offer_purchases_select'),
    ('tracked_movements', 'tracked_movements_update'), ('tracked_movements', 'tracked_movements_delete'),
    ('activity_definitions', 'activity_definitions_update'), ('activity_definitions', 'activity_definitions_delete'));
  def := pg_get_functiondef('public.is_own_or_admin(uuid)'::regprocedure);
  if nb <> 17 then raise exception 'Policies attendues : 17, trouvées : %. Arrêt, rien n''est modifié.', nb; end if;
  if def not like '%target_coach_id = auth.uid() or is_admin_user()%'
     and def not like '%target_coach_id is null and public.is_admin_user()%' then
    raise exception 'is_own_or_admin() a une définition inattendue : %', def;
  end if;
  select count(*) into nb_policies_avant from pg_policies where schemaname = 'public';

  -- Copies (une seule fois : un second passage ne doit pas écraser l'état d'origine).
  create table if not exists public.backup_rls_2026_12_04 as
    select 'policy'::text as type, tablename::text as objet, policyname::text as nom, cmd::text as cmd,
           qual::text as using_expr, with_check::text as check_expr, null::text as definition, now() as copie_le
    from pg_policies where schemaname = 'public'
    union all
    select 'fonction', p.proname::text, p.proname::text, null, null, null, pg_get_functiondef(p.oid), now()
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('is_own_or_admin', 'is_admin_user', 'is_coach', 'owns_athlete', 'owns_athlete_coach');
  alter table public.backup_rls_2026_12_04 enable row level security;
  revoke all on public.backup_rls_2026_12_04 from anon, authenticated;

  create table if not exists public.backup_programmes_coach_2026_12_04 as
    select id, coach_id, athlete_id, now() as copie_le from public.programs
    where coach_id is null and athlete_id is not null;
  alter table public.backup_programmes_coach_2026_12_04 enable row level security;
  revoke all on public.backup_programmes_coach_2026_12_04 from anon, authenticated;

  -- 1. Plus de passe-droit admin sur les données d'un coach.
  create or replace function public.is_own_or_admin(target_coach_id uuid) returns boolean
    language sql stable
    as $f$ select target_coach_id = auth.uid() or (target_coach_id is null and public.is_admin_user()) $f$;
  comment on function public.is_own_or_admin(uuid) is
    'Mes lignes, ou les lignes communes (coach_id null) si je suis admin. Pas d''accès admin aux lignes des autres coachs (espace coach privé, 2026-12-04).';

  -- Programme géré par le coach du sportif, même sans programs.coach_id.
  create or replace function public.gere_programme(target_coach_id uuid, target_athlete_id uuid) returns boolean
    language sql stable
    as $f$ select public.is_own_or_admin(target_coach_id) or (target_athlete_id is not null and public.owns_athlete_coach(target_athlete_id)) $f$;

  -- 2. Bibliothèques : commun + les miens + (sportif) ceux de mon coach.
  drop policy "movements_select" on public.movements;
  create policy "movements_select" on public.movements for select using (
    coach_id is null or coach_id = auth.uid()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = movements.coach_id));
  drop policy "tips_select" on public.tips;
  create policy "tips_select" on public.tips for select using (
    coach_id is null or coach_id = auth.uid()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = tips.coach_id));
  drop policy "recettes_select" on public.recettes;
  create policy "recettes_select" on public.recettes for select using (
    coach_id is null or coach_id = auth.uid()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = recettes.coach_id));
  drop policy "aliments_select" on public.aliments;
  create policy "aliments_select" on public.aliments for select using (
    coach_id is null or coach_id = auth.uid()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = aliments.coach_id));
  drop policy "activation_presets_select" on public.activation_presets;
  create policy "activation_presets_select" on public.activation_presets for select using (
    coach_id is null or coach_id = auth.uid()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = activation_presets.coach_id));

  -- 3. Création de sportif.
  drop policy "athletes_insert" on public.athletes;
  create policy "athletes_insert" on public.athletes for insert with check (coach_id = auth.uid());

  -- 4. Programmes.
  drop policy "coach owns program" on public.programs;
  create policy "coach owns program" on public.programs
    using (public.gere_programme(coach_id, athlete_id)) with check (public.gere_programme(coach_id, athlete_id));
  drop policy "coach owns program_session" on public.program_sessions;
  create policy "coach owns program_session" on public.program_sessions
    using (exists (select 1 from public.programs p where p.id = program_sessions.program_id and public.gere_programme(p.coach_id, p.athlete_id)))
    with check (exists (select 1 from public.programs p where p.id = program_sessions.program_id and public.gere_programme(p.coach_id, p.athlete_id)));
  drop policy "coach owns program_exercise" on public.program_exercises;
  create policy "coach owns program_exercise" on public.program_exercises
    using (exists (select 1 from public.program_sessions ps join public.programs p on p.id = ps.program_id
                   where ps.id = program_exercises.program_session_id and public.gere_programme(p.coach_id, p.athlete_id)))
    with check (exists (select 1 from public.program_sessions ps join public.programs p on p.id = ps.program_id
                        where ps.id = program_exercises.program_session_id and public.gere_programme(p.coach_id, p.athlete_id)));

  update public.programs p set coach_id = a.coach_id
  from public.athletes a
  where p.athlete_id = a.id and p.coach_id is null and a.coach_id is not null;
  get diagnostics nb_rattrapes = row_count;

  -- 5. Offres : celles de l'admin.
  drop policy "offer_requests_select" on public.offer_requests;
  create policy "offer_requests_select" on public.offer_requests for select using (public.is_admin_user());
  drop policy "offer_requests_update" on public.offer_requests;
  create policy "offer_requests_update" on public.offer_requests for update using (public.is_admin_user()) with check (public.is_admin_user());
  drop policy "offer_requests_delete" on public.offer_requests;
  create policy "offer_requests_delete" on public.offer_requests for delete using (public.is_admin_user());
  drop policy "offer_purchases_select" on public.offer_purchases;
  create policy "offer_purchases_select" on public.offer_purchases for select using (public.is_admin_user());

  -- 6. Références partagées : ajout par tout coach, modification / suppression par l'admin.
  drop policy "tracked_movements_update" on public.tracked_movements;
  create policy "tracked_movements_update" on public.tracked_movements for update using (public.is_admin_user()) with check (public.is_admin_user());
  drop policy "tracked_movements_delete" on public.tracked_movements;
  create policy "tracked_movements_delete" on public.tracked_movements for delete using (public.is_admin_user());
  drop policy "activity_definitions_update" on public.activity_definitions;
  create policy "activity_definitions_update" on public.activity_definitions for update using (public.is_admin_user()) with check (public.is_admin_user());
  drop policy "activity_definitions_delete" on public.activity_definitions;
  create policy "activity_definitions_delete" on public.activity_definitions for delete using (public.is_admin_user());

  -- Contrôle.
  select count(*) into nb_policies_apres from pg_policies where schemaname = 'public';
  if nb_policies_apres <> nb_policies_avant then
    raise exception 'Nombre de policies : % avant, % après.', nb_policies_avant, nb_policies_apres;
  end if;
  select count(*) into nb from pg_policies where schemaname = 'public'
    and tablename in ('movements', 'tips', 'recettes', 'aliments', 'activation_presets', 'athletes')
    and coalesce(qual, '') || coalesce(with_check, '') like '%is_admin_user%';
  if nb <> 0 then raise exception 'Il reste % policy(s) de bibliothèque / sportifs avec un passe-droit admin.', nb; end if;
  select count(*) into nb from public.programs where coach_id is null and athlete_id is not null
    and exists (select 1 from public.athletes a where a.id = programs.athlete_id and a.coach_id is not null);
  if nb <> 0 then raise exception 'Encore % programme(s) de sportif sans coach_id.', nb; end if;

  -- Simulation : auth.uid() lit request.jwt.claims (réglage local à cette transaction).
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id)::text, true);
  if not public.is_own_or_admin(admin_id) then raise exception 'Simulation admin : ses propres lignes refusées.'; end if;
  if not public.is_own_or_admin(null) then raise exception 'Simulation admin : contenu commun refusé.'; end if;
  if public.is_own_or_admin(autre_id) then raise exception 'Simulation admin : il voit encore un autre coach.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', autre_id)::text, true);
  if not public.is_own_or_admin(autre_id) then raise exception 'Simulation coach invité : ses propres lignes refusées.'; end if;
  if public.is_own_or_admin(null) then raise exception 'Simulation coach invité : il peut modifier le contenu commun.'; end if;
  if public.is_own_or_admin(admin_id) then raise exception 'Simulation coach invité : il voit les lignes de l''admin.'; end if;
  perform set_config('request.jwt.claims', '', true);

  raise notice 'OK espace coach privé : 17 policies réécrites (% au total, inchangé), % programme(s) rattaché(s) à leur coach, simulations admin / coach invité conformes. Copies : backup_rls_2026_12_04, backup_programmes_coach_2026_12_04.',
    nb_policies_apres, nb_rattrapes;
end
$espace_coach$;
