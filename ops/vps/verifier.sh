#!/usr/bin/env bash
# verifier.sh — preuves du socle (SOCLE-1). Sortie : lignes PREUVE|nom|OK ou KO|détail. Aucun secret, aucune adresse publique.
# Usage : verifier.sh                       toutes les preuves locales
#         verifier.sh --sondes-demarrer     démarre les sondes pour le scan externe (443 d'essai, conteneur de test publié)
#         verifier.sh --sondes-arreter      arrête les sondes
#         verifier.sh --lynis               indice Lynis seulement
#         verifier.sh --derive-reference    enregistre l'état actuel comme référence de dérive
#         verifier.sh --derive              lance le résumé de dérive (Discord)
#         verifier.sh --sante-test          envoie le message de test « santé » (Discord)
#         verifier.sh --base-test           SELECT 1 sur DATABASE_URL (app-env), sans afficher la valeur
set -u   # pas de pipefail : « grep -q » ferme le tube et ferait échouer des tests justes
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
ECHECS=0
preuve() { # nom statut détail
  printf 'PREUVE|%s|%s|%s\n' "$1" "$2" "${3:-}"
  [ "$2" = "OK" ] || ECHECS=$((ECHECS + 1))
}
test_ok() { # nom détail commande...
  local nom="$1" detail="$2"; shift 2
  if "$@" >/dev/null 2>&1; then preuve "$nom" OK "$detail"; else preuve "$nom" KO "$detail"; fi
}

PORT_SONDE_CONTENEUR=18080

sondes_demarrer() {
  docker rm -f fws-sonde-publie fws-sonde-443 >/dev/null 2>&1 || true
  docker run -d --rm --name fws-sonde-publie -p "${PORT_SONDE_CONTENEUR}:80" busybox httpd -f -p 80 >/dev/null
  # écoute d'essai sur 443 (sans quoi « fermé » prouverait seulement l'absence d'écoute)
  docker run -d --rm --name fws-sonde-443 --network host busybox httpd -f -p 443 >/dev/null
  sleep 2
  ss -tlnH 'sport = :443' | grep -q . && echo "sonde 443 : en écoute" || { echo "sonde 443 : absente" >&2; exit 1; }
  ss -tlnH "sport = :${PORT_SONDE_CONTENEUR}" | grep -q . && echo "sonde conteneur : publiée sur ${PORT_SONDE_CONTENEUR}" || { echo "sonde conteneur absente" >&2; exit 1; }
}
sondes_arreter() {
  docker rm -f fws-sonde-publie fws-sonde-443 >/dev/null 2>&1 || true
  echo "sondes arrêtées"
  docker ps -a --format '{{.Names}}' | grep -c '^fws-sonde' || true
}

verifier_acces() {
  local ip4; ip4="$(tailscale ip -4 2>/dev/null | head -n1)"
  [ -n "$ip4" ] && preuve tailscale_connecte OK "adresse $ip4" || preuve tailscale_connecte KO "non connecté"
  local sshd; sshd="$(sshd -T 2>/dev/null)"
  grep -qx 'permitrootlogin no' <<<"$sshd" && preuve ssh_root_interdit OK "PermitRootLogin no" || preuve ssh_root_interdit KO ""
  grep -qx 'passwordauthentication no' <<<"$sshd" && preuve ssh_mot_de_passe_interdit OK "PasswordAuthentication no" || preuve ssh_mot_de_passe_interdit KO ""
  grep -qx 'maxauthtries 3' <<<"$sshd" && preuve ssh_maxauthtries OK "3" || preuve ssh_maxauthtries KO ""
  utilisateurs="$(grep '^allowusers ' <<<"$sshd" | sed 's/^allowusers //')"
  if [ "$utilisateurs" = "kamel" ]; then preuve ssh_allowusers OK "kamel seul"
  else preuve ssh_allowusers KO "AllowUsers : $utilisateurs (utilisateur initial encore autorisé ?)"; fi
  local ecoutes; ecoutes="$(ss -tlnH 'sport = :22' | awk '{print $4}')"
  if [ -n "$ecoutes" ] && ! grep -qvE "^(\\[?(${ip4//./\\.}|fd7a:[0-9a-f:]+)\\]?):22$" <<<"$ecoutes"; then
    preuve ssh_ecoute_tailscale_seule OK "sshd n'écoute que sur les adresses Tailscale"
  else preuve ssh_ecoute_tailscale_seule KO "écoutes inattendues"; fi
  # tentatives réelles (depuis le serveur vers son adresse Tailscale)
  local tmpkh; tmpkh="$(mktemp)"
  local opts=(-o BatchMode=yes -o ConnectTimeout=8 -o StrictHostKeyChecking=no -o "UserKnownHostsFile=$tmpkh" -o PubkeyAuthentication=no -o PreferredAuthentications=password -o NumberOfPasswordPrompts=0)
  if ssh "${opts[@]}" "root@$ip4" true 2>&1 | grep -q 'Permission denied'; then preuve connexion_root_refusee OK "root@Tailscale : Permission denied"; else preuve connexion_root_refusee KO ""; fi
  if ssh "${opts[@]}" "kamel@$ip4" true 2>&1 | grep -q 'Permission denied'; then preuve connexion_mot_de_passe_refusee OK "kamel par mot de passe : Permission denied"; else preuve connexion_mot_de_passe_refusee KO ""; fi
  rm -f "$tmpkh"
  local sortie; sortie="$(ssh-audit -n "$ip4" 2>&1)"
  local alertes; alertes="$(grep -Ec '^\(fail\)|^\(warn\)|^\(rec\)' <<<"$sortie")"
  [ "$alertes" -eq 0 ] && preuve ssh_audit OK "aucune alerte (fail, warn, rec)" || preuve ssh_audit KO "$alertes alerte(s) : $(grep -E '^\((fail|warn|rec)\)' <<<"$sortie" | head -n 5 | tr '\n' ' ')"
}

