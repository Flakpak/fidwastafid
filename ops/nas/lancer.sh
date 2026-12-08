#!/bin/bash
# lancer.sh — commande du Planificateur de tâches de DSM (lot BACKUP-1).
#   bash /volume1/<dossier>/fidwastafid-sauvegarde/lancer.sh
# Construit l'image locale si elle manque ou si le script a changé (étiquette = empreinte
# du Dockerfile et du script), puis lance la récupération dans un conteneur jetable :
# dossier des sauvegardes monté en écriture, configuration en lecture seule.
# Un échec de construction part sur Discord ; les autres échecs sont signalés par le
# conteneur lui-même.

set -uo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

ICI="$(cd "$(dirname "$0")" && pwd)"
CONFIG="$ICI/config"
NOM_IMAGE="fidwastafid-sauvegarde"

lire() { # $1 clé : valeur lue dans la configuration, sans l'exécuter
  sed -n "s/^$1=//p" "$CONFIG" | tail -n 1 | tr -d '\r"'
}

alerte() {
  local webhook
  webhook="$(lire DISCORD_WEBHOOK_URL)"
  [ -n "$webhook" ] && curl -sS -m 20 -o /dev/null -H 'Content-Type: application/json' \
    -d "{\"content\":\"Sauvegarde NAS en échec : $1\"}" "$webhook" 2>/dev/null
  echo "ÉCHEC : $1" >&2
  exit 1
}

[ -r "$CONFIG" ] || { echo "ÉCHEC : configuration absente ($CONFIG)" >&2; exit 1; }
DOSSIER="$(lire DOSSIER_SAUVEGARDES)"
[ -n "$DOSSIER" ] || alerte "dossier des sauvegardes absent de la configuration"
mkdir -p "$DOSSIER" || alerte "création du dossier des sauvegardes"
command -v docker >/dev/null || alerte "docker introuvable (Container Manager)"

ETIQUETTE="$(cat "$ICI/Dockerfile" "$ICI/recuperer-sauvegarde.sh" | sha256sum | cut -c1-12)"
IMAGE="$NOM_IMAGE:$ETIQUETTE"
if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker build -q -t "$IMAGE" "$ICI" >/dev/null || alerte "construction de l'image"
  # Anciennes versions de l'image : retirées une fois la nouvelle construite.
  docker images "$NOM_IMAGE" --format '{{.Tag}}' | grep -vx "$ETIQUETTE" \
    | while read -r t; do docker rmi "$NOM_IMAGE:$t" >/dev/null 2>&1; done
fi

exec docker run --rm \
  -v "$DOSSIER":/sauvegardes \
  -v "$CONFIG":/config/config:ro \
  "$IMAGE"
