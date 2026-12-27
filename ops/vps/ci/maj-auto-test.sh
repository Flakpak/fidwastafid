#!/usr/bin/env bash
# maj-auto-test.sh — essais de MAJ-AUTO avec des dates simulées, sans réseau ni apt réel :
#   dernier passage réussi à 47 h (rien), 49 h (alerte), reprise (fin), fichier-témoin absent (alerte, jamais un silence) ;
#   mise à jour de sécurité en attente 47 h (rien), 49 h (alerte), appliquée (fin) ;
#   MAJ-AUTO-2 : tâche en attente 1 h (rien), plus de 2 h (alerte), rappel à 24 h, fin ; date témoin inchangée après la simulation.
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
sed -e "s#^APT_STAMP=.*#APT_STAMP=$T/stamp#" -e "s#^APT_DEPUIS=.*#APT_DEPUIS=$T/etat/maj-securite.depuis#" \
  -e "s#^APT_DEPUIS_OUTILS=.*#APT_DEPUIS_OUTILS=$T/etat/maj-outils.depuis#" \
  -e "s#^TACHES_DEPUIS=.*#TACHES_DEPUIS=$T/etat/taches-attente.depuis#" -e "s#^BOOT_ID=.*#BOOT_ID=$T/boot#" bin/fws-sante-apt > "$T/apt.sh"
# shellcheck source=/dev/null
. "$T/memoire.sh"
# shellcheck source=/dev/null
. "$T/apt.sh"
EN_ATTENTE=0
apt_simulation() { if [ "$EN_ATTENTE" -eq 1 ]; then echo "Inst libssl3 [1] (2 Debian-Security:13/stable-security [amd64])"; fi; echo "Conf foo"; }
FILE=""; echo demarrage-1 > "$T/boot"
taches_file() { printf '%s\n' "$FILE"; }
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

# 3. tâches bloquées (MAJ-AUTO-2) : la file du serveur le 24/12/2026, plus une tâche étrangère
H2=$((H1 + 10000000)); FILE="8765 apt-daily.service start waiting
117921 apt-daily-upgrade.service start waiting
166 cloud-final.service start waiting
151 cloud-config.service start running
42 autre.service start waiting"
t() { touch_stamp "$((H2 + $1))"; passage $((H2 + $1)); }
t 0; t 3600; t 7200; [ "$(nb_alertes)" -eq 6 ] && ok "tâches en attente jusqu'à 2 h : rien" || ko "alerte avant 2 h"
[[ "$(taches_attente $((H2 + 7200)) | head -n1)" == "$H2|apt-daily.service|8765|demarrage-1" ]] && ok "première apparition gardée" || ko "première apparition perdue"
t 8100; [ "$(nb_alertes)" -eq 7 ] && tail -n1 "$T/alertes" | grep -q 'plus de 2 h : apt-daily-upgrade.service apt-daily.service cloud-config.service cloud-final.service' && ok "plus de 2 h : alerte avec les unités" || ko "pas d'alerte ($(tail -n1 "$T/alertes"))"
grep -q 'autre.service' "$T/alertes" && ko "tâche étrangère signalée" || ok "tâche étrangère ignorée"
t 9000; [ "$(nb_alertes)" -eq 7 ] && ok "pas de répétition" || ko "répétition"
t $((8100 + 86400)); [ "$(nb_alertes)" -eq 8 ] && tail -n1 "$T/alertes" | grep -q 'Rappel' && ok "rappel à 24 h" || ko "pas de rappel"
echo demarrage-2 > "$T/boot"; t 95400; [ "$(nb_alertes)" -eq 9 ] && tail -n1 "$T/alertes" | grep -q 'Fin' && ok "nouveau démarrage : compte remis à zéro, fin annoncée" || ko "compte gardé après un redémarrage"
FILE=""; t 96300; [ "$(nb_alertes)" -eq 9 ] && [ ! -e "$T/etat/taches-attente.depuis" ] && ok "file vide : état effacé" || ko "état gardé"
taches_file() { return 1; }; t 97200; tail -n1 "$T/alertes" | grep -q 'illisible' && ok "systemd muet : alerte, jamais un silence" || ko "silence"

# 4. la simulation de fws-verifier ne change pas la date témoin (fausse commande qui l'écrit, comme la vraie)
sed -n '/^simuler_maj_auto() {/,/^}/p' verifier.sh | sed "s#t=/var/lib/apt/periodic#t=$T#" > "$T/simuler.sh"
# shellcheck source=/dev/null
. "$T/simuler.sh"
CODE=0
# shellcheck disable=SC2329  # appelée par simuler_maj_auto
unattended-upgrade() { echo passage >> "$T/simulations"; : > "$T/unattended-upgrades-stamp"; return "$CODE"; }
touch -d @1800000000 "$T/unattended-upgrades-stamp"
simuler_maj_auto && [ "$(stat -c %Y "$T/unattended-upgrades-stamp")" = 1800000000 ] && [ -s "$T/simulations" ] && ok "simulation réussie : date témoin inchangée" || ko "date témoin changée"
CODE=1; ! simuler_maj_auto && [ "$(stat -c %Y "$T/unattended-upgrades-stamp")" = 1800000000 ] && ok "simulation en échec : signalée, date inchangée" || ko "échec de simulation"
rm -f "$T/unattended-upgrades-stamp"; CODE=0; simuler_maj_auto && [ ! -e "$T/unattended-upgrades-stamp" ] && ok "témoin absent : reste absent" || ko "témoin créé par la simulation"
grep -q '^APT_STAMP=/var/lib/apt/periodic/upgrade-stamp$' bin/fws-sante-apt && ok "date surveillée : celle qu'apt-daily-upgrade.service écrit seul" || ko "mauvais témoin"

# 5. Docker et Tailscale en attente (SEC-AUTO-2) : même règle, une anomalie à part
taches_file() { :; }; rm -f "$T/alertes" "$T/etat"/*; H3=$((H2 + 10000000)); OUTIL=""
apt_simulation() { [ -z "$OUTIL" ] || echo "$OUTIL"; }
o() { touch_stamp "$((H3 + $1 * 3600))"; passage $((H3 + $1 * 3600)); }
for OUTIL in 'Inst docker-ce [5:29.10.2] (5:29.11.0 Docker CE:trixie [amd64])' 'Inst tailscale [1.106.6] (1.108.0 Tailscale:trixie [amd64])'; do
  avant="$(nb_alertes)"; o 0; o 47; [ "$(nb_alertes)" -eq "$avant" ] || ko "alerte avant 48 h (outils)"
  o 49; [ "$(nb_alertes)" -eq $((avant + 1)) ] && tail -n1 "$T/alertes" | grep -q 'Docker ou de Tailscale en attente' && ok "49 h : alerte pour « ${OUTIL:5:9} »" || ko "pas d'alerte (outils)"
  garde="$OUTIL"; OUTIL=""; o 50; tail -n1 "$T/alertes" | grep -q 'Fin' && ok "installée : fin annoncée" || ko "fin (outils)"; OUTIL="$garde"; H3=$((H3 + 1000000))
done
echo "maj-auto : tout est passé"
