# Sauvegarde nocturne de la base Ostryk

Offre Supabase Free : aucune sauvegarde n'est gardée côté Supabase. Ce dossier en fait une chaque nuit
sur le Mac, chiffrée, copiée sur Google Drive.

- `sauvegarde-ostryk.sh` : export (`pg_dump`, schémas `public` et `auth`), contrôle, chiffrement `age`,
  copie Drive, rotation (14 jours + premier export de chaque mois), notification macOS en cas d'échec.
- `fr.ostryk.sauvegarde.plist` : tâche launchd, chaque nuit à 3h15.

Rien de secret dans ce dossier : le mot de passe est dans le trousseau macOS, la clé privée de
chiffrement est hors du Mac et hors du Drive.

## Installation (une fois)

### 1. Outils

```zsh
brew install age
/opt/homebrew/opt/libpq/bin/pg_dump --version
```

`pg_dump` doit être au moins de la version majeure du serveur Supabase (17.6 au 2026-12-02) : la
commande affiche par exemple `pg_dump (PostgreSQL) 18.6`, ce qui convient (18 ≥ 17). Sinon :
`brew upgrade libpq`. Le script refait ce contrôle à chaque exécution et s'arrête, avec une
notification, si pg_dump est plus ancien que le serveur.

### 2. Vérifier que le schéma auth est lisible

Lancer `supabase/donnees/verif_lecture_auth_2026-12-02.sql` dans l'éditeur SQL Supabase (lecture seule).
Attendu : `acces_schema_auth` = true et les trois listes `…_non_lisibles` vides. Noter
`version_majeure_serveur` (sert au test de restauration).

### 3. Clé de chiffrement

```zsh
age-keygen -o ~/Desktop/cle-ostryk-sauvegarde.txt
```

La commande affiche la **clé publique** (`age1…`) : elle va dans la configuration (étape 5).
Le fichier contient la **clé privée** : la ranger HORS du Mac et HORS de Google Drive (gestionnaire de
mots de passe et/ou clé USB), puis supprimer le fichier du bureau. Sans elle, aucune sauvegarde ne
peut être relue ; avec elle seule, quelqu'un qui accède au Drive ne lit rien.

### 4. Mot de passe de la base dans le trousseau

```zsh
security add-generic-password -a ostryk -s ostryk-supabase-db -T /usr/bin/security -U -w
```

La commande demande le mot de passe (rien ne s'affiche, rien n'est écrit dans un fichier ni dans
l'historique du terminal).

### 5. Configuration

```zsh
mkdir -p ~/.config/ostryk-sauvegarde
cat > ~/.config/ostryk-sauvegarde/config <<'CONF'
# URI « Session pooler » du bouton Connect de Supabase, SANS la partie :[YOUR-PASSWORD]
DB_URI="postgresql://postgres.XXXX@aws-0-XXXX.pooler.supabase.com:5432/postgres"
AGE_DESTINATAIRE="age1..."
DOSSIER_LOCAL="$HOME/Ostryk-exports/auto"
# Dossier synchronisé par Google Drive pour ordinateur ; laisser vide pour ne pas copier
DOSSIER_DRIVE=""
CONF
chmod 600 ~/.config/ostryk-sauvegarde/config
```

Google Drive pour ordinateur doit être installé pour la copie automatique : son dossier est du type
`~/Library/CloudStorage/GoogleDrive-<compte>/Mon Drive/Ostryk-sauvegardes`.

### 6. Premier lancement à la main

```zsh
bash scripts/sauvegarde/sauvegarde-ostryk.sh && tail -1 ~/Ostryk-exports/auto/sauvegarde.log
```

Attendu : une ligne `OK : ostryk_AAAA-MM-JJ_HHMM.dump.age (… tables, serveur N, pg_dump N)`.
macOS peut demander une autorisation (trousseau, dossier Google Drive) : accepter.

### 7. Activer la tâche de nuit

```zsh
sed "s#CHEMIN_DU_DEPOT#$PWD#" scripts/sauvegarde/fr.ostryk.sauvegarde.plist > ~/Library/LaunchAgents/fr.ostryk.sauvegarde.plist
launchctl load ~/Library/LaunchAgents/fr.ostryk.sauvegarde.plist
launchctl start fr.ostryk.sauvegarde      # lance tout de suite, pour vérifier
tail -2 ~/Ostryk-exports/auto/sauvegarde.log
```

(À lancer depuis la racine du dépôt.) Désactiver : `launchctl unload ~/Library/LaunchAgents/fr.ostryk.sauvegarde.plist`.

Limites : le Mac doit être allumé (s'il dort à 3h15, la tâche part au réveil ; s'il est éteint, la nuit
est sautée). Le journal `sauvegarde.log` garde toutes les exécutions.

## Test de restauration (une fois, puis de temps en temps)

Sur une base locale jetable, jamais sur Supabase.

```zsh
# 1. Serveur Postgres local de la même version majeure que Supabase (version_majeure_serveur, étape 2)
brew install postgresql@17            # adapter le numéro
PGB=/opt/homebrew/opt/postgresql@17/bin
$PGB/initdb -D /tmp/ostryk-restau -U postgres
$PGB/pg_ctl -D /tmp/ostryk-restau -o "-p 54400" -l /tmp/ostryk-restau.log start
$PGB/createdb -p 54400 -U postgres ostryk_test
$PGB/psql -p 54400 -U postgres ostryk_test -c "create role anon; create role authenticated; create role service_role;"

# 2. Déchiffrer avec la clé privée (depuis la clé USB / le gestionnaire de mots de passe)
age -d -i /chemin/vers/cle-ostryk-sauvegarde.txt -o /tmp/ostryk-test.dump ~/Ostryk-exports/auto/ostryk_AAAA-MM-JJ_HHMM.dump.age

# 3. Restaurer
/opt/homebrew/opt/libpq/bin/pg_restore -p 54400 -U postgres -d ostryk_test --no-owner --no-privileges /tmp/ostryk-test.dump 2> /tmp/ostryk-restau-erreurs.txt
```

Des erreurs sont attendues dans `/tmp/ostryk-restau-erreurs.txt` : extensions et fonctions propres à
Supabase (schéma `extensions`, `auth.uid()` dans les policies RLS, rôles `supabase_*`). Les tables et
leurs données doivent malgré tout être là. Comparer quelques comptes avec la prod :

```zsh
$PGB/psql -p 54400 -U postgres ostryk_test -c "select (select count(*) from athletes) athletes, (select count(*) from program_exercises) exercices, (select count(*) from program_exercise_sets) series, (select count(*) from auth.users) comptes;"
```

et la même requête dans l'éditeur SQL Supabase : les nombres doivent être égaux (à l'activité du jour près).

```zsh
# 4. Nettoyer
$PGB/pg_ctl -D /tmp/ostryk-restau stop
rm -rf /tmp/ostryk-restau /tmp/ostryk-restau.log /tmp/ostryk-test.dump /tmp/ostryk-restau-erreurs.txt
```
