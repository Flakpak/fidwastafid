#!/usr/bin/env bash
# derniere-version.sh — affiche la dernière version OFFICIELLE de la série de Caddy (x.y.z, sans « v »), jamais
# en dessous du plancher CADDY_VERSION_MINI de version.env. Lit les publications de caddyserver/caddy (hors préversions).
# SEC-AUTO-2 : une version de moins de FWS_AGE_MINI jours (3) est ignorée, sauf 0 = correctif de sécurité. Toutes trop récentes : échec.
# Essais : FWS_MAINTENANT (AAAA-MM-JJTHH:MM:SSZ) ; FWS_PUBLICATIONS_JSON = fichier JSON de la même forme que l'API, à la place du réseau.
set -euo pipefail
dossier="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
serie="$(sed -n 's/^CADDY_SERIE=//p' "$dossier/version.env")"
mini="$(sed -n 's/^CADDY_VERSION_MINI=//p' "$dossier/version.env")"
if [ -n "${FWS_PUBLICATIONS_JSON:-}" ]; then
  json="$(cat "$FWS_PUBLICATIONS_JSON")"
else
  json="$(gh api "repos/caddyserver/caddy/releases?per_page=100")"
fi
age="${FWS_AGE_MINI:-3}"
[[ "$age" =~ ^[0-9]+$ ]] || { echo "FWS_AGE_MINI invalide : $age" >&2; exit 1; }
maintenant="${FWS_MAINTENANT:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
meilleure="$(jq -r --arg m "$maintenant" --argjson j "$age" '.[] | select(.prerelease == false and .draft == false)
    | select($j == 0 or (($m | fromdate) - (.published_at | fromdate) >= $j * 86400)) | .tag_name' <<<"$json" \
  | grep -E "^v${serie//./\\.}\.[0-9]+$" | sed 's/^v//' | sort -V | tail -n1)"
[ -n "$meilleure" ] || { echo "aucune version ${serie}.x publiée depuis au moins $age jour(s) trouvée" >&2; exit 1; }
if [ "$(printf '%s\n%s\n' "$mini" "$meilleure" | sort -V | head -n1)" != "$mini" ]; then
  echo "la dernière version trouvée ($meilleure) est inférieure au plancher ($mini)" >&2
  exit 1
fi
printf '%s\n' "$meilleure"
