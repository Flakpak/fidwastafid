#!/usr/bin/env bash
# verrou-paquets-test.sh — provision.sh attend le verrou des paquets, 10 minutes au plus, avant toute autre étape (OFFRES-1).
# Vrai provision.sh, vrai verrou (fcntl, comme apt) sur un fichier d'essai ; apt-get, systemctl et les étapes sont simulés, et une
# attente de 5 secondes en dure 0,05. Root demandé (provision.sh le vérifie). Rien n'est installé.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ "$(id -u)" -eq 0 ] || { echo "à lancer en root" >&2; exit 2; }
T="$(mktemp -d)"
TENEUR=""
nettoyer() { [ -z "$TENEUR" ] || kill "$TENEUR" 2>/dev/null || true; rm -rf "$T"; }
trap nettoyer EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; sed 's/^/        /' "$T/sortie"; exit 1; }
verifier() { local nom="$1"; shift; if "$@"; then ok "$nom"; else ko "$nom"; fi; }
contient() { grep -qF -- "$1" "$T/sortie"; }
sans() { ! contient "$1"; }

mkdir "$T/faux"
printf '#!/bin/sh\necho "APT $*"\n' > "$T/faux/apt-get"
printf '#!/bin/sh\nexit 0\n' > "$T/faux/logger"
printf '#!/bin/sh\necho s >> "%s/attentes"\nexec /bin/sleep 0.05\n' "$T" > "$T/faux/sleep"
# état des deux tâches automatiques : « inactive », ou celui écrit dans $T/etat-<unité>
printf '#!/bin/sh\nfor u in "$@"; do :; done\ncat "%s/etat-$u" 2>/dev/null || echo inactive\n' "$T" > "$T/faux/systemctl"
chmod +x "$T"/faux/*
touch "$T/verrou"
# « tout » réduit à deux étapes : la première note son passage, la seconde passe par apt-get comme socle_docker
sed -e "s#^VERROUS_APT=.*#VERROUS_APT=$T/verrou#" \
  -e '/^socle_paquets() {/,/^}/c\socle_paquets() { echo "ETAPE 1"; apt-get update -q; [ ! -e "$ESSAI/entre" ] || bash "$ESSAI/entre"; }' \
  -e '/^tout() {/,/^}/{/^  socle_paquets$/a\  apt_installer paquet-essai; echo "ETAPE 2"; return
}' provision.sh > "$T/provision.sh"
lancer() { : > "$T/attentes"; RC=0; ESSAI="$T" PATH="$T/faux:$PATH" bash "$T/provision.sh" > "$T/sortie" 2>&1 || RC=$?; N="$(wc -l < "$T/attentes")"; }
cat > "$T/tenir.py" <<'PY'
import fcntl, sys, time
f = open(sys.argv[1], "w"); fcntl.lockf(f, fcntl.LOCK_EX); open(sys.argv[2], "w").close(); time.sleep(float(sys.argv[3]))
PY
tenir() { # secondes réelles ; rend la main quand le verrou est pris
  rm -f "$T/pris"; python3 "$T/tenir.py" "$T/verrou" "$T/pris" "$1" & TENEUR=$!
  for _ in $(seq 1 100); do [ ! -e "$T/pris" ] || return 0; /bin/sleep 0.05; done; echo "verrou d'essai non pris" >&2; exit 1
}
lacher() { kill "$TENEUR" 2>/dev/null || true; wait "$TENEUR" 2>/dev/null || true; TENEUR=""; }

echo "1. verrou libre"
lancer
verifier "aucune attente, les deux étapes passent" test "$RC $N" = "0 0"
verifier "apt-get reçoit ses arguments" contient "APT install -y --no-install-recommends paquet-essai"
verifier "seconde étape atteinte" contient "ETAPE 2"

echo "2. verrou pris puis rendu"
tenir 1; lancer
verifier "attend, puis réussit" test "$RC" = 0 -a "$N" -gt 0
verifier "dit qui le tient" contient "python3 (processus $TENEUR, $T/verrou)"
verifier "l'attente précède la première étape" test "$(grep -n 'verrou pris' "$T/sortie" | head -n1 | cut -d: -f1)" -lt "$(grep -n 'ETAPE 1' "$T/sortie" | cut -d: -f1)"
lacher

echo "3. verrou jamais rendu"
tenir 60; lancer
verifier "échec après 10 minutes, pas avant (120 pas de 5 s)" test "$RC $N" = "1 120"
verifier "message clair" contient "ECHEC : paquets : verrou toujours pris après 10 min par python3"
verifier "un message par minute" test "$(grep -c 'verrou pris par' "$T/sortie")" = 10
verifier "aucune étape commencée, aucun apt-get lancé" sans "ETAPE"
verifier "aucun apt-get lancé" sans "APT"
lacher

echo "4. mise à jour automatique en cours, sans verrou à cet instant"
echo activating > "$T/etat-apt-daily.service"; lancer
verifier "attend la tâche, puis échec qui la nomme" test "$RC" = 1
verifier "tâche nommée" contient "par apt-daily.service"
rm "$T/etat-apt-daily.service"

echo "5. verrou pris au milieu de l'installation (le cas du 27/12/2026)"
cat > "$T/entre" <<SH
rm -f "$T/pris"; python3 "$T/tenir.py" "$T/verrou" "$T/pris" 1 >/dev/null 2>&1 &
while [ ! -e "$T/pris" ]; do /bin/sleep 0.05; done
SH
lancer; rm "$T/entre"
verifier "l'étape suivante attend, puis réussit" test "$RC" = 0 -a "$N" -gt 0
verifier "installation terminée" contient "ETAPE 2"

echo "6. fichier ouvert sans verrou, ou verrou d'un autre fichier"
exec 9<"$T/verrou"; lancer; exec 9<&-
verifier "aucune attente" test "$RC $N" = "0 0"
echo "TOUT EST VERT"
