#!/usr/bin/env bash
# majeures-bloquees-test.sh — SEC-AUTO-2 : avec les vrais fichiers du serveur (apt-52fws-unattended, apt-preferences-fws) et le vrai
# unattended-upgrades, Docker et Tailscale prennent la mineure et jamais la majeure. Dépôts et paquets factices, locaux au conteneur.
#   docker run --rm -v "$PWD:/depot:ro" -w /depot debian:trixie bash ops/vps/ci/majeures-bloquees-test.sh
# Le témoin (sans apt-preferences-fws) DOIT prendre la majeure : sinon l'essai ne prouve rien.
set -euo pipefail
[ -e /.dockerenv ] || { echo "réservé à un conteneur jetable" >&2; exit 2; }
export DEBIAN_FRONTEND=noninteractive LC_ALL=C.UTF-8
apt-get update -q >/dev/null
apt-get install -y -q --no-install-recommends unattended-upgrades powermgmt-base apt-utils dpkg-dev python3-apt >/dev/null 2>&1
D="$(mktemp -d)"; chmod 755 "$D"; KO=0
paquet() { # dépôt nom version
  local t; t="$(mktemp -d)"; mkdir -p "$t/DEBIAN" "$D/$1"
  printf 'Package: %s\nVersion: %s\nArchitecture: amd64\nMaintainer: essai <essai@example.test>\nDescription: essai\n' "$2" "$3" > "$t/DEBIAN/control"
  dpkg-deb -b "$t" "$D/$1/$2_$(tr ':~' '__' <<<"$3").deb" >/dev/null
}
publier() { # dépôt origine étiquette
  # -m : toutes les versions, sinon seule la plus haute est publiée et la mineure n'est jamais proposée
  (cd "$D/$1" && dpkg-scanpackages -m . 2>/dev/null > Packages \
    && apt-ftparchive -o "APT::FTPArchive::Release::Origin=$2" -o "APT::FTPArchive::Release::Label=$3" release . > Release)
  echo "deb [trusted=yes] file:$D/$1 ./" > "/etc/apt/sources.list.d/$1.list"
}
S='-1~debian.13~trixie'
#        dépôt     paquet                 en service        mineure           majeure
LISTE="docker    docker-ce              5:29.10.2$S       5:29.11.0$S       5:30.0.1$S
docker    docker-ce-cli          5:29.10.2$S       5:29.11.0$S       5:30.0.1$S
docker    containerd.io          2.4.3$S           2.5.0$S           3.0.0$S
docker    docker-compose-plugin  5.8.1$S           5.9.0$S           6.0.0$S
docker    docker-buildx-plugin   0.39.1$S          0.40.0$S          1.0.0$S
tailscale tailscale              1.106.6           1.108.0           2.0.0"
depots() { publier docker Docker "Docker CE"; publier tailscale Tailscale Tailscale; apt-get update -q >/dev/null; }
while read -r d p a _; do paquet "$d" "$p" "$a"; done <<<"$LISTE"; depots
installer_depart() {
  local p a args=(); while read -r _ p a _; do args+=("$p=$a"); done <<<"$LISTE"
  rm -f /etc/apt/preferences.d/fws-series; apt-get install -y -q --allow-downgrades "${args[@]}" >/dev/null 2>&1
}
installer_depart
while read -r d p _ b c; do paquet "$d" "$p" "$b"; paquet "$d" "$p" "$c"; done <<<"$LISTE"; depots
cp ops/vps/etc/apt-52fws-unattended /etc/apt/apt.conf.d/52fws-unattended
controler() { # nom colonne attendue (4 mineure, 5 majeure)
  unattended-upgrade -v >/tmp/sortie 2>&1 || true
  local p v attendu
  while read -r p attendu; do
    v="$(dpkg-query -W -f='${Version}' "$p")"
    if [ "$v" = "$attendu" ]; then echo "  ok  - $1 : $p en $v"; else echo "KO    - $1 : $p en $v, attendu $attendu"; KO=$((KO + 1)); fi
  done < <(awk -v c="$2" '{print $2, $c}' <<<"$LISTE")
}
cp ops/vps/etc/apt-preferences-fws /etc/apt/preferences.d/fws-series
echo "simulation : $(apt-get -s dist-upgrade | grep '^Inst' | head -n 2 | paste -sd';')"
[ "$(apt-get -s dist-upgrade | grep -cE '^Inst .*(Docker CE|Tailscale)')" -eq 6 ] || { echo "KO    - origines non reconnues par fws-sante-apt"; KO=$((KO + 1)); }
controler "séries figées" 4
installer_depart
controler "témoin sans fichier" 5
[ "$KO" -eq 0 ] || { tail -n 20 /tmp/sortie; exit 1; }
echo "MAJEURES|docker et tailscale|essai réussi"