verifier_sudo() {
  local liste; liste="$(sudo -l -U kamel 2>&1)"
  local commandes; commandes="$(grep -E '^\s+\(' <<<"$liste" | sed 's/^[[:space:]]*//')"
  if grep -q 'fws-appliquer' <<<"$commandes" && grep -q 'fws-verifier' <<<"$commandes" && ! grep -qE 'ALL$|/bin/|/usr/bin/' <<<"$commandes"; then
    preuve sudo_limite_fws OK "droits de kamel : fws-appliquer, fws-verifier seulement"
  else preuve sudo_limite_fws KO "$(tr '\n' ' ' <<<"$commandes")"; fi
  if runuser -u kamel -- sudo -n /usr/bin/id 2>&1 | grep -qiE 'not allowed|a password is required|n.est pas autoris|mot de passe'; then
    preuve sudo_autre_commande_refusee OK "sudo id refusé pour kamel"
  else preuve sudo_autre_commande_refusee KO ""; fi
  runuser -u kamel -- sudo -n /usr/bin/bash -c true >/dev/null 2>&1 && preuve sudo_shell_refuse KO "bash accepté" || preuve sudo_shell_refuse OK "sudo bash refusé"
  [ "$(passwd -S root | awk '{print $2}')" = "L" ] && preuve root_verrouille OK "mot de passe root verrouillé" || preuve root_verrouille KO ""
  [ "$(passwd -S kamel | awk '{print $2}')" = "L" ] && preuve kamel_sans_mot_de_passe OK "passwd -l kamel" || preuve kamel_sans_mot_de_passe KO ""
  id debian >/dev/null 2>&1 && preuve utilisateur_initial_supprime KO "utilisateur initial présent" || preuve utilisateur_initial_supprime OK "absent"
  stat -c '%U:%G %a' /usr/local/sbin/fws-appliquer /usr/local/sbin/fws-verifier | grep -qv '^root:root 755$' && preuve fws_fichiers_root_0755 KO "" || preuve fws_fichiers_root_0755 OK "root:root 0755"
}

verifier_pare_feu() {
  nft list table inet fws >/dev/null 2>&1 && preuve nft_table_fws OK "table inet fws chargée" || preuve nft_table_fws KO ""
  nft list chain inet fws input 2>/dev/null | grep -q 'policy drop' && preuve nft_input_refus_par_defaut OK "policy drop" || preuve nft_input_refus_par_defaut KO ""
  local regles; regles="$(nft list chain inet fws input 2>/dev/null)"
  if grep -E 'dport \{ ?22' <<<"$regles" | grep -q 'iifname "tailscale0"' && [ "$(grep -cE 'dport (\{ ?)?([0-9, ]*\b)?22\b' <<<"$regles")" -eq 1 ]; then
    preuve nft_22_tailscale_seulement OK "port 22 accepté sur tailscale0 uniquement"
  else preuve nft_22_tailscale_seulement KO ""; fi
  local n4 n6
  n4="$(nft list set inet fws cf4 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+' | wc -l)"
  n6="$(nft list set inet fws cf6 2>/dev/null | grep -oE '[0-9a-f:]+/[0-9]+' | wc -l)"
  [ "$n4" -ge 5 ] && [ "$n6" -ge 3 ] && preuve nft_plages_cloudflare OK "$n4 plages IPv4, $n6 plages IPv6 ($(grep '^date=' /etc/fidwastafid/cloudflare-version 2>/dev/null))" || preuve nft_plages_cloudflare KO "IPv4=$n4 IPv6=$n6"
  nft list chain inet fws forward 2>/dev/null | grep -q 'ct status dnat ct state new drop' && preuve nft_forward_dnat_refuse OK "connexions nouvelles redirigées vers un conteneur refusées" || preuve nft_forward_dnat_refuse KO ""
  # les règles de Docker survivent à un rechargement de la table fws
  local avant apres
  avant="$(nft list ruleset 2>/dev/null | grep -c 'DOCKER')"
  systemctl reload fws-nftables.service
  apres="$(nft list ruleset 2>/dev/null | grep -c 'DOCKER')"
  [ "$avant" -gt 0 ] && [ "$avant" -eq "$apres" ] && preuve docker_regles_survivent_rechargement OK "$avant références DOCKER avant et après le rechargement de fws" || preuve docker_regles_survivent_rechargement KO "avant=$avant après=$apres"
  nft list table inet fws >/dev/null 2>&1 && preuve nft_table_apres_rechargement OK "table fws présente après rechargement" || preuve nft_table_apres_rechargement KO ""
  grep -q '^# Géré par fidwastafid' /etc/nftables.conf && ! systemctl is-enabled nftables.service >/dev/null 2>&1 && preuve nftables_service_origine_inactif OK "nftables.service (flush ruleset) désactivé" || preuve nftables_service_origine_inactif KO ""
}

