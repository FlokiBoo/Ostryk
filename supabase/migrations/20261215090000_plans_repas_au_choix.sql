-- Plans nutrition « repas au choix » (demande de Maxime, 15/12/2026).
--
-- Un plan n'est pas un calendrier jour par jour comme sur Azeoo : c'est, pour chaque créneau
-- (petit-déjeuner, déjeuner, collation, dîner), deux ou trois repas au choix construits pour avoir
-- les mêmes kcal et protéines à ± 10 %. Le sportif choisit combien de jours par semaine il mange
-- chaque repas (7 jours au plus par créneau) ; sa liste de courses en découle (calculée, pas stockée).
--
-- Le plan est assigné via athletes.nutrition_plan_id (un plan actif par sportif). La colonne
-- historique nutrition_plans.athlete_id reste en place mais n'est plus utilisée par l'app.
--
-- À exécuter AVANT de mettre en ligne le code : l'onglet Nutrition et Nutrition › Plans lisent ces
-- tables. Rien n'est supprimé ni réécrit : la table nutrition_plans est vide en prod (15/12/2026).

-- 1. Plans : description et traçabilité.
alter table nutrition_plans
  add column if not exists description text,
  add column if not exists source text not null default 'ostryk',
  add column if not exists updated_at timestamptz not null default now();

-- Un plan appartient toujours à un coach : is_own_or_admin(null) est vrai pour l'admin, un plan
-- sans coach lui serait ouvert en écriture (audit sécurité du 15/12/2026). Table vide en prod.
alter table nutrition_plans alter column coach_id set not null;

-- La seule policy existante passe par athlete_id : un plan sans sportif (le cas normal désormais)
-- serait invisible pour son propre coach. Les policies permissives s'additionnent.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'nutrition_plans' and policyname = 'nutrition_plans_coach') then
    create policy nutrition_plans_coach on nutrition_plans
      for all using (is_own_or_admin(coach_id)) with check (is_own_or_admin(coach_id));
  end if;
end $$;

-- 2. Fiche sportif : plan assigné et poids cible (protéines et lipides calculés sur ce poids
--    pour un client en surpoids, règle de Maxime du 15/12/2026).
alter table athletes
  add column if not exists nutrition_plan_id uuid references nutrition_plans(id) on delete set null,
  add column if not exists poids_cible numeric(5,1);

-- 3. Repas au choix d'un plan.
create table if not exists nutrition_plan_repas (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references nutrition_plans(id) on delete cascade,
  creneau text not null check (creneau in ('petit_dejeuner', 'dejeuner', 'collation', 'diner')),
  nom text not null,
  consigne text,
  ordre integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists nutrition_plan_repas_plan_idx on nutrition_plan_repas (plan_id, creneau, ordre);

-- 4. Aliments d'un repas. Valeurs figées pour la quantité, comme dans nutrition_journal.
create table if not exists nutrition_plan_items (
  id uuid primary key default gen_random_uuid(),
  repas_id uuid not null references nutrition_plan_repas(id) on delete cascade,
  ordre integer not null default 0,
  aliment_id uuid references aliments(id) on delete set null,
  ciqual_id text,
  nom text not null,
  quantite_g numeric(6,1) not null check (quantite_g > 0),
  mesure text,
  kcal numeric(7,1),
  proteines numeric(6,1),
  glucides numeric(6,1),
  lipides numeric(6,1),
  created_at timestamptz not null default now()
);
create index if not exists nutrition_plan_items_repas_idx on nutrition_plan_items (repas_id, ordre);

-- 5. Choix de la semaine du sportif : combien de jours il mange chaque repas.
create table if not exists nutrition_choix_semaine (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references athletes(id) on delete cascade,
  semaine date not null, -- lundi de la semaine
  repas_id uuid not null references nutrition_plan_repas(id) on delete cascade,
  nb_jours integer not null check (nb_jours between 0 and 7),
  updated_at timestamptz not null default now(),
  unique (athlete_id, semaine, repas_id)
);

-- RLS. Repas et aliments : le coach du plan. Le sportif lit et écrit via les routes
-- /api/athlete-view/[token]/nutrition/* (service role, contrôle d'accès dans la route).
alter table nutrition_plan_repas enable row level security;
alter table nutrition_plan_items enable row level security;
alter table nutrition_choix_semaine enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'nutrition_plan_repas' and policyname = 'nutrition_plan_repas_coach') then
    create policy nutrition_plan_repas_coach on nutrition_plan_repas for all
      using (exists (select 1 from nutrition_plans p where p.id = plan_id and is_own_or_admin(p.coach_id)))
      with check (exists (select 1 from nutrition_plans p where p.id = plan_id and is_own_or_admin(p.coach_id)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'nutrition_plan_items' and policyname = 'nutrition_plan_items_coach') then
    create policy nutrition_plan_items_coach on nutrition_plan_items for all
      using (exists (select 1 from nutrition_plan_repas r join nutrition_plans p on p.id = r.plan_id where r.id = repas_id and is_own_or_admin(p.coach_id)))
      with check (exists (select 1 from nutrition_plan_repas r join nutrition_plans p on p.id = r.plan_id where r.id = repas_id and is_own_or_admin(p.coach_id)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'nutrition_choix_semaine' and policyname = 'nutrition_choix_semaine_select_coach') then
    create policy nutrition_choix_semaine_select_coach on nutrition_choix_semaine
      for select using (owns_athlete(athlete_id));
  end if;
end $$;
