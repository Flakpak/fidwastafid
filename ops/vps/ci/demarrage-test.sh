#!/usr/bin/env bash
# demarrage-test.sh — MAJ-AUTO-2 : démarrage de Debian 13 avec les vraies unités réseau et cloud-init, dans des conteneurs jetables.
#   1. systemd-analyze verify : boucle avec l'ancienne unité du pare-feu, aucune avec toutes nos unités actuelles ;
#   2. vrai démarrage de systemd : une étape supprimée avec l'ancienne (laquelle : au hasard ; 3 démarrages sur 6 restaient sans réseau
#      ni pare-feu le 24/12/2026), aucune avec la nouvelle ; pare-feu chargé AVANT le réseau ;
#      un redémarrage du pare-feu laisse intacte une autre table (celles de Docker) ;
#   3. aucune de nos unités n'est placée avant le réseau ou sysinit.target avec les dépendances par défaut.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
T="$(mktemp -d)"; IMG=fws-essai-demarrage; ECHEC=0
trap 'docker rm -f "$IMG-ancienne" "$IMG-nouvelle" >/dev/null 2>&1 || true; rm -rf "$T"' EXIT
ok() { echo "ok   $1"; }
ko() { echo "KO   $1"; ECHEC=1; }

for f in systemd/*.service; do
  if grep -qE '^Before=.*(network-pre|network|sysinit|basic|sockets|local-fs)\.target' "$f" && ! grep -q '^DefaultDependencies=no' "$f"; then ko "$f : avant le réseau ou sysinit.target avec les dépendances par défaut"; fi
done
[ "$ECHEC" -ne 0 ] || ok "aucune unité placée avant le réseau avec les dépendances par défaut"

mkdir -p "$T/unites" "$T/regles"
cp systemd/*.service systemd/*.timer "$T/unites/"
mkdir -p "$T/unites/ssh.service.d"; cp systemd/ssh.service.d-fws.conf "$T/unites/ssh.service.d/fws.conf"
cp etc/nftables-fws.conf "$T/regles/"; echo '# vide' > "$T/regles/cloudflare-sets.nft"
grep -vE '^(DefaultDependencies|After|Conflicts)=' systemd/fws-nftables.service | sed 's/^Before=.*/Before=network-pre.target/' > "$T/ancienne.service"
# Docker et Tailscale : mêmes dépendances que leurs paquets
printf '[Unit]\nAfter=network-online.target\nWants=network-online.target\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/bin/true\n[Install]\nWantedBy=multi-user.target\n' > "$T/unites/docker.service"
printf '[Unit]\nWants=network-pre.target\nAfter=network-pre.target systemd-resolved.service\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/bin/true\n[Install]\nWantedBy=multi-user.target\n' > "$T/unites/tailscaled.service"
printf 'datasource_list: [ None ]\n' > "$T/99-essai.cfg"
cat > "$T/Dockerfile" <<'D'
FROM debian:13
RUN export DEBIAN_FRONTEND=noninteractive; apt-get update -q && apt-get install -y -q --no-install-recommends systemd systemd-sysv dbus systemd-resolved cloud-init netplan.io nftables openssh-server unattended-upgrades netcat-openbsd && systemctl enable systemd-networkd systemd-networkd-wait-online
COPY regles /etc/fidwastafid
COPY 99-essai.cfg /etc/cloud/cloud.cfg.d/99-essai.cfg
CMD ["/sbin/init"]
D
printf 'FROM %s-debian\nCOPY unites /etc/systemd/system\nRUN systemctl enable fws-nftables docker tailscaled && cd /etc/systemd/system && systemctl enable fws-*.timer\n' "$IMG" > "$T/Dockerfile.nouvelle"
printf 'FROM %s-nouvelle\nCOPY ancienne.service /etc/systemd/system/fws-nftables.service\n' "$IMG" > "$T/Dockerfile.ancienne"
docker build -q -t "$IMG-debian" "$T" >/dev/null
docker build -q -t "$IMG-nouvelle" -f "$T/Dockerfile.nouvelle" "$T" >/dev/null
docker build -q -t "$IMG-ancienne" -f "$T/Dockerfile.ancienne" "$T" >/dev/null

