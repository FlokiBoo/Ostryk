# HANDOFF

- Date : 2026-12-04 15:53 (CET)
- Branche : `master` — `git status -sb` → `## master...origin/master [ahead 3]` (commits de doc non poussés : b6fea54, 7b12f97, 8b5c824)
- Dernier commit avant ce handoff : `8b5c824` (le commit du handoff lui-même vient après)
- Working tree (`git status --short`, hors HANDOFF.md / CLAUDE.md) — fichiers antérieurs à la session, jamais touchés :
  ```
   M supabase/donnees/bibliotheque/feuille_verifiee_le.txt
  ?? supabase/donnees/bibliotheque/relier_echauffements_2026-11-10.sql
  ?? supabase/donnees/bibliotheque/synchronises.txt
  ?? supabase/donnees/controle_incident_2026-11-30.sql
  ?? supabase/donnees/controle_notes_2026-11-30.sql
  ```
- Dépôt déplacé par Maxime le 2026-12-04 vers 15:30 : `~/Documents/Second Cerveau/Projets/Ostryk` (avant : `~/Projets/Ostryk`).

## 1. Objectif

Espace coach privé (phase 1) : un coach invité a ses clients et son espace, invisibles pour l'admin (Maxime), qui ne voit que la liste des coachs et leur nombre de clients.

## 2. État actuel

- **Migration SQL exécutée en prod et vérifiée** — Maxime a lancé `supabase/donnees/verif_espace_coach_2026-12-04.sql` dans le SQL Editor ; sortie collée par lui :
  ```
  "policies_total": 95, "policies_copie": 95, "fonction_modifiee": true, "fonction_gere_programme": 1,
  "programmes_copies": 18, "programmes_rattaches": 18, "programmes_sans_coach": 0, "passe_droits_restants": 0
  ```
- **Migration testée sur copie locale** (PGlite, export du 01/12) — `node migre.mjs …espace_coach_prive.sql 2` :
  ```
  passage 1 OK
  passage 2 OK
  APRÈS admin                {"athletes":54,"programmes":166,"prog_sans_coach":0,...}
  APRÈS coach invité neuf    {"athletes":0,"programmes":0,...,"mouvements":462,"astuces":9,...}
  neuf : insert sportif pour admin                 REFUSÉ : new row violates row-level security policy for table "athletes"
  admin : voit le mvt privé du neuf ?              lignes touchées = 0
  ```
- **Retour arrière testé** (copie locale) — `node retour.mjs` :
  ```
  policies identiques au départ : true
  fonction identique : true | programmes sans coach : 18 → 18
  ```
- **Compte Google Play Reviewer inchangé** (copie locale) — `node reviewer.mjs` :
  ```
  coach Play {"athletes":1,"programs":1,"program_sessions":5,...} | différences : aucune
  ```
- **athletes_insert ne bloque aucun insert du code** (copie locale) — `node insert_athletes.mjs` :
  ```
  app/page.js:254 — admin crée un client               | avant : passe         | après : passe
  app/page.js:254 — coach invité neuf crée un client   | avant : passe         | après : passe
  api/signup:41 — service role (inscription libre)     | avant : passe         | après : passe
  ```
- **Ancien code (sans coach_id) compatible avec la base migrée** (copie locale) — `node prog_insert.mjs` :
  ```
  ancien MicrocyclesBlock : programme sans coach_id                passe (1 ligne relue)
  admin : mouvement commun (coach_id null)                         passe (1 ligne relue)
  ```
- **Lint** — `bash lint_diff.sh` (fichiers modifiés vs leur version HEAD, à fd8afaa) :
  ```
  avant: 14  après: 14
  == nouveaux
  ```
- **Build** — `npm run build` (à fd8afaa, avant les commits SQL/README suivants) :
  ```
  ƒ Proxy (Middleware)
  ○  (Static)   prerendered as static content
  ƒ  (Dynamic)  server-rendered on demand
  ```
