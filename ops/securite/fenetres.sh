#!/usr/bin/env bash
# fenetres.sh — fenêtres où les reconstructions et les installations automatiques sont INTERDITES
# (SEC-AUTO-1, amendement 62). Une seule définition, lue par le workflow quotidien (GitHub) et par le
# déploiement de Caddy sur le serveur. Heures UTC, à la seconde près.
#
#   fenetres.sh interdit [epoch]   code 0 + raison si on est dans une fenêtre interdite, code 1 sinon
#   fenetres.sh attente  [epoch]   nombre de secondes à attendre pour sortir de toutes les fenêtres (0 si autorisé)
#
# « epoch » vaut l'heure courante par défaut ; FWS_MAINTENANT (secondes depuis 1970) la remplace (essais).
#
# Fenêtres :
#   - pipeline            04:30 à 06:45 inclus, tous les jours (le run réel démarre à 05:07) ;
#   - vagues              à moins de 25 minutes de 08:00, 12:00, 17:00 et 21:00 (avant comme après) ;
#   - sauvegardes         à moins de 25 minutes des dumps 00:35, 06:35, 12:35, 18:35, de la sauvegarde des images
#                         02:40 et, le dimanche, de la sauvegarde de base 04:15 (les sauvegardes WAL, toutes les
#                         15 minutes, sont continues et ne comptent pas).
set -euo pipefail

MARGE=1500 # 25 minutes

# fenêtres du jour : « début fin raison » en secondes depuis minuit UTC ; la fin est le premier instant autorisé
fenetres_du_jour() { # jour_semaine (0 = dimanche)
  echo "$((4 * 3600 + 30 * 60)) $((6 * 3600 + 45 * 60 + 1)) pipeline(04:30-06:45)"
  local h
  for h in 8 12 17 21; do
    echo "$((h * 3600 - MARGE + 1)) $((h * 3600 + MARGE)) vague(${h}h)"
  done
  for h in 0 6 12 18; do
    echo "$((h * 3600 + 35 * 60 - MARGE + 1)) $((h * 3600 + 35 * 60 + MARGE)) sauvegarde-dump(${h}:35)"
  done
  echo "$((2 * 3600 + 40 * 60 - MARGE + 1)) $((2 * 3600 + 40 * 60 + MARGE)) sauvegarde-images(02:40)"
  if [ "$1" -eq 0 ]; then
    echo "$((4 * 3600 + 15 * 60 - MARGE + 1)) $((4 * 3600 + 15 * 60 + MARGE)) sauvegarde-base(dim 04:15)"
  fi
}

# affiche « fin raison » (fin en secondes du jour) de la fenêtre qui contient s, sinon rien
fenetre_contenant() { # s jour_semaine
  local s="$1" d f r
  while read -r d f r; do
    if [ "$s" -ge "$d" ] && [ "$s" -lt "$f" ]; then echo "$f $r"; return 0; fi
  done < <(fenetres_du_jour "$2")
  return 0
}

maintenant() { echo "${FWS_MAINTENANT:-$(date -u +%s)}"; }

commande="${1:-}"
epoch="${2:-$(maintenant)}"
[[ "$epoch" =~ ^[0-9]+$ ]] || { echo "epoch invalide : $epoch" >&2; exit 2; }
jour=$(((epoch / 86400 + 4) % 7)) # 1970-01-01 était un jeudi (4)
s=$((epoch % 86400))

case "$commande" in
  interdit)
    lu="$(fenetre_contenant "$s" "$jour")"
    [ -n "$lu" ] || exit 1
    echo "fenêtre interdite : ${lu#* }"
    exit 0
    ;;
  attente)
    total=0
    cur=$s
    for _ in $(seq 1 20); do
      lu="$(fenetre_contenant "$((cur % 86400))" "$jour")"
      [ -n "$lu" ] || break
      fin="${lu%% *}"
      total=$((total + fin - cur % 86400))
      cur=$fin
      # la fin du jour : les fenêtres de minuit du lendemain n'ont pas d'effet ici (aucune ne touche 24:00)
    done
    echo "$total"
    ;;
  *)
    echo "usage : fenetres.sh interdit|attente [epoch]" >&2
    exit 2
    ;;
esac
