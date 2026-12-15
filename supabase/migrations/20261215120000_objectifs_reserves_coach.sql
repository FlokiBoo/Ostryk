-- Objectifs nutrition, poids cible et plan nutrition réservés au coach (décision de Maxime du
-- 15/12/2026 : tous les clients sont coachés). La policy athletes_update laisse le sportif écrire
-- toute sa ligne (auth_user_id = auth.uid()) et la RLS ne filtre pas par colonne : ce trigger
-- refuse le changement de ces colonnes à tout utilisateur connecté qui n'est pas le coach du
-- sportif (ou l'admin, même règle que is_own_or_admin). Le service role (routes API, auth.uid()
-- null) n'est pas concerné : les routes font leur propre contrôle.
-- Additive : aucune donnée modifiée. Retour arrière : drop trigger + drop function (en bas).

create or replace function public.athletes_champs_coach() returns trigger
  language plpgsql as $$
begin
  if auth.uid() is not null and not is_own_or_admin(old.coach_id) and (
    new.objectif_kcal is distinct from old.objectif_kcal
    or new.objectif_proteines is distinct from old.objectif_proteines
    or new.objectif_glucides is distinct from old.objectif_glucides
    or new.objectif_lipides is distinct from old.objectif_lipides
    or new.poids_cible is distinct from old.poids_cible
    or new.nutrition_plan_id is distinct from old.nutrition_plan_id
  ) then
    raise exception 'Objectifs et plan nutrition : réservés au coach.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists athletes_champs_coach on athletes;
create trigger athletes_champs_coach before update on athletes
  for each row execute function public.athletes_champs_coach();

-- Retour arrière :
-- drop trigger if exists athletes_champs_coach on athletes;
-- drop function if exists public.athletes_champs_coach();
