#!/bin/bash
# lancer-base.sh — commande du Planificateur de tâches de DSM (DATA-4a) :
#   bash /volume1/docker/fidwastafid-sauvegarde/lancer-base.sh
# Utilise le même fichier « config » (droits 600) que la sauvegarde GitHub, avec deux lignes de plus :
# FWS_SOURCE=http://<adresse Tailscale du serveur>:8445 et HC_NAS_URL=<adresse de ping>.
# Le conteneur utilise le réseau du NAS (--network host) : Tailscale doit permettre les connexions sortantes
# (tâche de démarrage « tailscale configure-host », voir le DEX).
set -uo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
ICI="$(cd "$(dirname "$0")" && pwd)"
CONFIG="$ICI/config"
NOM_IMAGE="fidwastafid-base"
[ -r "$CONFIG" ] || { echo "ÉCHEC : configuration absente ($CONFIG)" >&2; exit 1; }
[ "$(stat -c '%a' "$CONFIG")" = "600" ] || { echo "ÉCHEC : droits de la configuration (600 attendus)" >&2; exit 1; }
DOSSIER="$(sed -n 's/^DOSSIER_SAUVEGARDES=//p' "$CONFIG" | tail -n 1 | tr -d '\r"')"
[ -n "$DOSSIER" ] || { echo "ÉCHEC : DOSSIER_SAUVEGARDES absent" >&2; exit 1; }
mkdir -p "$DOSSIER" || exit 1

ETIQUETTE="$(cat "$ICI/Dockerfile.base" "$ICI/recuperer-base.sh" | sha256sum | cut -c1-12)"
IMAGE="$NOM_IMAGE:$ETIQUETTE"
if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker build -q -f "$ICI/Dockerfile.base" -t "$IMAGE" "$ICI" >/dev/null || { echo "ÉCHEC : construction de l'image" >&2; exit 1; }
  docker images "$NOM_IMAGE" --format '{{.Tag}}' | grep -vx "$ETIQUETTE" | while read -r t; do docker rmi "$NOM_IMAGE:$t" >/dev/null 2>&1; done
fi
exec docker run --rm --network host -v "$DOSSIER":/sauvegardes -v "$CONFIG":/config/config:ro "$IMAGE"