- **Export post-migration** — `pg_restore --list ~/Ostryk-exports/ostryk_public_2026-12-04.dump` :
  ```
  ; Archive created at 2026-12-04 15:34:04 CET
  ;     TOC Entries: 524
  ;     Dumped from database version: 17.6
  ```
  et `pg_restore -f /dev/null …` → `relecture complète des données OK`.
- **Push des 22 commits** — FAIT par Maxime : `master 32a5623..8032371` (sortie rapportée par Maxime). Confirmé de mon côté à 15:46 : `git status -sb` → `## master...origin/master`. Depuis : commits de doc locaux (HANDOFF, commandes, CLAUDE.md, ce handoff), non poussés.
- **Colonnes utilisées par le code poussé** — FAIT par Maxime : `verif_colonnes_avant_push_2026-12-04.sql` → `4 / 4 / 1 / 8`, conforme (sortie rapportée par Maxime).
- **Interface en ligne (fiche sportif NaN, page Coachs)** — NON VÉRIFIÉ : vérification pas encore faite (confirmé par Maxime), prévue en début de prochaine session.
- **Scripts de test** : dans le scratchpad de la session (`/private/tmp/claude-501/s/541610235158/scratchpad/pgtest/`), non commités — peuvent avoir disparu (SUPPOSÉ).

## 3. Fichiers concernés

- `supabase/migrations/20261204090000_espace_coach_prive.sql` — migration (bloc DO unique) : RLS sans passe-droit admin.
- `supabase/migrations/20261204090000_espace_coach_prive_retour.sql` — retour arrière, testé, non exécuté.
- `supabase/donnees/verif_espace_coach_2026-12-04.sql` — vérification en lecture après migration.
- `supabase/donnees/verif_colonnes_avant_push_2026-12-04.sql` — vérification en lecture des colonnes utilisées par le code (résultat 4/4/1/8, conforme).
- `supabase/migrations/README.md` — tableau d'état des migrations.
- `lib/perimetreCoach.js` — coach de l'appelant (coach lui-même ou coach du sportif connecté).
- `lib/athleteAcces.js` — contrôle d'accès des routes `/api/athlete-view/[token]/*`.
- `app/api/admin/coachs/route.js` — GET liste + nb clients + statut ; PATCH désactiver / réactiver.
- `app/admin/coachs/page.js` — page admin des coachs.
- `app/components/AthletesSidebar.js` — menu : Business réservé à l'admin, lien Coachs.
- `app/page.js` — tableau de bord : blocs bibliothèque réservés à l'admin.
- `app/api/notify/*/route.js` (4) — envois bornés aux sportifs du coach de l'appelant.
- `app/api/athlete-view/[token]/route.js` — paywall exempté pour les clients d'un coach invité ; bibliothèque filtrée.
- `app/api/athlete-view/[token]/checkout/route.js` — checkout refusé aux clients d'un coach invité.
- `app/s/[token]/page.js`, `app/components/athlete/{WodTab,SettingsScreen,ProfilTab}.js` — UI abonnement masquée si `abonnement_hors_app`.
- `app/api/finances/route.js`, `app/api/finances/athletes/[athleteId]/route.js` — limités aux clients de l'admin.
- `app/api/mouvements-a-filmer/route.js` — admin seulement, bibliothèque commune + ses programmes.
- `app/components/MicrocyclesBlock.js` — écrit `coach_id` à la création d'un programme.
- `CLAUDE.md` — section Handoff : lire HANDOFF.md en début de session, format dans `.claude/commands/handoff.md`, « reprise » / « handoff » déclenchent les commandes.
- `.claude/commands/reprise.md` — commande de reprise de session (lecture seule, attend le go).
- `.claude/commands/handoff.md` — procédure de mise à jour de ce fichier.

## 4. Changements faits (pourquoi)