verifier_correctifs_journaux() {
  if unattended-upgrade --dry-run >/dev/null 2>&1; then preuve unattended_upgrades_simulation OK "simulation réussie"; else preuve unattended_upgrades_simulation KO ""; fi
  systemctl is-enabled --quiet apt-daily-upgrade.timer && preuve unattended_upgrades_actif OK "minuterie apt-daily-upgrade active" || preuve unattended_upgrades_actif KO ""
  local cfg; cfg="$(apt-config dump)"
  grep -q 'Unattended-Upgrade::Automatic-Reboot "true"' <<<"$cfg" && grep -q 'Automatic-Reboot-Time "03:30"' <<<"$cfg" && preuve redemarrage_planifie OK "03:30, fuseau $(timedatectl show -p Timezone --value)" || preuve redemarrage_planifie KO ""
  grep -q "'a'" /etc/needrestart/conf.d/90-fws.conf && preuve needrestart_automatique OK "mode automatique" || preuve needrestart_automatique KO ""
  systemctl is-active --quiet auditd && auditctl -l | grep -q fws_sudo && preuve auditd_actif OK "auditd actif, règles fws chargées" || preuve auditd_actif KO ""
  [ -d /var/log/journal ] && [ "$(systemd-analyze cat-config systemd/journald.conf 2>/dev/null | grep -c '^Storage=persistent')" -ge 1 ] && preuve journald_persistant OK "$(journalctl --disk-usage | sed 's/.*take up //')" || preuve journald_persistant KO ""
  systemd-analyze cat-config systemd/journald.conf 2>/dev/null | grep -q '^SystemMaxUse=1G' && preuve journald_plafond OK "SystemMaxUse=1G" || preuve journald_plafond KO ""
}

verifier_docker() {
  docker info --format '{{.LiveRestoreEnabled}}' 2>/dev/null | grep -q true && preuve docker_live_restore OK "live-restore activé" || preuve docker_live_restore KO ""
  local cfg; cfg="$(cat /etc/docker/daemon.json)"
  [ "$(jq -r '.["log-opts"]["max-size"] + "x" + .["log-opts"]["max-file"]' <<<"$cfg")" = "10mx3" ] && preuve docker_journaux_plafonnes OK "json-file 10m x 3" || preuve docker_journaux_plafonnes KO ""
  [ "$(jq -r '.["no-new-privileges"]' <<<"$cfg")" = "true" ] && [ "$(jq -r '.["userland-proxy"]' <<<"$cfg")" = "false" ] && preuve docker_no_new_privileges_sans_proxy OK "no-new-privileges, userland-proxy désactivé" || preuve docker_no_new_privileges_sans_proxy KO ""
  docker info --format '{{json .SecurityOptions}}' 2>/dev/null | grep -q 'no-new-privileges' && preuve docker_option_active OK "option active dans le démon" || preuve docker_option_active KO ""
  local publies; publies="$(docker ps --format '{{.Names}} {{.Ports}}' | grep -v '^fws-sonde' | grep -c -- '->' || true)"
  [ "$publies" -eq 0 ] && preuve docker_aucun_port_publie OK "aucun conteneur applicatif publiant un port" || preuve docker_aucun_port_publie KO "$publies conteneur(s) publient un port"
}

