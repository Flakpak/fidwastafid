#!/usr/bin/env bash
# maj-auto-test.sh — essais de MAJ-AUTO avec des dates simulées, sans réseau ni apt réel :
#   dernier passage réussi à 47 h (rien), 49 h (alerte), reprise (fin), fichier-témoin absent (alerte, jamais un silence) ;
#   mise à jour de sécurité en attente 47 h (rien), 49 h (alerte), appliquée (fin).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }
nb_alertes() { if [ -f "$T/alertes" ]; then wc -l < "$T/alertes"; else echo 0; fi; }
cat > "$T/alerte" <<SH
#!/bin/sh
printf '%s\n' "\$(printf '%s' "\$*" | tr '\n' '|')" >> "$T/alertes"
SH
chmod +x "$T/alerte"
sed -e "s#^MEMOIRE_DIR=.*#MEMOIRE_DIR=$T/etat#" -e "s#^ALERTE_CMD=.*#ALERTE_CMD=$T/alerte#" bin/fws-sante-memoire > "$T/memoire.sh"
sed -e "s#^APT_STAMP=.*#APT_STAMP=$T/stamp#" -e "s#^APT_DEPUIS=.*#APT_DEPUIS=$T/etat/maj-securite.depuis#" bin/fws-sante-apt > "$T/apt.sh"
# shellcheck source=/dev/null
. "$T/memoire.sh"
# shellcheck source=/dev/null
. "$T/apt.sh"
EN_ATTENTE=0
apt_simulation() { if [ "$EN_ATTENTE" -eq 1 ]; then echo "Inst libssl3 [1] (2 Debian-Security:13/stable-security [amd64])"; fi; echo "Conf foo"; }
H0=1800000000
# shellcheck disable=SC2034  # ANOM est lue par memoire_anomalies
passage() { # passage <heure> : une exécution de fws-sante pour la partie mises à jour
  ANOM=(); apt_anomalies "$1"; memoire_anomalies "$1"
}
depuis_h() { echo $((H0 - $1 * 3600)); }
touch_stamp() { touch -d "@$1" "$T/stamp"; }

# 1. dernier passage réussi
touch_stamp "$(depuis_h 47)"
passage "$H0"; [ "$(nb_alertes)" -eq 0 ] && ok "47 h sans passage réussi : rien" || ko "alerte à 47 h"
touch_stamp "$(depuis_h 49)"
passage "$H0"; [ "$(nb_alertes)" -eq 1 ] && grep -q 'sans succès depuis plus de 48 h' "$T/alertes" && ok "49 h : alerte « mises à jour automatiques sans succès depuis plus de 48 h »" || ko "pas d'alerte à 49 h"
passage $((H0 + 900)); [ "$(nb_alertes)" -eq 1 ] && ok "quinze minutes plus tard : pas de répétition" || ko "répétition"
touch_stamp "$((H0 + 1000))"
passage $((H0 + 1800)); [ "$(nb_alertes)" -eq 2 ] && tail -n1 "$T/alertes" | grep -q 'Fin' && ok "reprise : la fin de l'anomalie est annoncée" || ko "pas de message de fin ($(tail -n1 "$T/alertes"))"
rm -f "$T/stamp"
passage $((H0 + 3600)); [ "$(nb_alertes)" -eq 3 ] && tail -n1 "$T/alertes" | grep -q 'introuvable' && ok "fichier-témoin absent : alerte, jamais un silence" || ko "silence sans fichier-témoin"
touch_stamp "$((H0 + 3700))"
passage $((H0 + 4000)); [ "$(nb_alertes)" -eq 4 ] && ok "fichier-témoin revenu : fin annoncée" || ko "fin non annoncée"

# 2. mise à jour de sécurité en attente
H1=$((H0 + 10000000)); touch_stamp "$H1"
EN_ATTENTE=1
passage "$H1"; [ "$(nb_alertes)" -eq 4 ] && ok "apparition d'une mise à jour de sécurité : rien avant 48 h" || ko "alerte immédiate"
touch_stamp "$((H1 + 47 * 3600))"; passage $((H1 + 47 * 3600)); [ "$(nb_alertes)" -eq 4 ] && ok "47 h en attente : rien" || ko "alerte à 47 h (sécurité)"
touch_stamp "$((H1 + 49 * 3600))"; passage $((H1 + 49 * 3600)); [ "$(nb_alertes)" -eq 5 ] && tail -n1 "$T/alertes" | grep -q 'sécurité en attente depuis plus de 48 h' && ok "49 h en attente : alerte" || ko "pas d'alerte sécurité à 49 h"
EN_ATTENTE=0
touch_stamp "$((H1 + 50 * 3600))"; passage $((H1 + 50 * 3600)); [ "$(nb_alertes)" -eq 6 ] && tail -n1 "$T/alertes" | grep -q 'Fin' && [ ! -e "$T/etat/maj-securite.depuis" ] && ok "mise à jour appliquée : fin annoncée, état effacé" || ko "fin sécurité"
echo "maj-auto : tout est passé"
