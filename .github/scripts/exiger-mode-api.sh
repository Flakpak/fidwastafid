#!/usr/bin/env bash
# exiger-mode-api.sh — première étape du pipeline quotidien (APRES-BASCULE-1) : arrêt immédiat, message clair et alerte Discord si
# la variable de dépôt INGESTION_MODE n'est pas EXACTEMENT « api » (absente, « base », « API », autre). Aucune requête vers une enseigne.
# Env : INGESTION_MODE, WEBHOOK (Discord, jamais affiché), GITHUB_OUTPUT, GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID.
set -uo pipefail
if [ "${INGESTION_MODE:-}" = "api" ]; then echo "mode « api » : la collecte passe par l'API d'ingestion"; exit 0; fi

# écrit AVANT l'alerte : même si Discord ne répond pas, les jobs suivants ne démarrent pas
echo "executer=non" >> "${GITHUB_OUTPUT:-/dev/null}"
case "${INGESTION_MODE:-}" in
  '') constat="absente" ;;
  'base') constat="« base »" ;;
  *) constat="inconnue" ;; # la valeur n'est pas recopiée
esac
echo "::error::INGESTION_MODE est $constat : « api » exigé. Aucune collecte aujourd'hui. Depuis la bascule du 22/12/2026, l'ancien mode écrirait dans Supabase, que le site ne lit plus. Remettre la variable de dépôt INGESTION_MODE à « api », puis relancer."
if [ -z "${WEBHOOK:-}" ]; then echo "::error::webhook Discord absent : alerte non envoyée"; exit 1; fi
lien="${GITHUB_SERVER_URL:-}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}"
code="$(printf 'url = "%s"\n' "$WEBHOOK" | curl -sS -o /dev/null -m 20 --retry 2 -w '%{http_code}' -K - -H 'Content-Type: application/json' \
  --data "{\"content\":\"🚨 Pipeline quotidien ARRÊTÉ avant la collecte : INGESTION_MODE est $constat, « api » exigé (voir $lien).\",\"allowed_mentions\":{\"parse\":[]}}" 2>/dev/null)" || true
case "$code" in 2??) ;; *) echo "::error::alerte Discord non envoyée (HTTP ${code:-aucune réponse})" ;; esac
exit 1
