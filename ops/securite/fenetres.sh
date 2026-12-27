#!/usr/bin/env bash
# fenetres.sh — fenêtres où les reconstructions et les installations automatiques sont INTERDITES
# (SEC-AUTO-1, amendement 62 ; heures des sauvegardes corrigées par SEC-AUTO-2). Une seule définition, lue par les workflows
# (GitHub) et par les installations du serveur. Calcul à la seconde près, en temps absolu.
#
#   fenetres.sh interdit [epoch]   code 0 + raison si on est dans une fenêtre interdite, code 1 sinon
#   fenetres.sh attente  [epoch]   nombre de secondes à attendre pour sortir de toutes les fenêtres (0 si autorisé)
#   fenetres.sh paris    [epoch]   « AAAA-MM-JJ HH:MM jour » à l'heure de Paris (jour : 0 = dimanche)
#
# « epoch » vaut l'heure courante par défaut ; FWS_MAINTENANT (secondes depuis 1970) la remplace (essais).
#
# Fenêtres en UTC (déclenchées en UTC toute l'année) :
#   - pipeline            04:30 à 06:45 inclus, tous les jours (le run réel démarre à 05:07) ;
#   - vagues              à moins de 25 minutes de 08:00, 12:00, 17:00 et 21:00 (avant comme après).
# Fenêtres à l'heure de PARIS (minuteries du serveur sans fuseau, serveur réglé sur Europe/Paris), donc décalées d'une heure
# l'hiver et de deux l'été par rapport à UTC :
#   - sauvegardes         à moins de 25 minutes des dumps 00:35, 06:35, 12:35, 18:35, de la sauvegarde des images 02:40 et, le
#                         dimanche (de Paris), de la sauvegarde de base 04:15 (les sauvegardes WAL, toutes les 15 minutes, sont
#                         continues et ne comptent pas).
# Changement d'heure : une heure qui existe deux fois (octobre) est interdite les deux fois ; une heure qui n'existe pas (mars) est
# interdite de sa lecture d'hiver à sa lecture d'été, car systemd la rattrape dans cet intervalle.
# Règle européenne calculée ici, sans la base des fuseaux : sur une machine sans tzdata, « TZ=Europe/Paris » rend l'heure UTC
# sans aucune erreur. L'essai compare ce calcul à tzdata.
set -euo pipefail

MARGE=1500 # 25 minutes
JOUR=86400

# jours depuis 1970 d'une date civile (algorithme de Hinnant)
jours_civils() { # année mois jour
  local a=$1 m=$2 j=$3 ere an_ere jour_an
  [ "$m" -gt 2 ] || a=$((a - 1))
  ere=$((a / 400)); an_ere=$((a - ere * 400))
  jour_an=$(((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + j - 1))
  echo $((ere * 146097 + an_ere * 365 + an_ere / 4 - an_ere / 100 + jour_an - 719468))
}
# dernier dimanche d'un mois de 31 jours, 01:00 UTC : l'instant du changement d'heure européen
bascule_heure() { # année mois
  local d; d="$(jours_civils "$1" "$2" 31)"
  echo $(((d - (d + 4) % 7) * JOUR + 3600))
}
ANNEE_BASCULES=""
decalage_paris() { # epoch → DECALAGE (secondes à ajouter à UTC)
  local a=$((1970 + $1 / 31556952))
  if [ "$a" != "$ANNEE_BASCULES" ]; then ANNEE_BASCULES=$a; ETE_DEBUT="$(bascule_heure "$a" 3)"; ETE_FIN="$(bascule_heure "$a" 10)"; fi
  if [ "$1" -ge "$ETE_DEBUT" ] && [ "$1" -lt "$ETE_FIN" ]; then DECALAGE=7200; else DECALAGE=3600; fi
}

FENETRES=()
ajouter() { FENETRES+=("$1 $2 $3"); } # début, premier instant autorisé, raison (sans espace)
ajouter_paris() { # heure de Paris comptée comme si elle était en UTC, raison
  local d u trouve=non
  for d in 7200 3600; do
    u=$(($1 - d)); decalage_paris "$u"
    if [ "$DECALAGE" -eq "$d" ]; then ajouter $((u - MARGE + 1)) $((u + MARGE)) "$2"; trouve=oui; fi
  done
  [ "$trouve" = oui ] || ajouter $(($1 - 7200 - MARGE + 1)) $(($1 - 3600 + MARGE)) "$2"
}
# fenêtres de la veille, du jour et du lendemain : une sauvegarde de 00:35 à Paris tombe la veille en UTC
calculer() { # epoch
  local j h m base
  FENETRES=()
  for j in $(($1 / JOUR - 1)) $(($1 / JOUR)) $(($1 / JOUR + 1)); do
    base=$((j * JOUR))
    ajouter $((base + 4 * 3600 + 30 * 60)) $((base + 6 * 3600 + 45 * 60 + 1)) "pipeline(04:30-06:45)"
    for h in 8 12 17 21; do m=$((base + h * 3600)); ajouter $((m - MARGE + 1)) $((m + MARGE)) "vague(${h}h)"; done
    for h in 0 6 12 18; do ajouter_paris $((base + h * 3600 + 35 * 60)) "sauvegarde-dump(${h}:35-Paris)"; done
    ajouter_paris $((base + 2 * 3600 + 40 * 60)) "sauvegarde-images(02:40-Paris)"
    if [ $(((j + 4) % 7)) -eq 0 ]; then ajouter_paris $((base + 4 * 3600 + 15 * 60)) "sauvegarde-base(dim-04:15-Paris)"; fi
  done
}
# FIN et RAISON de la fenêtre qui contient l'instant ; code 1 s'il est libre
contenant() {
  local f d
  for f in "${FENETRES[@]}"; do
    read -r d FIN RAISON <<<"$f"
    if [ "$1" -ge "$d" ] && [ "$1" -lt "$FIN" ]; then return 0; fi
  done
  return 1
}

commande="${1:-}"
epoch="${2:-${FWS_MAINTENANT:-$(date -u +%s)}}"
[[ "$epoch" =~ ^[0-9]+$ ]] || { echo "epoch invalide : $epoch" >&2; exit 2; }

case "$commande" in
  interdit)
    calculer "$epoch"
    contenant "$epoch" || exit 1
    echo "fenêtre interdite : $RAISON"
    ;;
  attente)
    calculer "$epoch"
    cur=$epoch
    while contenant "$cur"; do
      cur=$FIN
      [ $((cur - epoch)) -lt "$JOUR" ] || { echo "fenêtres sans fin : calcul refusé" >&2; exit 2; }
    done
    echo $((cur - epoch))
    ;;
  paris)
    decalage_paris "$epoch"
    date -u -d "@$((epoch + DECALAGE))" '+%Y-%m-%d %H:%M %w'
    ;;
  *)
    echo "usage : fenetres.sh interdit|attente|paris [epoch]" >&2
    exit 2
    ;;
esac
