#!/usr/bin/env bash
# attendre-fenetre.sh — bloque jusqu'à ce qu'une reconstruction soit autorisée (SEC-AUTO-1, amendement 62) :
#   - jamais dans une fenêtre interdite (pipeline 04:30-06:45 UTC, vagues, sauvegardes : fenetres.sh) ;
#   - jamais pendant un run du pipeline quotidien (pipeline-quotidien.yml en cours) ;
#   - si GitHub démarre en retard et que l'heure tombe dans une fenêtre, on attend la FIN de la fenêtre.
# Affiche l'attente totale. Sort en erreur si l'attente dépasse FWS_ATTENTE_MAX secondes (4 h par défaut).
# Essais : FWS_MAINTENANT (heure simulée), FWS_SIMULER=1 (aucune vraie attente, l'horloge simulée avance),
#          FWS_SIM_PIPELINE_JUSQUA (secondes écoulées avant la fin d'un run du pipeline simulé).
set -euo pipefail
dossier="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MAX="${FWS_ATTENTE_MAX:-14400}"
ecoule=0

maintenant() {
  if [ -n "${FWS_MAINTENANT:-}" ]; then echo $((FWS_MAINTENANT + ecoule)); else date -u +%s; fi
}
dormir() {
  ecoule=$((ecoule + $1))
  if [ -z "${FWS_SIMULER:-}" ]; then sleep "$1"; fi
}
pipeline_en_cours() {
  if [ -n "${FWS_SIM_PIPELINE_JUSQUA:-}" ]; then [ "$ecoule" -lt "$FWS_SIM_PIPELINE_JUSQUA" ]; return; fi
  # une erreur de gh n'est jamais lue comme « aucun run en cours » : le script s'arrête
  local en_cours en_file
  en_cours="$(gh run list --workflow pipeline-quotidien.yml --status in_progress --json databaseId --jq length)" || exit 1
  en_file="$(gh run list --workflow pipeline-quotidien.yml --status queued --json databaseId --jq length)" || exit 1
  [ $((en_cours + en_file)) -gt 0 ]
}

while :; do
  if [ "$ecoule" -gt "$MAX" ]; then echo "attente de plus de $MAX s : reconstruction abandonnée aujourd'hui" >&2; exit 1; fi
  attente="$(bash "$dossier/fenetres.sh" attente "$(maintenant)")"
  if [ "$attente" -gt 0 ]; then
    raison="$(bash "$dossier/fenetres.sh" interdit "$(maintenant)" || true)"
    echo "$raison : attente de $attente s (jusqu'à la fin de la fenêtre)"
    dormir "$attente"
    continue
  fi
  if pipeline_en_cours; then
    echo "run du pipeline en cours : nouvelle vérification dans 120 s"
    dormir 120
    continue
  fi
  break
done
echo "départ autorisé après ${ecoule} s d'attente"
