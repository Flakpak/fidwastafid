#!/usr/bin/env bash
# debian-13-test.sh — la configuration de ops/ sur Debian 13, comme le serveur (SOCLE-1) : nftables, sudoers, sshd, démon Docker,
# unités systemd, aucun secret ni adresse dans ops/. Dans un conteneur jetable seulement (crée un utilisateur, écrit dans /etc) :
#   docker run --rm --cap-add=NET_ADMIN -v "$PWD:/depot:ro" -w /depot debian:trixie bash ops/vps/ci/debian-13-test.sh
set -euo pipefail
[ -e /.dockerenv ] || { echo "réservé à un conteneur jetable" >&2; exit 2; }

echo "== Paquets"
apt-get update -q
DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends nftables netbase sudo openssh-server jq git ca-certificates

echo "== Syntaxe nftables (table fws)"
mkdir -p /etc/fidwastafid
printf '# test\n' > /etc/fidwastafid/cloudflare-sets.nft
nft -c -f ops/vps/etc/nftables-fws.conf
# avec des plages réalistes (même transaction que fws-cloudflare-maj)
printf 'flush set inet fws cf4\nadd element inet fws cf4 { 173.245.48.0/20, 103.21.244.0/22 }\nflush set inet fws cf6\nadd element inet fws cf6 { 2400:cb00::/32, 2606:4700::/32 }\n' > /tmp/sets.nft
nft -f ops/vps/etc/nftables-fws.conf
nft -c -f /tmp/sets.nft
nft -f /tmp/sets.nft
nft list table inet fws

echo "== Pas de  flush ruleset  dans les règles"
if grep -rnE '^\s*flush ruleset|nft +[^#\"]*flush ruleset' ops/ --include='*.conf' --include='*.sh' --include='*.service' --include='fws-*'; then echo "flush ruleset interdit"; exit 1; fi

echo "== sudoers (visudo -c)"
visudo -cf ops/vps/etc/sudoers-fws-kamel
# kamel ne reçoit que fws-appliquer, fws-verifier et fws-maintenance
test "$(grep -c '^kamel ' ops/vps/etc/sudoers-fws-kamel)" -eq 1
grep -q 'FWS_COMMANDES = /usr/local/sbin/fws-appliquer, /usr/local/sbin/fws-verifier, /usr/local/sbin/fws-maintenance$' ops/vps/etc/sudoers-fws-kamel

echo "== sshd (sshd -t avec la configuration du dépôt)"
ssh-keygen -A
useradd -m kamel
mkdir -p /run/sshd /etc/ssh/sshd_config.d
{ cat ops/vps/etc/sshd-fws.conf; echo 'ListenAddress 127.0.0.1'; } > /etc/ssh/sshd_config.d/10-fws.conf
touch /etc/issue.net
sshd -t
sshd -T | grep -E '^(allowusers kamel|permitrootlogin no|passwordauthentication no|maxauthtries 3)$'

echo "== Démon Docker (JSON)"
jq -e '."live-restore" == true and ."no-new-privileges" == true and ."userland-proxy" == false and ."log-opts"."max-size" == "10m" and ."log-opts"."max-file" == "3"' ops/vps/etc/docker-daemon.json

echo "== Unités systemd et fichiers sans secret"
for f in ops/vps/systemd/*; do grep -q '^\[' "$f"; done
# REDEM-1 : 03:30 heure de Paris, sans rattrapage ; le redémarrage d'unattended-upgrades est désactivé
grep -q "^OnCalendar=\*-\*-\* 03:30:00 Europe/Paris\$" ops/vps/systemd/fws-redemarrage.timer
grep -q '^Persistent=false' ops/vps/systemd/fws-redemarrage.timer
grep -q 'Automatic-Reboot "false"' ops/vps/etc/apt-52fws-unattended
if grep -rEn 'AGE-SECRET-KEY-1[A-Z0-9]{20,}|discord(app)?\.com/api/webhooks/[0-9]|BEGIN (OPENSSH|RSA|EC) PRIVATE KEY' ops/; then echo "secret détecté"; exit 1; fi
# aucune adresse IPv4 publique figée dans ops/ (hors plages Cloudflare de test et réseaux privés)
if grep -rEn '\b57\.131\.' ops/; then echo "adresse du serveur dans ops/"; exit 1; fi
echo "DEBIAN-13|configuration|essai réussi"