- **Migration RLS** : `is_own_or_admin()` donnait à l'admin l'accès à tous les coachs ; décision = espace privé, l'admin garde seulement le contenu commun (`coach_id` null).
- **`gere_programme()` + rattrapage de 18 programmes** : des programmes de sportifs avaient `coach_id` null ; seul le passe-droit admin les rendait visibles, un coach invité ne les aurait jamais vus.
- **Offres → admin** : `offer_requests`/`offer_purchases` étaient lisibles par « n'importe quel coach » (pas de colonne coach_id).
- **tracked_movements / activity_definitions : modif/suppression → admin** : un coach invité aurait pu effacer les records des clients de l'admin. L'ajout reste ouvert (le code insère sans coach_id).
- **Routes API** : 15 contrôles `coach.is_admin || athlete.coach_id === user.id` ; l'admin passait partout.
- **Notifications** : les 4 routes n'avaient aucun contrôle d'accès ; `program-available` écrivait à tous les sportifs de la base.
- **Finances** : listait tous les sportifs de la base.
- **Mouvements à filmer** : listait les programmes de tous les coachs (noms de clients).
- **Paywall** : les clients d'un coach invité ne paient pas sur le Stripe de l'admin (en attendant Stripe Connect). Aujourd'hui sans effet visible : `SUBSCRIPTIONS_ENABLED = false` (`lib/subscriptionTiers.js:19`).
- **Bibliothèque côté sportif** : la route renvoyait les mouvements privés de tous les coachs.
- **MicrocyclesBlock** : créait des programmes sans `coach_id` (source des 18).

- **Commandes reprise / handoff** : passer d'une session à l'autre sans perdre l'état ; le format vit dans la commande, CLAUDE.md y renvoie.

## 5. Pistes écartées

