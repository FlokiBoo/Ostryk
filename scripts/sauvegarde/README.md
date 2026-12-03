# Sauvegarde nocturne de la base Ostryk

L'offre Supabase Free ne garde aucune sauvegarde. Ce dossier en fait une chaque nuit sur le Mac,
chiffrée, et peut la copier sur Google Drive.

- `sauvegarde-ostryk.sh` : export (`pg_dump`, schémas `public` et `auth`), contrôle de l'export,
  chiffrement `age`, copie Drive, rotation (14 jours + premier export de chaque mois), notification
  macOS en cas d'échec, journal `sauvegarde.log`.
- `fr.ostryk.sauvegarde.plist` : la tâche launchd qui lance le script chaque nuit à 3h15.

Rien de secret dans ce dossier : le mot de passe est dans le trousseau macOS, la clé privée de
chiffrement est hors du Mac et hors du Drive.

## Installation pas à pas (une seule fois, environ 15 minutes)

Toutes les commandes se tapent dans l'app **Terminal**. Copier-coller une commande à la fois, puis
Entrée. Une ligne qui commence par `#` est une explication : ne pas la coller.

### Étape 0 — Se placer dans le projet

```zsh
cd ~/Projets/Ostryk
```

### Étape 1 — Installer l'outil de chiffrement et vérifier pg_dump

```zsh
brew install age
age --version
/opt/homebrew/opt/libpq/bin/pg_dump --version
```

`pg_dump` doit afficher une version au moins égale à celle du serveur Supabase (17.6 au 2026-12-02) :
`pg_dump (PostgreSQL) 18.6` convient (18 ≥ 17). Sinon : `brew upgrade libpq`. Le script refait ce
contrôle à chaque nuit et s'arrête, avec une notification, si pg_dump est trop ancien.

### Étape 2 — Créer la clé de chiffrement

```zsh
age-keygen -o ~/Desktop/cle-ostryk-sauvegarde.txt
```