verifier_systeme() {
  [ "$(stat -c %a /etc/fidwastafid/secrets)" = "700" ] && preuve arborescence_secrets_0700 OK "/etc/fidwastafid/secrets root 0700" || preuve arborescence_secrets_0700 KO ""
  [ -d /srv/fidwastafid/postgres ] && [ -d /srv/fidwastafid/sauvegardes ] && [ -d /srv/fidwastafid-recette ] && preuve arborescence_srv OK "/srv/fidwastafid et /srv/fidwastafid-recette" || preuve arborescence_srv KO ""
  grep -q '^age1' /etc/fidwastafid/sauvegardes-age.pub 2>/dev/null && ! grep -rq 'AGE-SECRET-KEY' /etc/fidwastafid 2>/dev/null && preuve cle_age_publique_seule OK "clé publique age présente, aucune clé privée" || preuve cle_age_publique_seule KO ""
  for u in fws-sante.timer fws-derive.timer fws-cloudflare.timer fws-nftables.service; do
    systemctl is-enabled --quiet "$u" && systemctl is-active --quiet "$u" && preuve "unite_$u" OK "active" || preuve "unite_$u" KO ""
  done
  [ -r /etc/fidwastafid/secrets/discord-infra ] && preuve secret_discord_present OK "secret discord-infra présent (contenu non lu)" || preuve secret_discord_present KO "absent"
  [ "$(sysctl -n net.ipv4.ip_nonlocal_bind)" = 1 ] && [ "$(sysctl -n net.ipv6.ip_nonlocal_bind)" = 1 ] && preuve sysctl_nonlocal_bind OK "ip_nonlocal_bind v4 et v6" || preuve sysctl_nonlocal_bind KO ""
  grep -q 'tailscaled.service' /etc/systemd/system/ssh.service.d/fws.conf && ! systemctl is-active --quiet ssh.socket && preuve ssh_service_apres_tailscale OK "ssh.service après tailscaled, ssh.socket inactif" || preuve ssh_service_apres_tailscale KO ""
  grep -q '^UMASK[[:space:]]*027' /etc/login.defs && preuve umask_027 OK "UMASK 027" || preuve umask_027 KO ""
}

verifier_lynis() {
  lynis audit system --quick --no-colors --quiet >/dev/null 2>&1 || true
  local indice; indice="$(grep -m1 '^hardening_index=' /var/log/lynis-report.dat | cut -d= -f2)"
  if [ -n "$indice" ] && [ "$indice" -ge 80 ]; then preuve lynis_indice OK "indice $indice (>= 80)"; else preuve lynis_indice KO "indice ${indice:-inconnu}"; fi
  echo "LYNIS|suggestions|$(grep -c '^suggestion\[\]' /var/log/lynis-report.dat)|avertissements|$(grep -c '^warning\[\]' /var/log/lynis-report.dat)"
  grep '^suggestion\[\]' /var/log/lynis-report.dat | sed 's/^suggestion\[\]=//' | cut -c1-160
  grep '^warning\[\]' /var/log/lynis-report.dat | sed 's/^warning\[\]=//' | cut -c1-160
}

base_test() {
  # SELECT 1 avec DATABASE_URL de app-env, depuis un conteneur postgres jetable. Aucune valeur affichée.
  local f=/etc/fidwastafid/secrets/app-env url sortie
  [ -r "$f" ] || { preuve base_connexion KO "app-env absent"; return; }
  url="$(grep -m1 "^DATABASE_URL=" "$f" | cut -d= -f2-)"
  [ -n "$url" ] || { preuve base_connexion KO "DATABASE_URL absente de app-env"; return; }
  sortie="$(DATABASE_URL="$url" docker run --rm -e DATABASE_URL --pull missing postgres:17-alpine sh -c 'psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -tAc "select 1"' 2>&1)" && \
    [ "$sortie" = "1" ] && preuve base_connexion OK "SELECT 1 réussi (port $(sed -E 's#.*:([0-9]+)/[^/]*$#\1#' <<<"$url"))" \
    || preuve base_connexion KO "$(head -n1 <<<"$sortie" | sed -E 's/"[^"]*"/"…"/g; s/[A-Za-z0-9._-]+\.supabase\.[a-z]+/…/g' | cut -c1-120)"
}

case "${1:-}" in
  --sondes-demarrer) sondes_demarrer; exit $? ;;
  --sondes-arreter) sondes_arreter; exit $? ;;
  --lynis) verifier_lynis; exit "$ECHECS" ;;
  --derive-reference) exec /usr/local/sbin/fws-derive --reference ;;
  --derive) exec /usr/local/sbin/fws-derive ;;
  --sante-test) exec /usr/local/sbin/fws-sante --test ;;
  --base-test) base_test; exit "$ECHECS" ;;
esac
verifier_acces
verifier_sudo
verifier_pare_feu
verifier_correctifs_journaux
verifier_docker
verifier_systeme
verifier_lynis
echo "BILAN|échecs=$ECHECS"
[ "$ECHECS" -eq 0 ]