- **BEGIN/COMMIT pour la migration** — écarté au profit d'un bloc DO unique. Cause : l'éditeur SQL Supabase a validé une partie d'un script BEGIN/COMMIT le 2026-12-01 — source : mémoire de session précédente, SUPPOSÉ (non revu dans cette session).
- **Postgres local pour tester** — `which postgres pg_ctl initdb` → `postgres not found` ; libpq n'a pas de serveur. Remplacé par PGlite (npm, scratchpad). Cause VÉRIFIÉE.
- **Lint via `git stash` + variables zsh** — `No files matching the pattern "app/api/admin/coachs/route.js lib/perimetreCoach.js"` (zsh ne découpe pas les variables). Remplacé par un script bash comparant aux versions HEAD copiées. Cause VÉRIFIÉE.
- **Formatters ESLint `unix` / `compact`** — `The unix formatter is no longer part of core ESLint`. Remplacé par `-f json`. Cause VÉRIFIÉE.
- **Réserver l'ajout de tracked_movements / activity_definitions à l'admin** — non fait : le code (`ActivityTypeSelect.js:33`, `ActivityBlock.js:156`, `TrackedMovementsBlock.js:146`) insère sans coach_id, un coach invité serait bloqué. VÉRIFIÉ dans le code, pas testé.
- **Inviter le faux coach par email pour le test** — écarté dans le plan au profit de `createUser` sans email (pas d'envoi réel). Plan seulement, rien exécuté.

## 6. Décisions validées par Maxime

- Visibilité admin : liste des coachs + nombre de clients, rien d'autre.
- Contenu : bibliothèque de mouvements, astuces, recettes partagées en lecture ; ajouts du coach privés ; modèles de programmes de l'admin privés.
- Comptes coach : sur invitation par l'admin uniquement.
- Paiement : chaque coach branchera son propre Stripe (Stripe Connect) — en phase 2 ; phase 1 sans paywall pour les clients des coachs invités. (Maxime a répondu « oui » à « Je lance la phase 1 ? » après cette proposition.)
- Migration en bloc DO unique (pas de BEGIN/COMMIT) : Maxime a exécuté le bloc après l'explication — accord SUPPOSÉ, pas formulé explicitement.
- C'est Maxime qui pousse ; aucun test en prod sans son accord explicite.
- DA : aucune décision dans cette session.

## 7. Setup / lancement

- Projet : `cd ~/Documents/Second\ Cerveau/Projets/Ostryk`
- Dev : `npm run dev` — ne pas lancer `npm run build` pendant que dev tourne (sinon `rm -rf .next` et relancer — SUPPOSÉ, source mémoire).
- Build : `npm run build` ; lint : `npx eslint <fichiers>` (comparer à la version HEAD, il y a des erreurs préexistantes).
- Export avant toute écriture en prod :
  ```
  /opt/homebrew/opt/libpq/bin/pg_dump "URI_SESSION_POOLER_SANS_MOT_DE_PASSE" --schema=public -Fc -f ~/Ostryk-exports/ostryk_public_AAAA-MM-JJ.dump
  ```
  URI : Supabase → Connect → Session pooler. pg_dump 18.6, serveur 17.6.
- Capacitor : `npm run cap:sync`, `npm run cap:ios`, `npm run cap:android` ; AAB Android en CLI avec Java 21 (jbr-21), pas Java 25 — SUPPOSÉ, source mémoire.
- Variables d'env (`.env.local`, noms seulement) : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SPOONACULAR_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_PRICE_A`, `STRIPE_PRICE_B`, `STRIPE_WEBHOOK_SECRET`, `NOTION_API_KEY`, `NOTION_DATABASE_ID`, `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_WEBHOOK_VERIFY_TOKEN`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `FIREBASE_SERVICE_ACCOUNT_JSON`.
- Règles :
  - C'est Maxime qui pousse. Commit local seulement.
  - SQL à risque : un seul bloc `do $…$`, avec copie + contrôle + `raise exception`.
  - Export vérifié (< 1 h, après la dernière écriture) avant tout bloc d'écriture ; ne jamais dire « fait » sans le message du contrôle ou une requête de vérification.
  - Aucune écriture en prod (SQL ou faux comptes) sans accord explicite de Maxime.
  - Inspection de la base : MCP Supabase en lecture seule ou export local, jamais la clé service role.

## 8. Prochaine étape

1. **Début de prochaine session : vérif en ligne** (Maxime) — fiche sportif d'un client avec des séries en texte (« PDC », « 20-40s ») : plus de « NaN » ? ; page Coachs (`/admin/coachs`) : liste, nombre de clients, pas d'erreur.
2. ~~Requête `verif_colonnes_avant_push_2026-12-04.sql`~~ — FAIT (4/4/1/8). ~~Push des 22 commits~~ — FAIT (`32a5623..8032371`).
3. Test faux coach invité — **seulement sur son « go »** ; plan déjà présenté (création `createUser` sans email, `is_test`, suppression dans `finally`, contrôle à 0) ; partie session admin = accord séparé.
4. **2026-12-08** : `supabase/donnees/suppression_copies_2026-12-08.sql` (irréversible ; export vérifié avant ; ne touche que les 6 copies des 01–02/12).
5. **À partir du ~2026-12-11** : migration de suppression de `program_exercises.note` si aucune erreur depuis le push de `eef3f8d`.
6. À décider avec Maxime :
   - « Switch to athlete » pour les coachs invités (aucun code ne crée la ligne `is_coach` ; le bouton n'apparaît pas pour eux).
   - Rattachement de l'inscription libre (`app/api/signup/route.js` rattache au coach admin) quand il y aura plusieurs coachs.
7. Vérifier si `~/Documents` est synchronisé avec iCloud (risque pour `.git` / `node_modules`).
8. Pousser (Maxime) les commits de doc locaux quand il le souhaite — aucun effet sur le site.
9. Phase 2 : Stripe Connect.

## 9. Inconnues

- Interface espace coach (page Coachs, menu, tableau de bord d'un coach invité) jamais vue en vrai.
- Rendu en ligne de la fiche sportif (« NaN ») et de la page Coachs : pas encore regardé.
- Le bouton Désactiver (ban Supabase Auth) n'a pas été testé.
- Routes `/api/notify/*` bornées : non testées en conditions réelles (volontairement, risque d'email réel).
- Sync iCloud de `~/Documents` : NON VÉRIFIÉ (iCloud Drive existe sur le Mac ; statut de Documents inconnu).
- Commandes `/reprise` et `/handoff` : jamais lancées depuis une session ouverte dans le dossier du projet — présence dans le menu NON VÉRIFIÉE.
- Compatibilité de l'ancien code en ligne avec la base migrée : vérifiée sur copie locale et par lecture du code, pas observée sur le site entre migration et push.