Le Terminal affiche une ligne `Public key: age1…` : c'est la **clé publique**. La copier
(sélectionner `age1…` jusqu'à la fin de la ligne, ⌘C) et la garder sous la main pour l'étape 4.
Elle ne permet que de chiffrer : elle peut rester sur le Mac.

Le fichier `cle-ostryk-sauvegarde.txt` créé sur le Bureau contient la **clé privée**
(`AGE-SECRET-KEY-1…`). Sans elle, aucune sauvegarde ne peut être relue ; avec elle, n'importe qui
peut les lire. La ranger à DEUX endroits, ni sur le Mac ni sur Google Drive :

1. **Gestionnaire de mots de passe** (app Mots de passe d'Apple, 1Password…) : créer une entrée
   « Clé sauvegarde Ostryk » et coller le contenu du fichier dans ses notes. Pour l'afficher :
   ```zsh
   cat ~/Desktop/cle-ostryk-sauvegarde.txt
   ```
2. **Clé USB** rangée à part : brancher la clé, puis (remplacer `NOM_DE_LA_CLE` par son nom, visible
   dans le Finder) :
   ```zsh
   cp ~/Desktop/cle-ostryk-sauvegarde.txt "/Volumes/NOM_DE_LA_CLE/"
   ```

Garder le fichier sur le Bureau jusqu'à l'étape 6 (test de relecture), puis le supprimer.

### Étape 3 — Mettre le mot de passe de la base dans le trousseau

Le mot de passe se trouve dans Supabase : *Project Settings → Database → Database password* (s'il est
perdu : « Reset database password » ; l'app n'en dépend pas).

```zsh
security add-generic-password -a ostryk -s ostryk-supabase-db -T /usr/bin/security -U -w
```

Le Terminal demande le mot de passe deux fois (`password data for new item`) : le coller, Entrée,
le recoller, Entrée. Rien ne s'affiche quand on tape, c'est normal. Vérifier (sans l'afficher) :

```zsh
security find-generic-password -a ostryk -s ostryk-supabase-db >/dev/null && echo "mot de passe enregistré"
```

### Étape 4 — Écrire la configuration

```zsh
mkdir -p ~/.config/ostryk-sauvegarde
cat > ~/.config/ostryk-sauvegarde/config <<'CONF'
DB_URI="COLLER_ICI_L_URI"
AGE_DESTINATAIRE="COLLER_ICI_LA_CLE_PUBLIQUE"
DOSSIER_LOCAL="$HOME/Ostryk-exports/auto"
DOSSIER_DRIVE=""
CONF
chmod 600 ~/.config/ostryk-sauvegarde/config
nano ~/.config/ostryk-sauvegarde/config
```

L'éditeur `nano` s'ouvre dans le Terminal (se déplacer avec les flèches) :

- remplacer `COLLER_ICI_L_URI` par l'URI de Supabase : bouton **Connect** en haut du tableau de bord,
  onglet **Session pooler**, copier l'URI et **retirer la partie `:[YOUR-PASSWORD]`**. Résultat du
  type `postgresql://postgres.xxxx@aws-0-xxxx.pooler.supabase.com:5432/postgres` ;
- remplacer `COLLER_ICI_LA_CLE_PUBLIQUE` par la clé `age1…` de l'étape 2 ;
- laisser `DOSSIER_DRIVE=""` tant que Google Drive pour ordinateur n'est pas installé (voir plus bas).

Enregistrer : **Ctrl+O**, puis Entrée ; quitter : **Ctrl+X**.

### Étape 5 — Premier lancement à la main

```zsh
bash scripts/sauvegarde/sauvegarde-ostryk.sh && tail -1 ~/Ostryk-exports/auto/sauvegarde.log
```

Attendu : `OK : ostryk_AAAA-MM-JJ_HHMM.dump.age (… tables, serveur 17, pg_dump 18)`.
Si macOS demande l'accès au trousseau pour `security` : cliquer **Toujours autoriser**.
En cas d'échec, une notification s'affiche et la cause est dans :

```zsh
tail -5 ~/Ostryk-exports/auto/sauvegarde.log
```

### Étape 6 — Vérifier que la sauvegarde se relit avec la clé privée

Avec la clé USB branchée (même `NOM_DE_LA_CLE` qu'à l'étape 2) :

```zsh
F=$(ls -t ~/Ostryk-exports/auto/ostryk_*.dump.age | head -1)
age -d -i "/Volumes/NOM_DE_LA_CLE/cle-ostryk-sauvegarde.txt" "$F" | /opt/homebrew/opt/libpq/bin/pg_restore --list | grep -c "TABLE DATA"
```

Un nombre de tables (plusieurs dizaines) doit s'afficher. Si c'est le cas, la clé de la USB et celle
du gestionnaire de mots de passe sont bonnes : supprimer le fichier du Bureau et vider la corbeille.

```zsh
rm ~/Desktop/cle-ostryk-sauvegarde.txt
```

### Étape 7 — Activer la sauvegarde de chaque nuit

```zsh
sed "s#CHEMIN_DU_DEPOT#$PWD#" scripts/sauvegarde/fr.ostryk.sauvegarde.plist > ~/Library/LaunchAgents/fr.ostryk.sauvegarde.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/fr.ostryk.sauvegarde.plist
launchctl kickstart -k gui/$(id -u)/fr.ostryk.sauvegarde
sleep 60; tail -2 ~/Ostryk-exports/auto/sauvegarde.log
```

La dernière commande attend une minute puis montre le journal : une nouvelle ligne `OK : …` prouve
que la tâche launchd fonctionne. Le lendemain matin, vérifier qu'une ligne de 3h15 est apparue.

Désactiver la tâche : `launchctl bootout gui/$(id -u)/fr.ostryk.sauvegarde`.

Limites : le Mac doit être allumé. S'il dort à 3h15, la sauvegarde part au réveil ; s'il est éteint,
la nuit est sautée.

### Plus tard — Copie sur Google Drive

Installer **Google Drive pour ordinateur**, créer un dossier `Ostryk-sauvegardes` dans « Mon Drive »,
puis renseigner son chemin dans la configuration (`nano ~/.config/ostryk-sauvegarde/config`) :

```
DOSSIER_DRIVE="$HOME/Library/CloudStorage/GoogleDrive-VOTRE_COMPTE/Mon Drive/Ostryk-sauvegardes"
```

(le chemin exact apparaît avec `ls ~/Library/CloudStorage/`). Seuls les fichiers chiffrés `.age`
y sont copiés.

## Test de restauration (une fois, puis de temps en temps)

Sur une base locale jetable, jamais sur Supabase.

```zsh
# 1. Serveur Postgres local de la même version majeure que Supabase (17)
brew install postgresql@17
PGB=/opt/homebrew/opt/postgresql@17/bin
$PGB/initdb -D /tmp/ostryk-restau -U postgres
$PGB/pg_ctl -D /tmp/ostryk-restau -o "-p 54400" -l /tmp/ostryk-restau.log start
$PGB/createdb -p 54400 -U postgres ostryk_test
$PGB/psql -p 54400 -U postgres ostryk_test -c "create role anon; create role authenticated; create role service_role;"

# 2. Déchiffrer avec la clé privée (clé USB)
age -d -i "/Volumes/NOM_DE_LA_CLE/cle-ostryk-sauvegarde.txt" -o /tmp/ostryk-test.dump "$(ls -t ~/Ostryk-exports/auto/ostryk_*.dump.age | head -1)"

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
