-- RETOUR ARRIÈRE de 20261204090000_espace_coach_prive.sql — à n'utiliser qu'en cas de problème.
-- Remet le passe-droit admin et les 17 policies telles qu'au 2026-12-01, et vide coach_id sur les
-- programmes rattachés par la migration (d'après backup_programmes_coach_2026_12_04).
-- Un seul bloc DO ; contrôle en fin de bloc. Relançable sans effet.
do $retour_espace_coach$
declare
  nb int;
begin
  if to_regclass('public.backup_programmes_coach_2026_12_04') is null then
    raise exception 'Copie backup_programmes_coach_2026_12_04 absente : la migration n''a pas tourné, rien à défaire.';
  end if;

  create or replace function public.is_own_or_admin(target_coach_id uuid) returns boolean
    language sql stable
    as $f$ select target_coach_id = auth.uid() or is_admin_user() $f$;
  comment on function public.is_own_or_admin(uuid) is null;

  drop policy "movements_select" on public.movements;
  create policy "movements_select" on public.movements for select using (
    coach_id is null or coach_id = auth.uid() or public.is_admin_user()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = movements.coach_id));
  drop policy "tips_select" on public.tips;
  create policy "tips_select" on public.tips for select using (
    coach_id is null or coach_id = auth.uid() or public.is_admin_user()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = tips.coach_id));
  drop policy "recettes_select" on public.recettes;
  create policy "recettes_select" on public.recettes for select using (
    coach_id is null or coach_id = auth.uid() or public.is_admin_user()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = recettes.coach_id));
  drop policy "aliments_select" on public.aliments;
  create policy "aliments_select" on public.aliments for select using (
    coach_id is null or coach_id = auth.uid() or public.is_admin_user()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = aliments.coach_id));
  drop policy "activation_presets_select" on public.activation_presets;
  create policy "activation_presets_select" on public.activation_presets for select using (
    coach_id is null or coach_id = auth.uid() or public.is_admin_user()
    or exists (select 1 from public.athletes a where a.auth_user_id = auth.uid() and a.coach_id = activation_presets.coach_id));

  drop policy "athletes_insert" on public.athletes;
  create policy "athletes_insert" on public.athletes for insert with check (coach_id = auth.uid() or public.is_admin_user());

  drop policy "coach owns program" on public.programs;
  create policy "coach owns program" on public.programs
    using (public.is_own_or_admin(coach_id)) with check (public.is_own_or_admin(coach_id));
  drop policy "coach owns program_session" on public.program_sessions;
  create policy "coach owns program_session" on public.program_sessions
    using (exists (select 1 from public.programs p where p.id = program_sessions.program_id and public.is_own_or_admin(p.coach_id)))
    with check (exists (select 1 from public.programs p where p.id = program_sessions.program_id and public.is_own_or_admin(p.coach_id)));
  drop policy "coach owns program_exercise" on public.program_exercises;
  create policy "coach owns program_exercise" on public.program_exercises
    using (exists (select 1 from public.program_sessions ps join public.programs p on p.id = ps.program_id
                   where ps.id = program_exercises.program_session_id and public.is_own_or_admin(p.coach_id)))
    with check (exists (select 1 from public.program_sessions ps join public.programs p on p.id = ps.program_id
                        where ps.id = program_exercises.program_session_id and public.is_own_or_admin(p.coach_id)));
  drop function if exists public.gere_programme(uuid, uuid);

  update public.programs p set coach_id = null
  from public.backup_programmes_coach_2026_12_04 b
  where p.id = b.id and b.coach_id is null and p.coach_id is not null;

  drop policy "offer_requests_select" on public.offer_requests;
  create policy "offer_requests_select" on public.offer_requests for select using (public.is_coach());
  drop policy "offer_requests_update" on public.offer_requests;
  create policy "offer_requests_update" on public.offer_requests for update using (public.is_coach()) with check (public.is_coach());
  drop policy "offer_requests_delete" on public.offer_requests;
  create policy "offer_requests_delete" on public.offer_requests for delete using (public.is_coach());
  drop policy "offer_purchases_select" on public.offer_purchases;
  create policy "offer_purchases_select" on public.offer_purchases for select using (public.is_coach());

  drop policy "tracked_movements_update" on public.tracked_movements;
  create policy "tracked_movements_update" on public.tracked_movements for update using (public.is_coach()) with check (public.is_coach());
  drop policy "tracked_movements_delete" on public.tracked_movements;
  create policy "tracked_movements_delete" on public.tracked_movements for delete using (public.is_coach());
  drop policy "activity_definitions_update" on public.activity_definitions;
  create policy "activity_definitions_update" on public.activity_definitions for update using (public.is_coach()) with check (public.is_coach());
  drop policy "activity_definitions_delete" on public.activity_definitions;
  create policy "activity_definitions_delete" on public.activity_definitions for delete using (public.is_coach());

  -- Contrôle : chaque policy remise doit avoir la même expression que dans la copie d'avant migration.
  select count(*) into nb
  from public.backup_rls_2026_12_04 b
  join pg_policies p on p.schemaname = 'public' and p.tablename = b.objet and p.policyname = b.nom
  where b.type = 'policy'
    and (coalesce(p.qual, '') <> coalesce(b.using_expr, '') or coalesce(p.with_check, '') <> coalesce(b.check_expr, ''));
  if nb <> 0 then raise exception '% policy(s) différente(s) de la copie d''avant migration.', nb; end if;
  select count(*) into nb from pg_policies where schemaname = 'public';
  if nb <> (select count(*) from public.backup_rls_2026_12_04 where type = 'policy') then
    raise exception 'Nombre de policies : % (attendu %).', nb, (select count(*) from public.backup_rls_2026_12_04 where type = 'policy');
  end if;

  raise notice 'OK retour arrière : policies identiques à la copie d''avant migration, passe-droit admin rétabli.';
end
$retour_espace_coach$;