analyse() { docker run --rm "$IMG-$1" systemd-analyze verify default.target cloud-init.target 2>&1 || true; }
a="$(analyse ancienne)"; n="$(analyse nouvelle)"
grep -m1 'deleted to break ordering cycle' <<<"$a" && ok "ancienne unité : boucle détectée" || ko "ancienne unité : boucle non détectée"
if grep 'ordering cycle' <<<"$n"; then ko "nouvelle unité : boucle"; else ok "nouvelle unité : aucune boucle, avec toutes nos unités"; fi

for v in ancienne nouvelle; do docker run -d -t -e SYSTEMD_LOG_TARGET=console --name "$IMG-$v" --privileged --cgroupns=private --tmpfs /run --tmpfs /tmp "$IMG-$v" >/dev/null; done
dans() { docker exec "$IMG-$1" "${@:2}"; }
cloud_en_file() { dans "$1" systemctl list-jobs --no-legend --plain 2>/dev/null | grep -c 'cloud-' || true; }
for _ in $(seq 1 60); do dans nouvelle systemctl is-active --quiet cloud-final.service 2>/dev/null && break; sleep 1; done
dans nouvelle systemctl is-active --quiet cloud-final.service && [ "$(cloud_en_file nouvelle)" = 0 ] && ok "nouvelle unité : cloud-init terminé, aucune tâche en attente" || { ko "nouvelle unité : démarrage incomplet"; dans nouvelle systemctl list-jobs --no-pager || true; }
supprimees() { docker logs "$IMG-$1" 2>&1 | tr -d '\r' | grep -a 'deleted to break ordering cycle' || true; }
# Le défaut est l'étape supprimée. Laquelle dépend du hasard : les tâches cloud-* en attente sont affichées, sans décider du résultat.
s=""; for _ in $(seq 1 60); do s="$(supprimees ancienne)"; [ -z "$s" ] || break; sleep 1; done
echo "info ancienne unité : étape supprimée : $(grep -ao 'Job [^ ]* deleted' <<<"$s" | paste -sd, - || true) ; tâches cloud-* en attente : $(cloud_en_file ancienne)"
if [ -n "$s" ]; then ok "ancienne unité, vrai démarrage : étape supprimée par systemd"; else
  ko "ancienne unité : aucune étape supprimée après 60 s"
  echo "--- étapes supprimées"; supprimees ancienne
  echo "--- tâches en attente"; dans ancienne systemctl list-jobs --no-pager || true
  echo "--- 40 dernières lignes du journal"; docker logs --tail 40 "$IMG-ancienne" 2>&1 | tr -d '\r' || true
fi
[ -z "$(supprimees nouvelle)" ] && ok "nouvelle unité, vrai démarrage : aucune étape supprimée" || ko "nouvelle unité : étape supprimée"

moment() { dans nouvelle systemctl show "$1" -p "$2" --value; }
pf="$(moment fws-nftables.service ExecMainExitTimestampMonotonic)"; rs="$(moment systemd-networkd.service ExecMainStartTimestampMonotonic)"
[ "${pf:-0}" -gt 0 ] && [ "${rs:-0}" -gt "$pf" ] && ok "pare-feu chargé $(((rs - pf) / 1000)) ms avant le départ du réseau" || ko "pare-feu non chargé avant le réseau ($pf, $rs)"
dans nouvelle nft add table ip essai-docker; dans nouvelle nft add chain ip essai-docker DOCKER
avant="$(dans nouvelle nft list table ip essai-docker)"; dans nouvelle systemctl restart fws-nftables.service
[ "$(dans nouvelle nft list table ip essai-docker)" = "$avant" ] && dans nouvelle nft list table inet fws >/dev/null && ok "pare-feu redémarré : table fws présente, table de Docker intacte" || ko "règles perdues au redémarrage du pare-feu"
[ "$ECHEC" -eq 0 ] && echo "DEMARRAGE|essai réussi" || { echo "DEMARRAGE|échec" >&2; exit 1; }
