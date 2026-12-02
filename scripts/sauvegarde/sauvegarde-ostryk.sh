#!/bin/bash
# Sauvegarde nocturne de la base Supabase d'Ostryk (offre Free : aucune sauvegarde côté Supabase).
# Lancé par launchd (fr.ostryk.sauvegarde.plist). Installation et test de restauration : README.md.
#
# 1. mot de passe lu dans le trousseau macOS (jamais dans un fichier) ;
# 2. refus si pg_dump est plus ancien que le serveur ;
# 3. pg_dump des schémas public et auth ;
# 4. contrôle : fichier non vide et pg_restore --list lisible, avec assez de tables ;
# 5. chiffrement age (clé publique seule sur ce Mac ; la clé privée est ailleurs), puis suppression
#    de l'export en clair : seul le fichier chiffré est gardé et copié sur Google Drive ;
# 6. rotation : 14 jours, plus le premier export de chaque mois ;
# 7. notification macOS au moindre échec.
set -euo pipefail
umask 077

CONFIG="$HOME/.config/ostryk-sauvegarde/config"
PG_BIN=/opt/homebrew/opt/libpq/bin
AGE=/opt/homebrew/bin/age
TABLES_MIN=10
GARDER_JOURS=14
TMP_DUMP=""

notifier() {
  /usr/bin/osascript -e "display notification \"$1\" with title \"Sauvegarde Ostryk échouée\" sound name \"Basso\"" || true
}
echec() {
  local msg="$1"
  echo "$(date '+%F %T') ÉCHEC : $msg" >> "${LOG:-$HOME/Ostryk-exports/sauvegarde.log}"
  notifier "$msg"
  if [ -n "$TMP_DUMP" ]; then rm -f "$TMP_DUMP"; fi
  unset PGPASSWORD
  exit 1
}
trap 'echec "erreur inattendue (ligne $LINENO)"' ERR

[ -f "$CONFIG" ] || echec "configuration absente : $CONFIG"
# shellcheck source=/dev/null
source "$CONFIG"   # DB_URI (sans mot de passe), AGE_DESTINATAIRE (clé publique age1…), DOSSIER_LOCAL, DOSSIER_DRIVE
: "${DB_URI:?}" "${AGE_DESTINATAIRE:?}" "${DOSSIER_LOCAL:?}"
mkdir -p "$DOSSIER_LOCAL"
LOG="$DOSSIER_LOCAL/sauvegarde.log"
[ -x "$AGE" ] || echec "age introuvable ($AGE) : brew install age"

PGPASSWORD=$(/usr/bin/security find-generic-password -a ostryk -s ostryk-supabase-db -w 2>/dev/null) \
  || echec "mot de passe introuvable dans le trousseau (service ostryk-supabase-db)"
export PGPASSWORD

# pg_dump doit être au moins de la version majeure du serveur, sinon il refuse ou produit un export partiel.
SERVEUR=$("$PG_BIN/psql" "$DB_URI" -Atc "show server_version_num") || echec "connexion à la base impossible"
SERVEUR_MAJ=$((SERVEUR / 10000))
CLIENT_MAJ=$("$PG_BIN/pg_dump" --version | sed -E 's/^[^0-9]*([0-9]+).*/\1/')
[ "$CLIENT_MAJ" -ge "$SERVEUR_MAJ" ] || echec "pg_dump $CLIENT_MAJ plus ancien que le serveur $SERVEUR_MAJ : brew upgrade libpq"

STAMP=$(date +%Y-%m-%d_%H%M)
TMP_DUMP="$DOSSIER_LOCAL/.ostryk_$STAMP.dump"
FINAL="$DOSSIER_LOCAL/ostryk_$STAMP.dump.age"

"$PG_BIN/pg_dump" "$DB_URI" --schema=public --schema=auth --no-owner --no-privileges \
  --format=custom --file "$TMP_DUMP" || echec "pg_dump a échoué"
unset PGPASSWORD

[ -s "$TMP_DUMP" ] || echec "export vide"
TABLES=$("$PG_BIN/pg_restore" --list "$TMP_DUMP" | grep -c "TABLE DATA" || true)
[ "$TABLES" -ge "$TABLES_MIN" ] || echec "export incomplet : $TABLES tables"

"$AGE" -r "$AGE_DESTINATAIRE" -o "$FINAL" "$TMP_DUMP" || echec "chiffrement age a échoué"
[ -s "$FINAL" ] || echec "fichier chiffré vide"
rm -f "$TMP_DUMP"
TMP_DUMP=""

if [ -n "${DOSSIER_DRIVE:-}" ]; then
  [ -d "$DOSSIER_DRIVE" ] || echec "dossier Google Drive introuvable : $DOSSIER_DRIVE"
  cp "$FINAL" "$DOSSIER_DRIVE/" || echec "copie sur Google Drive impossible"
fi

# Rotation : garde les exports de moins de GARDER_JOURS jours et le premier export de chaque mois.
rotation() {
  local dossier="$1" limite mois_vus="" f nom jour mois
  limite=$(date -v-"$GARDER_JOURS"d +%Y-%m-%d)
  for f in $(ls "$dossier"/ostryk_*.dump.age 2>/dev/null | sort); do
    nom=$(basename "$f")
    jour=${nom:7:10}
    mois=${nom:7:7}
    case " $mois_vus " in
      *" $mois "*) if [[ "$jour" < "$limite" ]]; then rm -f "$f"; fi ;;
      *) mois_vus="$mois_vus $mois" ;;   # premier export du mois : toujours gardé
    esac
  done
  return 0
}
rotation "$DOSSIER_LOCAL"
if [ -n "${DOSSIER_DRIVE:-}" ]; then rotation "$DOSSIER_DRIVE"; fi

TAILLE=$(du -h "$FINAL" | cut -f1)
echo "$(date '+%F %T') OK : $(basename "$FINAL") ($TAILLE, $TABLES tables, serveur $SERVEUR_MAJ, pg_dump $CLIENT_MAJ)" >> "$LOG"
