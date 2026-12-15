# Migrations

## Comment ça marche ici

Ces fichiers sont la **référence versionnée du schéma**, pas un pipeline automatique. Il n'y a
qu'une base — la prod — et pas de staging (voir `CLAUDE.md`). Aucune commande ne les applique :
tu les exécutes à la main dans le SQL Editor de Supabase, dans l'ordre des noms de fichiers, et tu
coches la ligne correspondante ci-dessous.

Ce choix est délibéré. `supabase db push` supposerait une table d'historique
(`supabase_migrations.schema_migrations`) que la base n'a pas, et la créer écrirait en prod. Tant
que le projet tient sur un seul développeur, l'exécution manuelle coûte moins cher que
l'automatisation.

**Toute évolution du schéma passe désormais par un fichier ici.** Plus de SQL tapé directement
dans l'éditeur sans trace : c'est exactement ce qui a produit l'écart décrit dans
`docs/audit-schema-2026-09.md`.

## Nommage

`AAAAMMJJhhmmss_lot_sujet.sql`, l'horodatage de création. Format compatible avec la CLI Supabase
si on décide un jour de passer au `db push`.

## Il manque la base de référence

Le schéma actuel complet (47 tables, leurs policies, les fonctions helper) n'est pas encore dans ce
dossier : ça demande un `pg_dump --schema-only` du serveur distant, donc le mot de passe de la
base. Voir le lot A0 de `docs/audit-schema-2026-09.md`. Tant que ce dump n'est pas là, ces fichiers
décrivent les **changements** sans décrire l'état de départ.

## État

| Fichier | Lot | Exécuté en prod |
|---|---|---|
| `20260924090000_a1_rythme_programme.sql` | A1 | ☐ |
| `20260924090100_a3_programme_listed_at.sql` | A3 | ☐ |
| `20260924090200_a4_seance_coachee.sql` | A4 | ☐ |
| `20260924090300_a7_seance_personnalisee.sql` | A7 | ☐ |
| `20260924090400_a8_tracabilite_series.sql` | A8 | ☑ 2026-09-24 |
| `20260924090500_a9_note_privee_coach.sql` | A9 | ☑ 2026-09-26 |
| `20260924100000_materiel_mouvement.sql` | Bibliothèque | ☑ 2026-09-24 |
| `20260925090000_sections_texte.sql` | Échauffement / retour au calme | ☑ 2026-09-25 |
| `20261007090000_secondes_serie.sql` | Secondes | ☑ 2026-10-07 |
| `20261007150000_strava_activite_libre.sql` | Strava | ☑ 2026-10-07 |
| `20261022090000_cycle_groupe_termine.sql` | — | ☐ |
| `20261028090000_suivi_nutrition.sql` | Nutrition | ☑ 2026-10-30 |
| `20261030090000_suivi_corporel.sql` | Suivi corporel | ☑ 2026-10-31 |
| `20261101090000_clients_suivis.sql` | Clients suivis | ☑ 2026-11-01 |
| `20261101150000_suivis_vers_1to1.sql` | Suivi = 1:1 | ☐ |
| `20261116090000_code_seance.sql` | Codes de séance SA1… | ☑ 2026-11-16 |
| `20261124090000_phase_seance.sql` | Phase de séance P1… | ☑ 2026-11-24 |
| `20261130080000_consigne_tempo_exercice.sql` | Consigne et tempo d'exercice | ☑ 2026-11-30 |
| `20261130085000_tempo_source_unique.sql` | Tempo : source unique (APRÈS déploiement) | ☑ 2026-11-30 |
| `20261130087000_notes_vers_consigne.sql` | Notes d'exercice → consigne (5241) | ☑ 2026-11-30 |
| `20261130090000_mesures_exercice.sql` | Mesures configurables : partie A ☑ 2026-11-30, partie B (APRÈS déploiement) ☐ | ◐ |
| `20261204090000_espace_coach_prive.sql` | Espace coach privé — **resserre des droits** (retour : `…_retour.sql`) | ☑ 2026-12-04 (sans export préalable ; vérifié par verif_espace_coach_2026-12-04.sql) |
| `20261215090000_plans_repas_au_choix.sql` | Nutrition : repas au choix, poids cible | ☐ |
| `20261215120000_objectifs_reserves_coach.sql` | Objectifs, poids cible, plan : coach seul (trigger) | ☑ 2026-12-15 (vérifié : sportif refusé, coach OK, autres champs OK) |

Tous ces fichiers sont **additifs** : ils ajoutent des colonnes nullables, des contraintes qui ne
mordent que sur des valeurs hors bornes, et une policy qui élargit l'accès. Aucun ne supprime, ne
renomme, ni ne resserre un droit existant — ils peuvent donc passer pendant la phase de test
Android sans risquer d'interrompre une séance en cours.

**Les lots A5 (triggers vente ↔ séance coachée) et A6 (RLS sur les séries) ne sont volontairement
pas écrits ici.** Ce sont les deux seuls qui peuvent refuser une écriture et casser une saisie en
salle. À traiter après la phase de test, et A6 demande d'abord de relire les policies existantes.
