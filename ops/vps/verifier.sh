#!/usr/bin/env bash
# verifier.sh — preuves du socle (SOCLE-1). Sortie : lignes PREUVE|nom|OK ou KO|détail. Aucun secret, aucune adresse publique.
# Usage : verifier.sh                       toutes les preuves locales
#         verifier.sh --sondes-demarrer     démarre les sondes pour le scan externe (443 d'essai, conteneur de test publié)
#         verifier.sh --sondes-arreter      arrête les sondes
#         verifier.sh --lynis               indice Lynis seulement
#         verifier.sh --derive-reference    enregistre l'état actuel comme référence de dérive
#         verifier.sh --derive              lance le résumé de dérive (Discord)
#         verifier.sh --sante-test          envoie le message de test « santé » (Discord)
#         verifier.sh --deployer [--etiquette x]  lance un déploiement tout de suite et affiche son déroulement
#         verifier.sh --logs-site           dernières lignes des journaux des conteneurs web et caddy
#         verifier.sh --site                preuves du site seulement
#         verifier.sh --repertoire-cles     répertoire de clés du robot : signature fraîche, valide, hors cache (BOT-2)
#         verifier.sh --caddy-version [conteneur] [compose]   image, condensat et version de Caddy en service (CADDY-3)
#         verifier.sh --recette             preuves de la recette seulement (REC-1) + ressources (mémoire, CPU, disque)
#         verifier.sh --recette-pages       compare les pages principales de la recette et de la production (codes et contenu)
#         verifier.sh --audience            fichier d'audience de la veille et totaux des 7 derniers jours (agrégats)
#         verifier.sh --audience-lancer     lance tout de suite la collecte quotidienne d'audience (unité fws-audience)
#         verifier.sh --audience-jour AAAA-MM-JJ  (ré)écrit le fichier d'audience de cette journée (idempotent)
#         verifier.sh --audience-echec      démontre l'alerte d'échec (API volontairement injoignable, le jeton n'est pas touché)
#         verifier.sh --base                preuves de la base de production et des sauvegardes (DATA-4a, mises à jour automatiques et démarrage (MAJ-AUTO-2))
#         verifier.sh --base-nas            dernières requêtes du NAS au point de récupération
#         verifier.sh --secrets             github-dispatch, discord-alerte, resend-api-key : présence, root 0600, forme (aucune valeur affichée)
#         verifier.sh --secrets --github    idem + un seul GET en lecture (liste des workflows) avec le jeton : code HTTP, aucun POST
#         verifier.sh --acces-github [public|prive]  lecture du dépôt et des images AVEC et SANS clé, échéances ; l'argument est
#                                           l'état attendu sans clé (sans argument : affiché, non jugé)
#         verifier.sh --base-test          SELECT 1 sur DATABASE_URL (app-env), sans afficher la valeur
set -u   # pas de pipefail : « grep -q » ferme le tube et ferait échouer des tests justes
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# PRIVE-1 : cosign lit les signatures avec la même connexion que les déploiements
export DOCKER_CONFIG=/var/lib/fidwastafid/deployer-home/.docker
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
  docker rm -f fws-sonde-publie fws-sonde-443 fws-sonde-8444 >/dev/null 2>&1 || true
  docker run -d --rm --name fws-sonde-publie -p "${PORT_SONDE_CONTENEUR}:80" busybox httpd -f -p 80 >/dev/null
  # écoute d'essai sur 443 (sans quoi « fermé » prouverait seulement l'absence d'écoute)
  docker run -d --rm --name fws-sonde-443 --network host busybox httpd -f -p 443 >/dev/null
  # écoute d'essai sur 8444 (recette) : sur l'adresse publique seulement, Caddy tient 8444 sur l'adresse Tailscale
  local ippub; ippub="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") {print $(i + 1); exit}}')"
  [ -n "$ippub" ] && docker run -d --rm --name fws-sonde-8444 --network host busybox httpd -f -p "$ippub:8444" >/dev/null
  sleep 2
  ss -tlnH 'sport = :8444' | grep -q "$ippub" && echo "sonde 8444 : en écoute sur l'adresse publique" || { echo "sonde 8444 : absente" >&2; exit 1; }
  ss -tlnH 'sport = :443' | grep -q . && echo "sonde 443 : en écoute" || { echo "sonde 443 : absente" >&2; exit 1; }
  ss -tlnH "sport = :${PORT_SONDE_CONTENEUR}" | grep -q . && echo "sonde conteneur : publiée sur ${PORT_SONDE_CONTENEUR}" || { echo "sonde conteneur absente" >&2; exit 1; }
}
sondes_arreter() {
  docker rm -f fws-sonde-publie fws-sonde-443 fws-sonde-8444 >/dev/null 2>&1 || true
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
  rm -f "${tmpkh:?}"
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

# MAJ-AUTO-2 : la simulation écrit la date de unattended-upgrades-stamp ; cette date est remise, seul un vrai passage la change.
simuler_maj_auto() {
  local t=/var/lib/apt/periodic/unattended-upgrades-stamp ref code=0
  ref="$(mktemp)"
  if [ -e "$t" ]; then touch -r "$t" "$ref"; unattended-upgrade --dry-run >/dev/null 2>&1 || code=1; touch -r "$ref" "$t"
  else unattended-upgrade --dry-run >/dev/null 2>&1 || code=1; rm -f "$t"; fi
  rm -f "$ref"
  return "$code"
}

# MAJ-AUTO, MAJ-AUTO-2, LECTURE SEULE (aussi dans --base) : dernier passage réussi, prochain passage, délai de 30 min sur apt-daily seulement,
# tâches bloquées, boucle de démarrage, pare-feu
verifier_maj_auto() {
  # shellcheck source=ops/vps/bin/fws-sante-apt
  . /usr/local/sbin/fws-sante-apt
  local maj; maj="$(apt_resume "$(date +%s)")"
  preuve maj_auto_dernier_passage "${maj%%|*}" "${maj#*|}"
  [ "$(systemctl show -p TimeoutStartUSec --value apt-daily.service)" = "30min" ] && [ "$(systemctl show -p TimeoutStartUSec --value apt-daily-upgrade.service)" = "infinity" ] \
    && preuve maj_auto_delai_apt_daily OK "apt-daily.service : 30 min ; apt-daily-upgrade.service : aucun délai" || preuve maj_auto_delai_apt_daily KO "$(systemctl show -p TimeoutStartUSec --value apt-daily.service) / $(systemctl show -p TimeoutStartUSec --value apt-daily-upgrade.service)"
  local maintenant file bloquees analyse code
  maintenant="$(date +%s)"
  if ! file="$(taches_attente "$maintenant")"; then preuve maj_auto_taches_bloquees KO "file de systemd illisible"
  else
    bloquees="$(taches_bloquees "$maintenant" "$file")"
    if [ -n "$bloquees" ]; then preuve maj_auto_taches_bloquees KO "en attente depuis plus de 2 h : $bloquees"
    elif [ -n "$file" ]; then preuve maj_auto_taches_bloquees OK "en file depuis moins de 2 h : $(cut -d'|' -f2 <<<"$file" | paste -sd' ' -)"
    else preuve maj_auto_taches_bloquees OK "aucune tâche en attente"; fi
  fi
  # cloud-init.target est ajoutée au démarrage par un générateur, que « verify default.target » seul ignore
  analyse="$(systemd-analyze verify default.target cloud-init.target 2>&1)"; code=$?
  if grep -q 'ordering cycle' <<<"$analyse"; then preuve demarrage_sans_boucle KO "$(grep -m1 'deleted to break ordering cycle' <<<"$analyse" | cut -c1-200)"
  elif [ "$code" -ne 0 ]; then preuve demarrage_sans_boucle KO "analyse incomplète (code $code) : $(head -n1 <<<"$analyse" | cut -c1-160)"
  else preuve demarrage_sans_boucle OK "aucune boucle entre les unités (cloud-init comprise)"; fi
  if systemctl is-active --quiet fws-nftables.service && nft list table inet fws >/dev/null 2>&1; then preuve pare_feu_actif OK "fws-nftables actif, table inet fws chargée"
  else preuve pare_feu_actif KO "fws-nftables arrêté ou table inet fws absente"; fi
}

verifier_correctifs_journaux() {
  # SEC-AUTO-2 : majeures de Docker et Tailscale bloquées, versions en service dans la série permise
  if cmp -s "$(dirname "${BASH_SOURCE[0]}")/etc/apt-preferences-fws" /etc/apt/preferences.d/fws-series \
    && [ "$(apt-cache policy docker-ce tailscale 2>/dev/null | grep -cE '^ *(Candidate|Candidat) ?: *(5:29|1)\.')" -eq 2 ]; then
    preuve majeures_docker_tailscale_bloquees OK "séries figées ; une majeure attend une décision"
  else preuve majeures_docker_tailscale_bloquees KO ""; fi
  if simuler_maj_auto; then preuve unattended_upgrades_simulation OK "simulation réussie"; else preuve unattended_upgrades_simulation KO ""; fi
  systemctl is-enabled --quiet apt-daily-upgrade.timer && preuve unattended_upgrades_actif OK "minuterie apt-daily-upgrade active" || preuve unattended_upgrades_actif KO ""
  verifier_maj_auto
  local cfg; cfg="$(apt-config dump)"
  # REDEM-1 : un seul mécanisme redémarre le serveur, la minuterie fws-redemarrage (03:30 Paris, sans rattrapage)
  grep -q 'Unattended-Upgrade::Automatic-Reboot "false"' <<<"$cfg" && systemctl is-active --quiet fws-redemarrage.timer && [ "$(systemctl show -p Persistent --value fws-redemarrage.timer)" = "no" ] && preuve redemarrage_planifie OK "Automatic-Reboot désactivé ; fws-redemarrage.timer actif, sans rattrapage, prochain : $(systemctl show -p NextElapseUSecRealtime --value fws-redemarrage.timer)" || preuve redemarrage_planifie KO ""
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
  local publies; publies="$(docker ps --format '{{.Names}} {{.Ports}}' | grep -v '^fws-sonde' | grep -v '^fws-web-1 127\.0\.0\.1:3000->3000/tcp$' | grep -c -- '->' || true)"
  [ "$publies" -eq 0 ] && preuve docker_aucun_port_publie OK "aucun conteneur publiant un port (hors web, sur 127.0.0.1)" || preuve docker_aucun_port_publie KO "$publies conteneur(s) publient un port"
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

# MESURE-1 : le fichier d'audience de la veille existe et contient des totaux (agrégats, jamais d'identifiant)
verifier_audience() {
  local hier f resume depuis
  hier="$(date -u -d yesterday +%F)"; f="/srv/fidwastafid/audience/$hier.json"
  depuis="$(sed -n 's/^DEPUIS=//p' /opt/fidwastafid/ops/vps/etc/audience.conf)"
  if [[ "$hier" < "$depuis" ]]; then
    preuve audience_veille OK "mesure mise en service le $depuis : aucun fichier antérieur attendu"
  elif [ -s "$f" ] && jq -e '(.visites | type) == "number" and (.pages_vues | type) == "number"' "$f" >/dev/null 2>&1; then
    resume="$(jq -r '[.visites, .pages_vues] | @tsv' "$f")"
    preuve audience_veille OK "fichier de la veille ($hier) présent (visites et pages vues : $resume)"
  else
    preuve audience_veille KO "fichier d'audience de la veille ($hier) absent ou invalide"
  fi
  systemctl is-enabled fws-audience.timer >/dev/null 2>&1 && preuve audience_minuterie OK "minuterie fws-audience activée" || preuve audience_minuterie KO "minuterie fws-audience non activée"
}

# CADDY-3 : image, condensat et version de Caddy en service, lus sans rien modifier (docker inspect, caddy version).
# KO si l'image ou son condensat, ou la version, ne correspondent pas à ce que le Compose installé épingle pour Caddy.
#   verifier_caddy_version [conteneur] [compose]
verifier_caddy_version() {
  local c="${1:-fws-caddy-1}" compose="${2:-/etc/fidwastafid/compose.yml}" prevu ref_ec id repod ver attendu num
  prevu="$(awk '/^  caddy:/ {dans=1; next} dans && /^  [a-z]/ {dans=0} dans && $1 == "image:" {print $2; exit}' "$compose" 2>/dev/null)"
  ref_ec="$(docker inspect -f '{{.Config.Image}}' "$c" 2>/dev/null)"
  id="$(docker inspect -f '{{.Image}}' "$c" 2>/dev/null)"
  repod="$(docker image inspect -f '{{join .RepoDigests " "}}' "$id" 2>/dev/null)"
  ver="$(docker exec "$c" caddy version 2>/dev/null | head -n1)"
  if [ "$prevu" = "fws-caddy:actuel" ]; then
    # SEC-AUTO-1 : le Compose désigne l'étiquette locale déplacée par fws-caddy-deployer. Le conteneur doit tourner sur l'image
    # qui la porte, et la version doit être de la série en service (ops/caddy/version.env).
    local actuel serie
    actuel="$(docker image inspect -f '{{.Id}}' fws-caddy:actuel 2>/dev/null)"
    serie="$(sed -n 's/^CADDY_SERIE=//p' "${FWS_CADDY_VERSION_ENV:-/etc/fidwastafid/caddy-version.env}" 2>/dev/null)"
    if [ -n "$actuel" ] && [ "$id" = "$actuel" ]; then
      preuve site_caddy_image OK "image fws-caddy:actuel $actuel ; condensats ${repod:-aucun}"
    else
      preuve site_caddy_image KO "conteneur sur '${id:-absent}', fws-caddy:actuel = '${actuel:-absente}'"
    fi
    num="${ver%% *}"; num="${num#v}"
    if [ -n "$serie" ] && [[ "$num" == "$serie".* ]]; then
      preuve site_caddy_version OK "caddy version : $ver (série $serie)"
    else
      preuve site_caddy_version KO "caddy version : '${ver:-illisible}' (série attendue ${serie:-inconnue})"
    fi
    return 0
  fi
  if [ -z "$prevu" ] || [ -z "$ref_ec" ]; then
    preuve site_caddy_image KO "image du Compose '${prevu:-absente}', conteneur '${ref_ec:-absent}'"
  elif [ "$ref_ec" != "$prevu" ]; then
    preuve site_caddy_image KO "en service : $ref_ec ; épinglée dans compose.yml : $prevu"
  elif [[ "$prevu" == *@sha256:* ]] && [[ " $repod " != *"${prevu#*@}"* ]]; then
    preuve site_caddy_image KO "condensat attendu ${prevu#*@} absent de l'image du conteneur ($repod)"
  else
    preuve site_caddy_image OK "image $ref_ec ; identifiant $id ; condensats ${repod:-aucun}"
  fi
  attendu="${prevu#caddy:}"; attendu="${attendu%%-*}"
  num="${ver%% *}"; num="${num#v}"
  if [ -n "$attendu" ] && [ -n "$num" ] && { [ "$num" = "$attendu" ] || [[ "$num" == "$attendu".* ]]; }; then
    preuve site_caddy_version OK "caddy version : $ver (attendu $attendu)"
  else
    preuve site_caddy_version KO "caddy version : '${ver:-illisible}' (attendu ${attendu:-inconnu})"
  fi
}

# BOT-2 (amendement 64) : répertoire de clés du robot, lu de l'EXTÉRIEUR (nom public, donc à travers Cloudflare). Clé absente de
# app-env : ancienne réponse statique, rien à contrôler. Présente : deux lectures à 10 s d'écart, chacune de moins de 5 minutes, de
# signature valide et différente, jamais servie par un cache. La clé elle-même n'est ni lue ni affichée.
lecture_repertoire() { # dossier → vide si la lecture est conforme, sinon la cause ; écrit $1/signature
  local d="$1" code entree params created maintenant cle keyid
  code="$(curl -sS --max-time 15 -D "$d/entetes" -o "$d/corps" -w '%{http_code}' https://fidwastafid.com/.well-known/http-message-signatures-directory 2>/dev/null || true)"
  [ "$code" = "200" ] || { echo "HTTP ${code:-aucune réponse}"; return; }
  tr -d '\r' < "$d/entetes" > "$d/e"
  if grep -qiE '^cf-cache-status: *(HIT|STALE|UPDATING|REVALIDATED|EXPIRED|MISS)' "$d/e" || grep -qiE '^age: *[1-9]' "$d/e"; then echo "réponse mise en cache par Cloudflare"; return; fi
  grep -qiE '^cache-control:.*no-store' "$d/e" || { echo "Cache-Control: no-store absent"; return; }
  entree="$(grep -i '^signature-input:' "$d/e" | head -n1 | cut -d: -f2- | sed 's/^ *//')"
  params="${entree#sig1=}"
  grep -i '^signature:' "$d/e" | head -n1 | sed 's/^[^:]*: *sig1=:\(.*\):$/\1/' > "$d/signature"
  created="$(sed -n 's/.*;created=\([0-9]\{1,12\}\).*/\1/p' <<<"$params")"
  maintenant="$(date +%s)"
  [ -n "$created" ] && [ $((maintenant - created)) -lt 300 ] && [ $((created - maintenant)) -lt 60 ] || { echo "created absent ou de plus de 5 minutes"; return; }
  cle="$(jq -r '.keys[0].x // empty' "$d/corps" 2>/dev/null)"
  [[ "$cle" =~ ^[A-Za-z0-9_-]{43}$ ]] || { echo "clé publique illisible"; return; }
  keyid="$(printf '{"crv":"Ed25519","kty":"OKP","x":"%s"}' "$cle" | openssl dgst -sha256 -binary | base64 -w0 | tr '+/' '-_' | tr -d '=')"
  [[ "$params" == *"keyid=\"$keyid\""* ]] || { echo "keyid différent de l'empreinte de la clé publiée"; return; }
  # clé publique Ed25519 au format DER : préfixe fixe de 12 octets (RFC 8410), puis les 32 octets de x
  { printf '\x30\x2a\x30\x05\x06\x03\x2b\x65\x70\x03\x21\x00'; printf '%s=' "$cle" | tr -- '-_' '+/' | base64 -d; } > "$d/cle.der" 2>/dev/null
  printf '"@authority";req: fidwastafid.com\n"@signature-params": %s' "$params" > "$d/base"
  base64 -d "$d/signature" > "$d/sig" 2>/dev/null
  openssl pkeyutl -verify -pubin -inkey "$d/cle.der" -keyform DER -rawin -in "$d/base" -sigfile "$d/sig" >/dev/null 2>&1 || { echo "signature invalide"; return; }
}
verifier_repertoire_cles() {
  local d cause
  if ! grep -q '^WEB_BOT_AUTH_PRIVATE_KEY=.' "$DIR_SECRETS/app-env" 2>/dev/null; then
    preuve site_repertoire_cles OK "WEB_BOT_AUTH_PRIVATE_KEY absent de app-env : ancienne réponse statique, contrôle de fraîcheur sans objet"; return
  fi
  d="$(mktemp -d)"; mkdir "$d/1" "$d/2"
  cause="$(lecture_repertoire "$d/1")"
  if [ -z "$cause" ]; then
    sleep 10
    cause="$(lecture_repertoire "$d/2")"
    [ -n "$cause" ] || ! cmp -s "$d/1/signature" "$d/2/signature" || cause="deux lectures à 10 s d'écart, même signature"
  fi
  rm -rf "${d:?}"
  if [ -z "$cause" ]; then preuve site_repertoire_cles OK "deux lectures à 10 s d'écart : created de moins de 5 minutes, signatures différentes et valides, hors cache"
  else preuve site_repertoire_cles KO "$cause"; fi
}

verifier_site() {
  local s=/etc/fidwastafid/secrets web=fws-web-1 caddy=fws-caddy-1 ip4
  ip4="$(tailscale ip -4 2>/dev/null | head -n1)"
  local COSIGN_VERSION="" COSIGN_SHA256=""
  # shellcheck source=ops/vps/cosign-version.env
  . "$(dirname "${BASH_SOURCE[0]}")/cosign-version.env"
  if [ -n "$COSIGN_VERSION" ] && [ "$(/usr/local/bin/cosign version 2>/dev/null | awk '/GitVersion/ {print $2}')" = "$COSIGN_VERSION" ] \
    && [ "$(sha256sum /usr/local/bin/cosign | cut -d' ' -f1)" = "$COSIGN_SHA256" ]; then preuve site_cosign OK "cosign $COSIGN_VERSION, somme de contrôle conforme"
  else preuve site_cosign KO "attendu : ${COSIGN_VERSION:-définition absente}"; fi
  [ "$(stat -c '%a %U' "$s/app-env" 2>/dev/null)" = "600 root" ] && preuve site_app_env_0600 OK "app-env root 0600" || preuve site_app_env_0600 KO ""
  if grep -q '^VERCEL' "$s/app-env" 2>/dev/null; then preuve site_app_env_sans_vercel KO "variable VERCEL_* présente"; else preuve site_app_env_sans_vercel OK "aucune variable VERCEL_*"; fi
  grep -q '^APP_ENV=production$' "$s/app-env" 2>/dev/null && preuve site_app_env_production OK "APP_ENV=production" || preuve site_app_env_production KO ""
  # DATA-4b : l'état attendu dépend de la BASCULE. Avant : tout est chez Supabase (AUTH_MODE absent ou supabase, stockage supabase).
  # Après (DATABASE_URL vers la base du serveur) : AUTH_MODE=local avec ses secrets, STOCKAGE_IMAGES=disque et INGESTION_DATABASE_URL
  # vers le rôle fws_ingestion de la base du serveur. Un mélange des deux états est toujours un échec.
  local ae="$s/app-env" bdd bing bmode bsto
  bdd="$(grep -m1 '^DATABASE_URL=' "$ae" 2>/dev/null | cut -d= -f2- || true)"
  bing="$(grep -m1 '^INGESTION_DATABASE_URL=' "$ae" 2>/dev/null | cut -d= -f2- || true)"
  bmode="$(grep -m1 '^AUTH_MODE=' "$ae" 2>/dev/null | cut -d= -f2- || true)"
  bsto="$(grep -m1 '^STOCKAGE_IMAGES=' "$ae" 2>/dev/null | cut -d= -f2- || true)"
  if [[ "$bdd" =~ @172\.30\.21\.10:5432/ ]]; then
    if [ "$bmode" = "local" ] && [ "$bsto" = "disque" ] && [[ "$bing" =~ ^postgres://fws_ingestion:[^@]+@172\.30\.21\.10:5432/ ]] \
       && grep -q '^BETTER_AUTH_SECRET=.' "$ae" && grep -q '^RESEND_API_KEY=.' "$ae"; then
      preuve site_bascule_etat OK "après la BASCULE : base du serveur, AUTH_MODE=local avec ses secrets, images sur disque, ingestion par fws_ingestion"
    else preuve site_bascule_etat KO "base du serveur mais configuration incomplète ou mélangée (AUTH_MODE=${bmode:-absent}, STOCKAGE_IMAGES=${bsto:-absent})"; fi
  else
    if [ "$bmode" != "local" ] && [ "$bsto" != "disque" ] && [[ ! "$bing" =~ @172\.30\.21\. ]]; then
      preuve site_bascule_etat OK "avant la BASCULE : Supabase pour la base, l'authentification et les images"
    else preuve site_bascule_etat KO "base de Supabase mais éléments du serveur présents (AUTH_MODE=${bmode:-absent}, STOCKAGE_IMAGES=${bsto:-absent})"; fi
  fi
  if grep -q '^TELEGRAM_CHAT_ID=.' "$s/app-env" 2>/dev/null && docker exec "$web" printenv TELEGRAM_CHAT_ID >/dev/null 2>&1; then preuve site_telegram_chat_id OK "TELEGRAM_CHAT_ID présent dans app-env et dans le conteneur web (valeur non affichée)"; else preuve site_telegram_chat_id KO "TELEGRAM_CHAT_ID absent : la diffusion Telegram est refusée"; fi
  local web_etat; web_etat="$(docker inspect -f '{{.State.Running}}|{{.Config.User}}|{{.HostConfig.ReadonlyRootfs}}|{{.HostConfig.CapDrop}}|{{.HostConfig.SecurityOpt}}|{{.HostConfig.Memory}}' "$web" 2>/dev/null)"
  if grep -Eq "^true[|]nextjs[|]true[|].*ALL.*[|].*no-new-privileges.*[|][1-9][0-9]*$" <<<"$web_etat"; then preuve site_web_durci OK "non root (nextjs), système de fichiers en lecture seule, capacités retirées, no-new-privileges, mémoire plafonnée"
  else preuve site_web_durci KO "$web_etat"; fi
  curl -fsS --max-time 5 http://127.0.0.1:3000/api/sante 2>/dev/null | jq -e '.ok == true and .base == "ok"' >/dev/null 2>&1 && preuve site_web_sante OK "/api/sante : ok, base joignable" || preuve site_web_sante KO ""
  # DATA-3b : API d'ingestion. Interrupteur « off » (défaut) : routes fermées (404, sans rien authentifier) ; « on » : 401 sans signature.
  local ing_actif ing_code
  ing_actif="$(sed -n 's/^INGESTION_ACTIVE=//p' "$s/app-env" 2>/dev/null | tail -n1)"; ing_actif="${ing_actif:-off}"
  ing_code="$(curl -s --max-time 8 -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/api/v1/ingestion/runs/jour 2>/dev/null)"
  # clé de stockage des images (nom seulement, jamais la valeur) : l'API d'ingestion range les images avec SUPABASE_URL et SUPABASE_SECRET_KEY
  if grep -q '^SUPABASE_SECRET_KEY=.' "$s/app-env" 2>/dev/null && grep -q '^SUPABASE_URL=.' "$s/app-env" 2>/dev/null; then preuve site_cle_stockage_images OK "SUPABASE_URL et SUPABASE_SECRET_KEY présentes dans app-env (valeurs non lues)"; else preuve site_cle_stockage_images KO "SUPABASE_URL ou SUPABASE_SECRET_KEY absente de app-env"; fi
  if [ "$ing_actif" = "on" ]; then
    [ "$ing_code" = "401" ] && preuve site_ingestion_sans_signature_401 OK "INGESTION_ACTIVE=on : /api/v1/ingestion/runs/jour sans signature répond 401" || preuve site_ingestion_sans_signature_401 KO "INGESTION_ACTIVE=on, code $ing_code (401 attendu)"
  else
    [ "$ing_code" = "404" ] && preuve site_ingestion_fermee_404 OK "INGESTION_ACTIVE=$ing_actif : /api/v1/ingestion/runs/jour répond 404 (routes fermées)" || preuve site_ingestion_fermee_404 KO "INGESTION_ACTIVE=$ing_actif, code $ing_code (404 attendu)"
  fi
  local ecoute3000; ecoute3000="$(ss -tlnH 'sport = :3000' | awk '{print $4}' | sort -u)"
  [ "$ecoute3000" = "127.0.0.1:3000" ] && preuve site_web_port_local OK "port 3000 sur 127.0.0.1 seulement" || preuve site_web_port_local KO "écoutes : $ecoute3000"
  [ "$(docker inspect -f '{{.State.Running}}' "$caddy" 2>/dev/null)" = "true" ] && ss -tlnH 'sport = :443' | grep -q . && preuve site_caddy_443 OK "Caddy en service, 443 en écoute" || preuve site_caddy_443 KO ""
  verifier_caddy_version "$caddy"
  # sans certificat client Cloudflare, la négociation TLS (ou la première requête) est refusée : aucune réponse HTTP
  local corps
  corps="$(curl -sk --max-time 8 --resolve fidwastafid.com:443:127.0.0.1 https://fidwastafid.com/ 2>&1; echo "rc=$?")"
  if grep -qE 'rc=(35|56|52)$' <<<"$corps" && ! grep -qi '<html' <<<"$corps"; then preuve site_443_sans_certificat_client_refuse OK "443 sans certificat client Cloudflare : refusé ($(grep -o 'rc=[0-9]*' <<<"$corps"))"
  else preuve site_443_sans_certificat_client_refuse KO "$(tail -c 80 <<<"$corps")"; fi
  local code_admin; code_admin="$(curl -sk --max-time 8 -o /dev/null -w '%{http_code}' "https://$ip4:8443/admin" 2>/dev/null)"
  case "$code_admin" in 2??|3??|401|403) preuve site_admin_tailscale_8443 OK "https://adresse-tailscale:8443/admin répond $code_admin" ;; *) preuve site_admin_tailscale_8443 KO "code $code_admin" ;; esac
  [ ! -e /etc/fidwastafid/maintenance/actif ] && preuve site_maintenance_inactive OK "mode maintenance désactivé" || preuve site_maintenance_inactive KO "maintenance ACTIVE"
  systemctl is-enabled --quiet fws-deployer.timer && systemctl is-active --quiet fws-deployer.timer && preuve site_deployer_timer OK "déploiement toutes les 2 minutes" || preuve site_deployer_timer KO ""
  local image; image="$(grep -m1 '^WEB_IMAGE=' /var/lib/fidwastafid/image.env 2>/dev/null | cut -d= -f2-)"
  if [ -n "$image" ] && cosign verify --certificate-identity-regexp '^https://github\.com/Flakpak/fidwastafid/\.github/workflows/web-image\.yml@refs/heads/main$' --certificate-oidc-issuer https://token.actions.githubusercontent.com "$image" >/dev/null 2>&1; then preuve site_image_signee OK "cosign verify : image en service signée par le workflow de main"; else preuve site_image_signee KO "image non vérifiable"; fi
  # SEC-AUTO-1 : version de Caddy en service, série attendue, signature de l'image à nous (installée par fws-caddy-deployer)
  local caddy_ref caddy_img caddy_amorcage caddy_repod
  caddy_ref="$(grep -m1 '^CADDY_IMAGE=' /var/lib/fidwastafid/caddy-image.env 2>/dev/null | cut -d= -f2-)"
  caddy_img="$(docker inspect -f '{{.Image}}' "$caddy" 2>/dev/null)"
  if [ -z "$caddy_ref" ]; then
    # image à nous pas encore installée : le conteneur doit tourner sur l'image officielle d'amorçage, épinglée par condensat
    caddy_amorcage="$(sed -n 's/^CADDY_AMORCAGE=//p' /etc/fidwastafid/caddy-version.env 2>/dev/null)"
    caddy_repod="$(docker image inspect -f '{{join .RepoDigests " "}}' "$caddy_img" 2>/dev/null)"
    if [ -n "$caddy_amorcage" ] && [[ " $caddy_repod " == *"@${caddy_amorcage#*@}"* ]]; then
      preuve site_caddy_image_signee OK "image à nous pas encore installée par fws-caddy-deployer : image officielle d'amorçage ${caddy_amorcage%%@*} en service, condensat conforme"
    else
      preuve site_caddy_image_signee KO "ni image à nous installée, ni image d'amorçage conforme (condensats : ${caddy_repod:-aucun})"
    fi
  elif [ "$(docker image inspect -f '{{.Id}}' "$caddy_ref" 2>/dev/null)" != "$caddy_img" ]; then
    preuve site_caddy_image_signee KO "le conteneur Caddy ne tourne pas sur l'image notée ($caddy_ref)"
  elif cosign verify --certificate-identity-regexp '^https://github\.com/Flakpak/fidwastafid/\.github/workflows/caddy-image\.yml@refs/heads/main$' --certificate-oidc-issuer https://token.actions.githubusercontent.com "$caddy_ref" >/dev/null 2>&1; then
    preuve site_caddy_image_signee OK "cosign verify : image Caddy en service signée par le workflow caddy-image.yml de main"
  else preuve site_caddy_image_signee KO "image Caddy non vérifiable"; fi
  systemctl is-enabled --quiet fws-caddy-deployer.timer && systemctl is-active --quiet fws-caddy-deployer.timer && preuve site_caddy_deployer_timer OK "installation de Caddy : un passage toutes les 10 minutes" || preuve site_caddy_deployer_timer KO ""
  local fin; fin="$(openssl x509 -in "$s/origine-cert" -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [ -n "$fin" ] && [ "$(date -d "$fin" +%s)" -gt $(( $(date +%s) + 30*86400 )) ] && openssl x509 -in "$s/origine-cert" -noout -ext subjectAltName 2>/dev/null | grep -q 'fidwastafid.com'; then preuve site_certificat_origine OK "certificat d'origine pour fidwastafid.com, fin $fin"; else preuve site_certificat_origine KO ""; fi
  verifier_repertoire_cles
  local u
  verifier_sonde
  for u in fws-sante fws-derive fws-cloudflare fws-deployer fws-caddy-deployer fws-sonde-site; do
    if [ "$(systemctl show -p ProtectSystem --value "$u.service")" = "strict" ] && [ "$(systemctl show -p NoNewPrivileges --value "$u.service")" = "yes" ] && [ "$(systemctl show -p ProtectHome --value "$u.service")" != "no" ]; then preuve "site_unite_durcie_$u" OK "ProtectSystem=strict, NoNewPrivileges, ProtectHome"; else preuve "site_unite_durcie_$u" KO ""; fi
  done
}

# APRES-BASCULE-1 : la sonde du site a-t-elle son secret, tourne-t-elle, et avec quel résultat ? (chemins remplaçables en CI seulement)
verifier_sonde() {
  local s=/etc/fidwastafid/secrets etat=/var/lib/fidwastafid epoque resultat age
  if [ "${CI:-}" = "true" ] && [ -n "${FWS_VERIF_ESSAI:-}" ]; then s="$FWS_VERIF_ESSAI/secrets"; etat="$FWS_VERIF_ESSAI"; fi
  if [ ! -f "$etat/taches/active" ]; then preuve site_sonde OK "tâches non activées : sonde inactive (fws-taches activer)"; return; fi
  if [ ! -s "$s/hc-site" ]; then preuve site_sonde KO "secret hc-site ABSENT : la sonde ne fait rien, personne n'est prévenu si le site tombe"; return; fi
  read -r epoque resultat 2>/dev/null < "$etat/sonde/dernier" || true
  if ! [[ "${epoque:-}" =~ ^[0-9]+$ ]]; then preuve site_sonde KO "aucun passage enregistré (minuterie toutes les 5 minutes)"; return; fi
  age=$(($(date +%s) - epoque))
  if [ "$age" -gt 720 ]; then preuve site_sonde KO "dernier passage il y a $((age / 60)) min (12 au plus) ; résultat : $resultat"; return; fi
  case "$resultat" in
    'ok') preuve site_sonde OK "dernier passage il y a $age s : site conforme par Cloudflare, signal reçu par Healthchecks.io" ;;
    'maintenance') preuve site_sonde OK "dernier passage il y a $age s : maintenance de moins de 2 h, signal « maintenance » envoyé" ;;
    *) preuve site_sonde KO "dernier passage il y a $age s : $resultat (journalctl -t fws-sonde-site)" ;;
  esac
}

# --- Recette (REC-1) ------------------------------------------------------------------------------------
# requête SQL lue sur l'entrée standard (document ici) : aucun guillemet à échapper
requete() { local sql; sql="$(cat)"; psql_recette -c "$sql"; }
psql_recette() { docker exec -i fws-recette-postgres-1 sh -c 'export PGPASSWORD="$(cat /run/secrets/pg_super)"; exec psql -X -At -U postgres -d fidwastafid_recette "$@"' sh "$@"; }

verifier_recette() {
  local s=/etc/fidwastafid/secrets ip4 web=fws-recette-web-1 pg=fws-recette-postgres-1 ids
  ip4="$(tailscale ip -4 2>/dev/null | head -n1)"
  if [ ! -s /etc/fidwastafid/compose-recette.yml ]; then preuve recette_installee KO "compose-recette.yml absent"; return; fi
  [ "$(docker inspect -f '{{.State.Running}}' "$pg" 2>/dev/null)" = "true" ] && preuve recette_postgres_en_service OK "base de recette en service" || { preuve recette_postgres_en_service KO "base de recette arrêtée"; return; }
  # projet et réseaux distincts de la production
  if docker network inspect fws-recette_data fws-recette_app >/dev/null 2>&1 && [ "$(docker network inspect -f '{{.Internal}}' fws-recette_data 2>/dev/null)" = "true" ] \
     && [ "$(docker network inspect -f '{{.Internal}}' fws-recette_app 2>/dev/null)" = "false" ] && ! docker inspect -f '{{json .NetworkSettings.Networks}}' fws-web-1 2>/dev/null | grep -q 'fws-recette'; then
    preuve recette_reseaux_distincts OK "projet fws-recette, réseau data interne (sans Internet), aucun réseau commun avec la production"
  else preuve recette_reseaux_distincts KO ""; fi
  if docker inspect -f '{{json .NetworkSettings.Networks}}' "$pg" | jq -e 'keys == ["fws-recette_data"]' >/dev/null 2>&1; then preuve recette_postgres_reseau_data_seul OK "PostgreSQL de recette joignable depuis le seul réseau data"; else preuve recette_postgres_reseau_data_seul KO ""; fi
  local publies; publies="$(docker ps --filter label=com.docker.compose.project=fws-recette --format '{{.Ports}}' | grep -c -- '->' || true)"
  [ "$publies" -eq 0 ] && preuve recette_aucun_port_publie OK "aucun port publié par la recette" || preuve recette_aucun_port_publie KO "$publies conteneur(s) publient un port"
  local c ok=1 detail=""
  for c in "$pg" "$web"; do
    [ "$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null)" = "true" ] || continue
    local etat; etat="$(docker inspect -f '{{.HostConfig.Memory}}|{{.HostConfig.NanoCpus}}|{{.HostConfig.ReadonlyRootfs}}|{{.HostConfig.CapDrop}}|{{.HostConfig.SecurityOpt}}' "$c")"
    if ! grep -Eq '^[1-9][0-9]*[|][1-9][0-9]*[|]true[|].*ALL.*[|].*no-new-privileges' <<<"$etat"; then ok=0; detail="$detail $c"; fi
  done
  [ "$ok" -eq 1 ] && preuve recette_conteneurs_plafonnes_durcis OK "mémoire et CPU plafonnés, système de fichiers en lecture seule, capacités retirées" || preuve recette_conteneurs_plafonnes_durcis KO "$detail"
  local f modes=""
  for f in recette-pg-postgres recette-pg-web recette-pg-lecture recette-pg-migration recette-pg-ingestion recette-ingestion-cle recette-ingestion-jeton recette-env; do modes="$modes $(stat -c '%a:%U' "$s/$f" 2>/dev/null)"; done
  [ "$(tr ' ' '\n' <<<"$modes" | grep -vc '^600:root$')" -eq 1 ] && preuve recette_secrets_0600 OK "secrets de recette root 0600 (valeurs non lues)" || preuve recette_secrets_0600 KO "$modes"
  ids="$(grep -E '^(PG_IMAGE|WEB_IMAGE)=' /var/lib/fidwastafid/recette-images.env 2>/dev/null)"
  local pgimg webimg
  pgimg="$(sed -n 's/^PG_IMAGE=//p' <<<"$ids")"; webimg="$(sed -n 's/^WEB_IMAGE=//p' <<<"$ids")"
  if [ -n "$pgimg" ] && cosign verify --certificate-identity-regexp '^https://github\.com/Flakpak/fidwastafid/\.github/workflows/postgres-image\.yml@refs/heads/main$' --certificate-oidc-issuer https://token.actions.githubusercontent.com "$pgimg" >/dev/null 2>&1; then
    preuve recette_image_postgres_signee OK "cosign verify : image PostgreSQL signée par le workflow postgres-image.yml de main"; else preuve recette_image_postgres_signee KO "image non vérifiable"; fi
  if [ -n "$webimg" ] && cosign verify --certificate-identity-regexp '^https://github\.com/Flakpak/fidwastafid/\.github/workflows/recette-image\.yml@refs/heads/.+$' --certificate-oidc-issuer https://token.actions.githubusercontent.com "$webimg" >/dev/null 2>&1; then
    preuve recette_image_web_signee OK "cosign verify : image web de recette signée par le workflow recette-image.yml du dépôt"; else preuve recette_image_web_signee KO "image web de recette absente ou non vérifiable"; fi
  # accès : 8444 sur tailscale0 seulement (pare-feu) et sur l'adresse Tailscale seulement (écoute)
  local regles; regles="$(nft list chain inet fws input 2>/dev/null)"
  if [ "$(grep -c '8444' <<<"$regles")" -eq 1 ] && grep '8444' <<<"$regles" | grep -q 'iifname "tailscale0"'; then preuve recette_8444_pare_feu_tailscale OK "8444 accepté sur tailscale0 uniquement"; else preuve recette_8444_pare_feu_tailscale KO ""; fi
  local ecoutes; ecoutes="$(ss -tlnH 'sport = :8444' | awk '{print $4}' | sort -u | grep -v '^$' || true)"
  [ "$ecoutes" = "$ip4:8444" ] && preuve recette_8444_ecoute_tailscale OK "8444 écoute sur l'adresse Tailscale seulement" || preuve recette_8444_ecoute_tailscale KO "écoutes : $ecoutes"
  local corps; corps="$(curl -sk --max-time 10 "https://$ip4:8444/api/sante" 2>/dev/null)"
  if jq -e '.ok == true and .base == "ok"' >/dev/null 2>&1 <<<"$corps"; then preuve recette_8444_sante OK "https://adresse-tailscale:8444/api/sante : ok, commit $(jq -r '.commit' <<<"$corps" | cut -c1-12)"; else preuve recette_8444_sante KO "pas de réponse conforme"; fi
  # DATA-3b : API d'ingestion de la recette, même contrôle que la production selon l'interrupteur de recette-env
  local rec_actif rec_code
  rec_actif="$(sed -n 's/^INGESTION_ACTIVE=//p' "$s/recette-env" 2>/dev/null | tail -n1)"; rec_actif="${rec_actif:-off}"
  rec_code="$(curl -sk --max-time 10 -o /dev/null -w '%{http_code}' "https://$ip4:8444/api/v1/ingestion/runs/jour" 2>/dev/null)"
  if [ "$rec_actif" = "on" ]; then
    [ "$rec_code" = "401" ] && preuve recette_ingestion_sans_signature_401 OK "INGESTION_ACTIVE=on : /api/v1/ingestion/runs/jour sans signature répond 401" || preuve recette_ingestion_sans_signature_401 KO "code $rec_code (401 attendu)"
  else
    [ "$rec_code" = "404" ] && preuve recette_ingestion_fermee_404 OK "INGESTION_ACTIVE=$rec_actif : /api/v1/ingestion/runs/jour répond 404 (routes fermées)" || preuve recette_ingestion_fermee_404 KO "code $rec_code (404 attendu)"
  fi
  # base : rôles suffixés, seuls rôles hors suffixe = ceux exigés par les politiques RLS
  local hors; hors="$(requete 2>/dev/null <<'SQL'
select string_agg(rolname, ',' order by rolname) from pg_roles where rolname !~ '_recette$' and rolname !~ '^pg_' and rolname not in ('postgres','anon','authenticated','service_role','lecture_analytique')
SQL
)"
  [ -z "$hors" ] && [ "$(requete 2>/dev/null <<'SQL'
select count(*) from pg_roles where rolname like '%\_recette' and rolcanlogin
SQL
)" -ge 3 ] && preuve recette_roles_suffixes OK "rôles de connexion suffixés _recette ; anon, authenticated, service_role sans connexion" || preuve recette_roles_suffixes KO "rôles hors suffixe : $hors"
  [ "$(requete 2>/dev/null <<'SQL'
select count(*) from pg_roles where rolname in ('anon','authenticated','service_role','lecture_analytique') and rolcanlogin
SQL
)" = "0" ] && preuve recette_roles_supabase_sans_connexion OK "aucune connexion possible avec anon, authenticated, service_role" || preuve recette_roles_supabase_sans_connexion KO ""
  # anonymisation
  local emails vides pseudos
  emails="$(psql_recette -f - < /opt/fidwastafid/ops/vps/etc/recette-controle-emails.sql 2>/dev/null | awk -F'|' '$1 == "TOTAL" {print $2}')"
  [ "$emails" = "0" ] && preuve recette_aucun_email_reel OK "adresses e-mail hors @recette.invalid : 0" || preuve recette_aucun_email_reel KO "adresses hors @recette.invalid : ${emails:-inconnu}"
  vides="$(requete 2>/dev/null <<'SQL'
select (select count(*) from public.admins) + (select count(*) from public.journal_audit) + (select count(*) from public.rate_limits) + (select count(*) from public.declenchements)
SQL
)"
  [ "$vides" = "0" ] && preuve recette_tables_videes OK "admins, journal_audit, rate_limits, declenchements : 0 ligne" || preuve recette_tables_videes KO "lignes : ${vides:-inconnu}"
  pseudos="$(requete 2>/dev/null <<'SQL'
select count(*) from public.users where pseudo !~ '^membre-[0-9]+$'
SQL
)"
  [ "$pseudos" = "0" ] && preuve recette_pseudos_anonymises OK "tous les pseudos sont de la forme membre-<n>" || preuve recette_pseudos_anonymises KO "pseudos non anonymisés : ${pseudos:-inconnu}"
  [ "$(requete 2>/dev/null <<'SQL'
select count(*) from cron.job where active
SQL
)" = "0" ] && preuve recette_cron_desactive OK "aucune tâche pg_cron active" || preuve recette_cron_desactive KO ""
  # collecte et diffusions désactivées : aucune clé d'envoi ni de Supabase ; Resend seulement en authentification
  # locale (DATA-2a), et alors avec une liste fermée de destinataires
  if ! grep -qE '^(DISCORD|TELEGRAM|SUPABASE_(SECRET|PUBLISHABLE|ANON|SERVICE)|BRINGO|HEALTHCHECK)' "$s/recette-env" 2>/dev/null && grep -q '^TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA$' "$s/recette-env" 2>/dev/null \
     && { ! grep -q '^RESEND' "$s/recette-env" || grep -q '^AUTH_MODE=local$' "$s/recette-env"; }; then
    preuve recette_aucune_cle_externe OK "recette-env : aucune clé Supabase, Discord ni Telegram ; Turnstile de test de Cloudflare"
  else preuve recette_aucune_cle_externe KO "recette-env contient une clé externe ou Turnstile n'est pas celui de test"; fi
  if grep -q '^AUTH_MODE=local$' "$s/recette-env" 2>/dev/null; then
    if [ "$(stat -c '%a:%U' "$s/recette-better-auth" 2>/dev/null)" = "600:root" ] && [ "$(stat -c '%a:%U' "$s/resend-api-key" 2>/dev/null)" = "600:root" ] \
       && grep -qE '^AUTH_EMAILS_AUTORISES=.+' "$s/recette-env"; then
      preuve recette_auth_locale OK "AUTH_MODE=local, secrets root 0600 (valeurs non lues), destinataires en liste fermée"
    else preuve recette_auth_locale KO "secret Better Auth, clé Resend ou liste des destinataires manquant"; fi
  fi
}

ressources_recette() {
  echo "RESSOURCES|mémoire|$(free -m | awk '/^Mem:/ {printf "utilisée=%s Mo disponible=%s Mo total=%s Mo", $3, $7, $2}')"
  echo "RESSOURCES|disque|$(df -h / | awk 'NR == 2 {printf "utilisé=%s libre=%s total=%s (%s)", $3, $4, $2, $5}')"
  echo "RESSOURCES|recette|$(du -sh /srv/fidwastafid-recette 2>/dev/null | cut -f1) sous /srv/fidwastafid-recette"
  echo "RESSOURCES|charge|$(cut -d' ' -f1-3 /proc/loadavg) (4 CPU)"
  docker stats --no-stream --format 'RESSOURCES|conteneur|{{.Name}}|CPU {{.CPUPerc}}|mémoire {{.MemUsage}}' 2>/dev/null
}

# compare la recette et la production : code HTTP et contenu principal de chaque page
pages_recette() {
  local ip4 prod=http://127.0.0.1:3000 rec fiche expiree p c1 c2 t1 t2
  ip4="$(tailscale ip -4 2>/dev/null | head -n1)"; rec="https://$ip4:8444"
  fiche="$(requete 2>/dev/null <<'SQL'
select public_id from public.deals where statut = 'publie' order by id desc limit 1
SQL
)"
  expiree="$(requete 2>/dev/null <<'SQL'
select public_id from public.deals where statut = 'expire' order by id desc limit 1
SQL
)"
  echo "PAGES|identifiants|fiche=${fiche:-?}|expirée=${expiree:-?}"
  echo "PAGES|à fournir au contrôle : chemins listés par fws-verifier --recette-pages <chemin>..."
  for p in "$@"; do
    c1="$(curl -s -o /tmp/p1.$$ -w '%{http_code}' --max-time 20 -H 'Host: fidwastafid.com' "$prod$p")"
    c2="$(curl -sk -o /tmp/p2.$$ -w '%{http_code}' --max-time 20 "$rec$p")"
    # contenu principal : balise <main>, sinon corps entier, sans scripts, styles, nonces, identifiants de build ni attributs variables
    t1="$(sed -e ':a;N;$!ba;s/\n/ /g' /tmp/p1.$$ | sed -E 's/<script[^>]*>.*<\/script>//g; s/<style[^>]*>.*<\/style>//g; s/ (nonce|data-precedence|href="\/_next[^"]*"|src="\/_next[^"]*")[^ >]*//g; s/<[^>]+>/ /g; s/[[:space:]]+/ /g' | cut -c1-200000)"
    t2="$(sed -e ':a;N;$!ba;s/\n/ /g' /tmp/p2.$$ | sed -E 's/<script[^>]*>.*<\/script>//g; s/<style[^>]*>.*<\/style>//g; s/ (nonce|data-precedence|href="\/_next[^"]*"|src="\/_next[^"]*")[^ >]*//g; s/<[^>]+>/ /g; s/[[:space:]]+/ /g' | cut -c1-200000)"
    if [ "$c1" = "$c2" ] && [ "$t1" = "$t2" ]; then echo "PAGES|$p|production=$c1|recette=$c2|IDENTIQUE|octets=$(wc -c < /tmp/p1.$$)"
    elif [ "$c1" = "$c2" ]; then echo "PAGES|$p|production=$c1|recette=$c2|CONTENU DIFFERENT|texte production=${#t1} recette=${#t2}"
    else echo "PAGES|$p|production=$c1|recette=$c2|CODE DIFFERENT"; fi
  done
  rm -f /tmp/p1.$$ /tmp/p2.$$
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
  sortie="$(DATABASE_URL="$url" docker run --quiet --rm -e DATABASE_URL --pull missing postgres:17-alpine sh -c 'psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -tAc "select 1"' 2>&1)" && \
    [ "$sortie" = "1" ] && preuve base_connexion OK "SELECT 1 réussi (port $(sed -E 's#.*:([0-9]+)/[^/]*$#\1#' <<<"$url"))" \
    || preuve base_connexion KO "$(head -n1 <<<"$sortie" | sed -E 's/"[^"]*"/"…"/g; s/[A-Za-z0-9._-]+\.supabase\.[a-z]+/…/g' | cut -c1-120)"
}

# APRES-BASCULE-1 : toutes les minuteries attendues (liste de fws-sante-images, la même que fws-taches) activées ET actives
verifier_minuteries() {
  local t n=0 manquantes=""
  local -a TACHES_MINUTERIES=()
  # shellcheck source=/dev/null
  . "${FWS_SANTE_IMAGES:-/usr/local/sbin/fws-sante-images}"
  for t in "${TACHES_MINUTERIES[@]}"; do
    n=$((n + 1))
    systemctl is-enabled --quiet "$t.timer" 2>/dev/null && systemctl is-active --quiet "$t.timer" 2>/dev/null || manquantes="$manquantes $t"
  done
  if [ "$n" -gt 0 ] && [ -z "$manquantes" ]; then preuve base_minuteries_taches OK "$n minuteries activées et actives"
  else preuve base_minuteries_taches KO "sur $n, absentes ou arrêtées :${manquantes:- liste vide} (relancer fws-taches activer)"; fi
}

# --- DATA-4a : base de production du serveur et sauvegardes -----------------------------------
verifier_base() {
  # shellcheck source=/dev/null
  . /usr/local/sbin/fws-base-commun
  local img ip=172.30.21.10 sortie r
  img="$(image_base)"
  [ "$(docker inspect -f '{{.State.Health.Status}}' "$CONTENEUR_PG" 2>/dev/null)" = "healthy" ] \
    && preuve base_conteneur_sain OK "$CONTENEUR_PG en service" || { preuve base_conteneur_sain KO "absent ou en mauvaise santé"; /usr/local/sbin/fws-base image-etat; return; }
  # PG-RETOUR : aucun changement d'image laissé au milieu (image précédente et condensat refusé : affichés par fws-base etat, plus bas)
  [ ! -e "$ETAT/base-image-changement" ] && preuve base_changement_image OK "aucun changement d'image en suspens" \
    || preuve base_changement_image KO "changement d'image interrompu : relancer fws-appliquer --base demarrer"
  if [[ "$img" =~ @sha256:[0-9a-f]{64}$ ]] && cosign verify --certificate-identity-regexp "$IDENTITE_PG" --certificate-oidc-issuer "$EMETTEUR" "$img" >/dev/null 2>&1 \
     && [ "$(docker inspect -f '{{.Config.Image}}' "$CONTENEUR_PG")" = "$img" ]; then
    preuve base_image_signee OK "cosign verify : image en service signée par le workflow de main"
  else preuve base_image_signee KO "signature non vérifiée : $img"; fi
  [ "$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}} {{.HostConfig.Memory}} {{.HostConfig.RestartPolicy.Name}} {{json .HostConfig.CapDrop}}' "$CONTENEUR_PG")" = 'true 2147483648 unless-stopped ["ALL"]' ] \
    && preuve base_conteneur_durci OK "lecture seule, 2 Go, redémarrage automatique, capacités retirées" || preuve base_conteneur_durci KO ""
  [ -z "$(docker port "$CONTENEUR_PG")" ] && [ -z "$(ss -tlnH 'sport = :5432')" ] \
    && preuve base_aucun_port_publie OK "aucun port publié, rien en écoute sur 5432" || preuve base_aucun_port_publie KO ""
  [ "$(docker network inspect -f '{{.Internal}}' fws-data)" = "true" ] \
    && preuve base_reseau_data_interne OK "fws-data : réseau interne, sans Internet" || preuve base_reseau_data_interne KO ""
  if timeout 30 docker run --rm --network bridge --entrypoint pg_isready "$img" -h "$ip" -t 4 >/dev/null 2>&1; then
    preuve base_injoignable_hors_data KO "joignable depuis le réseau bridge"
  else preuve base_injoignable_hors_data OK "injoignable depuis un conteneur hors du réseau data"; fi
  essai() { # réseau utilisateur mot_de_passe
    PGPASSWORD="$3" timeout 30 docker run --rm --network "$1" -e PGPASSWORD -e PGCONNECT_TIMEOUT=5 --entrypoint psql "$img" \
      -h "$ip" -U "$2" -d "$BASE" -X -At -c 'select 1' 2>&1
  }
  sortie="$(essai host fws_web "$(cat "$SECRETS/base-pg-web")")"
  grep -q 'pg_hba.conf rejects' <<<"$sortie" && preuve base_hote_refuse OK "depuis l'hôte, bon mot de passe : refusé par pg_hba" || preuve base_hote_refuse KO "$(head -c 160 <<<"$sortie")"
  sortie="$(essai fws-data fws_web mauvais-mot-de-passe)"
  grep -q 'password authentication failed' <<<"$sortie" && preuve base_mot_de_passe_exige OK "mauvais mot de passe : refusé" || preuve base_mot_de_passe_exige KO ""
  sortie="$(essai fws-data postgres "$(cat "$SECRETS/base-pg-postgres")")"
  grep -q 'pg_hba.conf rejects' <<<"$sortie" && preuve base_superutilisateur_socket_seule OK "postgres par le réseau : refusé" || preuve base_superutilisateur_socket_seule KO ""
  for r in web ingestion migration sauvegarde lecture; do
    [ "$(essai fws-data "fws_$r" "$(cat "$SECRETS/base-pg-$r")")" = "1" ] \
      && preuve "base_connexion_fws_$r" OK "depuis le réseau data, scram" || preuve "base_connexion_fws_$r" KO ""
  done
  local roles definer taches actives
  local SQL_TACHES_ACTIVES="select coalesce(current_setting('fws.taches_actives', true), '')"
  roles=$(psqlb -At -c "select count(*) from pg_roles where (rolname = 'fws_proprietaire' and rolcanlogin) or (rolname = 'fws_taches' and exists (select 1 from pg_authid a where a.rolname = 'fws_taches' and a.rolpassword is not null)) or (rolname like 'fws\\_%' and rolsuper)")
  [ "$roles" = "0" ] \
    && preuve base_roles_sans_connexion OK "fws_proprietaire sans connexion, fws_taches sans mot de passe ; aucun rôle fws superutilisateur" || preuve base_roles_sans_connexion KO ""
  # options posées après la création de ces rôles : base-roles.sql doit les avoir remises au niveau sur un serveur déjà installé
  local SQL_ROLE_TACHES="select rolcanlogin and rolconnlimit = 5 from pg_roles where rolname = 'fws_taches'"
  local SQL_ROLE_PROPRIETAIRE="select rolbypassrls and not rolcanlogin from pg_roles where rolname = 'fws_proprietaire'"
  [ "$(psqlb -At -c "$SQL_ROLE_TACHES")" = "t" ] \
    && preuve base_role_fws_taches OK "LOGIN (exigé par pg_cron), 5 connexions au plus" || preuve base_role_fws_taches KO "LOGIN ou limite de 5 connexions absent : pg_cron refuserait les tâches"
  [ "$(psqlb -At -c "$SQL_ROLE_PROPRIETAIRE")" = "t" ] \
    && preuve base_role_fws_proprietaire OK "BYPASSRLS, sans connexion" || preuve base_role_fws_proprietaire KO "BYPASSRLS absent ou connexion possible : les contrôles ne verraient pas les tâches pg_cron"
  definer=$(psqlb -At -c "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.prosecdef and n.nspname in ('public','analytique','auth_app','http_prive') and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') or has_function_privilege('public', p.oid, 'execute'))")
  [ "$definer" = "0" ] \
    && preuve base_fonctions_definer OK "SECURITY DEFINER : search_path fixé, aucune exécutable par PUBLIC" || preuve base_fonctions_definer KO ""
  # DATA-4b : 0 tâche tant que fws-taches activer n'a pas été lancé ; ensuite exactement les 6 tâches internes
  taches=$(psqlb -At -c "select count(*) from cron.job where active")
  actives="$(psqlb -At -c "$SQL_TACHES_ACTIVES")"
  if [ "$actives" = "on" ]; then
    [ "$taches" = "6" ] && preuve base_taches_cron OK "tâches activées : 6 tâches internes pg_cron" || preuve base_taches_cron KO "$taches tâches au lieu de 6"
    verifier_minuteries
  else
    [ "$taches" = "0" ] && preuve base_aucune_tache_cron OK "tâches non activées : aucune tâche pg_cron (fws-taches activer)" || preuve base_aucune_tache_cron KO "$taches tâche(s) alors que les tâches ne sont pas activées"
  fi
  local attendues faites commit
  commit="$(cat "$OPS/COMMIT")"
  attendues="$(git -C "$ETAT/depot.git" ls-tree --name-only "$commit" packages/db/migrations/ packages/db/migrations-auth/ packages/db/migrations-serveur/ | grep -c '\.sql$')"
  faites=$(psqlb -At -c "select (select count(*) from schema_migrations) + (select count(*) from schema_migrations_auth) + (select count(*) from schema_migrations_serveur)")
  [ "$attendues" = "$faites" ] && preuve base_migrations OK "$faites migrations appliquées" || preuve base_migrations KO "$faites sur $attendues"
  for r in dump wal base; do
    systemctl is-active --quiet "fws-sauvegarde-$r.timer" && preuve "base_minuterie_$r" OK "active" || preuve "base_minuterie_$r" KO "inactive"
    [ -s "$SECRETS/hc-$r" ] && preuve "base_battement_$r" OK "adresse Healthchecks installée" || preuve "base_battement_$r" KO "adresse Healthchecks absente (K4)"
  done
  r="$(find /srv/fidwastafid/sauvegardes -type f ! -name '*.age' ! -name '*.sha256' ! -name MANIFESTE | wc -l)"
  [ "$r" = "0" ] && [ ! -e /run/fws-sauvegarde ] && [ ! -e /srv/fidwastafid/sauvegardes-travail ] \
    && preuve base_aucun_clair OK "dépôt : archives age, empreintes et manifeste seulement ; aucun dossier de travail" \
    || preuve base_aucun_clair KO "$r fichier(s) inattendu(s) ou dossier de travail présent"
  local avant
  avant=$(psqlb -At -c "select count(*) from pg_database where datname = 'fidwastafid_avant'")
  [ ! -e /run/fws-restauration ] && [ "$avant" = "0" ] \
    && preuve base_aucun_reste_restauration OK "aucune mémoire de travail ni base mise de côté (DATA-4r)" \
    || preuve base_aucun_reste_restauration KO "restauration interrompue : voir le DEX"
  for r in dump:420 base:11520; do
    local n="${r%%:*}" age="${r#*:}"
    [ -n "$(find "/srv/fidwastafid/sauvegardes/$n" -name '*.age' -mmin "-$age" 2>/dev/null)" ] \
      && preuve "base_archive_$n" OK "archive de moins de $((age / 60)) h" || preuve "base_archive_$n" KO "aucune archive récente"
  done
  ( cd /srv/fidwastafid/sauvegardes && [ -s MANIFESTE ] && sha256sum -c --quiet MANIFESTE >/dev/null 2>&1 ) \
    && preuve base_manifeste OK "$(wc -l < /srv/fidwastafid/sauvegardes/MANIFESTE) archive(s), empreintes conformes" || preuve base_manifeste KO "absent ou empreintes différentes"
  local ts; ts="$(tailscale ip -4 2>/dev/null | head -n1)"
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "http://$ts:8445/MANIFESTE")" = "200" ] \
    && [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 -X PUT "http://$ts:8445/essai")" = "405" ] \
    && preuve base_point_recuperation OK "8445 sur l'adresse Tailscale : lecture servie, écriture refusée" || preuve base_point_recuperation KO ""
  [ -z "$(ss -tlnH 'sport = :8445' | awk '{print $4}' | grep -v "^$ts:")" ] \
    && preuve base_point_tailscale_seul OK "8445 n'écoute que sur l'adresse Tailscale" || preuve base_point_tailscale_seul KO ""
  /usr/local/sbin/fws-base etat
  for r in dump wal base; do
    journalctl -u "fws-sauvegarde@$r.service" --since '-8 days' --no-pager -o cat 2>/dev/null \
      | grep -E 'déposé|restaur|ECHEC|AVERTISSEMENT|aucun segment' | tail -n 3 | sed "s/^/BASE|journal $r|/" | cut -c1-200
  done
}
requetes_nas() {
  docker logs --since 48h fws-caddy-1 2>&1 | grep '"http.log.access' \
    | jq -Rr 'fromjson? | select(.request.host | endswith(":8445")) | [(.ts | floor | todate), .request.remote_ip, .request.method, .request.uri, (.status | tostring)] | join(" ")' \
    | grep -v " $(tailscale ip -4 | head -n1) " | tail -n 40 | cut -c1-220
}

# SECRETS-1 : présence, droits (root 0600) et forme des secrets d'envoi. LECTURE SEULE : aucune valeur n'est affichée, ni son début,
# ni sa longueur ; seul le verdict sort. Le dossier et l'API GitHub ne sont remplaçables qu'en CI (essais), jamais sur le serveur.
DIR_SECRETS=/etc/fidwastafid/secrets
URL_GITHUB=https://api.github.com
CA_ESSAI=""
if [ "${CI:-}" = "true" ]; then
  DIR_SECRETS="${FWS_SECRETS_ESSAI:-$DIR_SECRETS}"
  URL_GITHUB="${FWS_GITHUB_API:-$URL_GITHUB}"
  CA_ESSAI="${FWS_CA_ESSAI:-}"
fi
secret_motif() { # nom → expression de forme attendue (première ligne du fichier)
  case "$1" in
    'github-dispatch') echo '^github_pat_[A-Za-z0-9_]+$' ;;
    'discord-alerte') echo '^https://(discord|discordapp)\.com/api/webhooks/[^[:space:]]+$' ;;
    'resend-api-key') echo '^re_[A-Za-z0-9_]+$' ;;
    'hc-site') echo '^https://hc-ping\.com/[A-Za-z0-9/_-]+$' ;;
    'depot-lecture') echo '^github_pat_[A-Za-z0-9_]{20,}$' ;;
    'images-lecture') echo '^ghp_[A-Za-z0-9]{20,}$' ;;
  esac
}
secret_forme() { # nom → étiquette de la forme attendue (publique, sans valeur)
  case "$1" in
    'github-dispatch') echo 'préfixe github_pat_' ;;
    'discord-alerte') echo 'adresse de webhook Discord' ;;
    'resend-api-key') echo 'préfixe re_' ;;
    'hc-site') echo 'adresse de signal Healthchecks.io' ;;
    'depot-lecture') echo 'préfixe github_pat_' ;;
    'images-lecture') echo 'préfixe ghp_' ;;
  esac
}
secret_forme_ok() { # nom → 0 si la première ligne a la forme attendue (rien n'est affiché)
  head -n1 "$DIR_SECRETS/$1" | tr -d '\r\n' | grep -Eq "$(secret_motif "$1")"
}
verifier_secrets() {
  local nom f droits detail ok
  for nom in github-dispatch discord-alerte resend-api-key hc-site depot-lecture images-lecture; do
    f="$DIR_SECRETS/$nom"; ok=1
    if [ ! -e "$f" ]; then preuve "secret_$nom" KO "absent"; continue; fi
    if [ ! -s "$f" ]; then preuve "secret_$nom" KO "présent mais vide"; continue; fi
    detail="présent"
    droits="$(stat -c '%a:%U' "$f")"
    if [ "$droits" = "600:root" ]; then detail="$detail ; root 0600"; else detail="$detail ; droits ${droits%%:*} propriétaire ${droits#*:} (attendu root 0600)"; ok=0; fi
    if secret_forme_ok "$nom"; then detail="$detail ; forme conforme ($(secret_forme "$nom"))"; else detail="$detail ; forme inattendue (attendu : $(secret_forme "$nom"))"; ok=0; fi
    [ "$ok" -eq 1 ] && preuve "secret_$nom" OK "$detail" || preuve "secret_$nom" KO "$detail"
  done
}
# Un seul GET en lecture (liste des workflows du dépôt) avec le jeton ; aucun POST, aucun dispatch. Le jeton passe par l'entrée
# standard de curl, jamais en argument. Un 200 prouve la lecture d'Actions ; la permission d'écriture (dispatch) n'est pas éprouvée.
verifier_secrets_github() {
  local jeton code corps etat
  if [ ! -s "$DIR_SECRETS/github-dispatch" ] || ! secret_forme_ok github-dispatch; then
    preuve github_workflows KO "aucun appel : jeton absent ou de forme inattendue"; return
  fi
  corps="$(mktemp)"
  jeton="$(head -n1 "$DIR_SECRETS/github-dispatch" | tr -d '\r\n')"
  code="$({ printf 'url = "%s/repos/Flakpak/fidwastafid/actions/workflows"\n' "$URL_GITHUB"
    [ -z "$CA_ESSAI" ] || printf 'cacert = "%s"\n' "$CA_ESSAI"
    printf 'header = "Authorization: Bearer %s"\nheader = "Accept: application/vnd.github+json"\n' "$jeton"
    printf 'header = "X-GitHub-Api-Version: 2022-11-28"\nheader = "User-Agent: fidwastafid-serveur"\n'
  } | curl -sS -o "$corps" -m 15 -w '%{http_code}' -K - 2>/dev/null || true)"
  unset jeton
  case "$code" in
    200)
      etat="$(jq -r '[.workflows[]? | select(.path == ".github/workflows/pipeline-quotidien.yml") | .state][0] // "absent"' "$corps" 2>/dev/null || echo illisible)"
      preuve github_workflows OK "GET liste des workflows : HTTP 200, permission Actions (lecture) accordée ; pipeline-quotidien.yml : $etat ; écriture non éprouvée (aucun POST)" ;;
    401) preuve github_workflows KO "GET liste des workflows : HTTP 401, jeton refusé (invalide, expiré ou révoqué)" ;;
    403|404) preuve github_workflows KO "GET liste des workflows : HTTP $code, permission Actions absente ou dépôt non accordé au jeton" ;;
    ''|000) preuve github_workflows KO "GET liste des workflows : aucune réponse (erreur réseau)" ;;
    *) preuve github_workflows KO "GET liste des workflows : HTTP $code" ;;
  esac
  rm -f "${corps:?}"
}

# PRIVE-1 : le dépôt et chaque image utilisée se lisent AVEC la clé ; se lisent-ils SANS clé ? Échéance et portée des clés.
# LECTURE SEULE : aucun téléchargement, aucun fichier écrit, aucune valeur affichée. Le dépôt est lu par « git ls-remote ».
verifier_acces_github() { # [public|prive]
  local attendu="${1:-}" etat image ref nom cle code fin portees reste maintenant config anciens utilise vus=""
  # shellcheck source=ops/vps/bin/fws-github-commun
  . /usr/local/sbin/fws-github-commun
  # lecture seule : aucun refus n'est noté ici, l'état de fws-sante n'est pas modifié
  github_refus() { echo "ACCES|$2"; }
  github_retabli() { :; }
  sans_cle() { # nom état
    case "$attendu|$2" in
      'public|ok'|'prive|refus') preuve "acces_$1_sans_cle" OK "sans clé : $([ "$2" = ok ] && echo lisible || echo refusé), attendu" ;;
      '|ok') echo "ACCES|$1 sans clé : lisible (public)" ;;
      '|refus') echo "ACCES|$1 sans clé : refusé (privé)" ;;
      *) preuve "acces_$1_sans_cle" KO "sans clé : $2 (attendu : ${attendu:-lisible ou refusé})" ;;
    esac
  }
  if ! github_cle_presente depot-lecture; then preuve acces_depot_avec_cle KO "clé depot-lecture absente"
  elif github_depot_lire ls-remote --exit-code "$GITHUB_URL_DEPOT" refs/heads/main >/dev/null 2>&1; then preuve acces_depot_avec_cle OK "main lue avec la clé"
  else preuve acces_depot_avec_cle KO "main non lue avec la clé (refusée, expirée ou GitHub injoignable)"; fi
  code="$(curl -s --proto '=https' -m 20 -o /dev/null -w '%{http_code}' "$GITHUB_URL_DEPOT/info/refs?service=git-upload-pack")"
  case "$code" in 200) etat=ok ;; 401|403|404) etat=refus ;; *) etat=reseau ;; esac
  sans_cle depot "$etat"

  # étiquettes suivies, puis images en service (par condensat)
  while read -r image ref; do
    [ -n "$ref" ] || continue
    case " $vus " in *" $image@$ref "*) continue ;; esac
    vus="$vus $image@$ref"
    nom="image_${image##*-}_$(cut -c1-15 <<<"${ref#sha256:}")"
    # anciens paquets (fidwastafid-*, publics) et nouveaux (fws-*, toujours privés) : ceux que le serveur n'utilise pas sont seulement décrits
    anciens=non; case "$image" in */fidwastafid-*) anciens=oui ;; *) nom="nouveau_$nom" ;; esac
    utilise=non; case "$anciens|$(github_paquets)" in 'oui|anciens'|'non|nouveaux') utilise=oui ;; esac
    if [ "$utilise" = non ]; then
      if github_cle_presente images-lecture; then echo "ACCES|$nom (paquet non utilisé par le serveur) avec la clé : $(github_image_etat avec "$image" "$ref")"; fi
    elif ! github_cle_presente images-lecture; then preuve "acces_${nom}_avec_cle" KO "clé images-lecture absente"
    else
      etat="$(github_image_etat avec "$image" "$ref")"
      [ "$etat" = ok ] && preuve "acces_${nom}_avec_cle" OK "manifeste lu avec la clé" || preuve "acces_${nom}_avec_cle" KO "avec la clé : $etat"
    fi
    etat="$(github_image_etat sans "$image" "$ref")"
    if [ "$anciens" = oui ] && [ "$utilise" = oui ]; then sans_cle "$nom" "$etat"
    elif [ "$anciens" = oui ]; then echo "ACCES|$nom (ancien paquet) sans clé : $etat"
    elif [ "$etat" = refus ]; then preuve "acces_${nom}_sans_cle" OK "sans clé : refusé, attendu (paquet privé)"
    else preuve "acces_${nom}_sans_cle" KO "sans clé : $etat (attendu : refusé, paquet privé)"; fi
  done < <(github_images_suivies anciens; github_images_suivies nouveaux
    sed -nE 's/^[A-Z]+_IMAGE=([^@]+)@(sha256:[0-9a-f]{64})$/\1 \2/p' /var/lib/fidwastafid/{image,caddy-image,base-image,recette-images}.env 2>/dev/null)

  config="$GITHUB_DOCKER/config.json"
  if github_cle_presente images-lecture; then
    [ "$(stat -c '%a:%U' "$config" 2>/dev/null)" = "600:root" ] && jq -e --arg r "$GITHUB_REGISTRE" '.auths[$r].auth | length > 0' "$config" >/dev/null 2>&1 \
      && preuve acces_connexion_docker OK "connexion à $GITHUB_REGISTRE écrite pour docker et cosign, root 0600" || preuve acces_connexion_docker KO "config.json absent, sans $GITHUB_REGISTRE ou droits autres que root 0600"
  fi
  for cle in depot-lecture images-lecture; do
    github_cle_presente "$cle" || continue
    IFS='|' read -r code fin portees <<<"$(github_cle_api "$cle")"
    if [ "$code" != 200 ]; then preuve "acces_cle_$cle" KO "API GitHub : HTTP $code"; continue; fi
    if [ "$cle" = images-lecture ]; then
      [ "$portees" = "read:packages" ] && preuve acces_portee_images OK "portée read:packages seule" || preuve acces_portee_images KO "portées : ${portees:-aucune} (attendu : read:packages seule)"
    fi
    if [ -z "$fin" ]; then echo "ACCES|$cle : GitHub ne donne aucune échéance"; continue; fi
    maintenant="$(date +%s)"; reste=$((fin - maintenant)); reste=$((reste / 86400))
    [ "$reste" -ge "$GITHUB_SEUIL_JOURS" ] && preuve "acces_echeance_$cle" OK "échéance le $(date -u -d "@$fin" +%d/%m/%Y) (dans $reste jours)" || preuve "acces_echeance_$cle" KO "échéance le $(date -u -d "@$fin" +%d/%m/%Y) (dans $reste jours)"
  done
}

logs_site() {
  local c f
  echo "== fichiers de secrets du site (taille, lignes BEGIN/END, retours chariot ; contenu non affiché)"
  for f in origine-cert origine-cle app-env; do
    printf '%s : %s octets, BEGIN=%s END=%s CR=%s inode=%s\n' "$f" "$(stat -c %s "/etc/fidwastafid/secrets/$f")" \
      "$(grep -c 'BEGIN' "/etc/fidwastafid/secrets/$f")" "$(grep -c 'END' "/etc/fidwastafid/secrets/$f")" \
      "$(tr -cd '\r' < "/etc/fidwastafid/secrets/$f" | wc -c)" "$(stat -c %i "/etc/fidwastafid/secrets/$f")"
  done
  head -n1 /etc/fidwastafid/secrets/origine-cert | cut -c1-40
  head -n1 /etc/fidwastafid/secrets/origine-cle | cut -c1-40
  for c in fws-web-1 fws-caddy-1; do
    echo "== $c ($(docker inspect -f '{{.State.Status}} redémarrages={{.RestartCount}}' "$c" 2>&1))"
    docker logs --tail 25 "$c" 2>&1 | cut -c1-220
  done
}

case "${1:-}" in
  --reseau-site)
    echo "== plages Cloudflare chargées : v4=$(nft list set inet fws cf4 | grep -o '/[0-9]*' | wc -l) v6=$(nft list set inet fws cf6 | grep -o '/[0-9]*' | wc -l)"
    echo "== connexions sur 443"; ss -tn 'sport = :443' | head -8
    echo "== Caddy (lignes avec erreur ou TLS)"; docker logs --tail 300 fws-caddy-1 2>&1 | grep -iE '"level":"(error|warn)"|handshake|client' | grep -v maxprocs | tail -15 | cut -c1-300
    exit 0 ;;
  --logs-site) logs_site; echo "== fws-deployer (journal)"; journalctl -u fws-deployer.service -t fws-deployer --no-pager -n 15 -o cat 2>&1 | cut -c1-220; exit 0 ;;
  --deployer) shift; /usr/bin/systemd-run --quiet --collect --wait --pipe -E HOME=/var/lib/fidwastafid/deployer-home -E DOCKER_CONFIG=/var/lib/fidwastafid/deployer-home/.docker /usr/local/sbin/fws-deployer "$@" 2>&1 | cut -c1-220; exit "${PIPESTATUS[0]}" ;;
  --sondes-demarrer) sondes_demarrer; exit $? ;;
  --sondes-arreter) sondes_arreter; exit $? ;;
  --lynis) verifier_lynis; exit "$ECHECS" ;;
  --derive-reference) exec /usr/local/sbin/fws-derive --reference ;;
  --derive) exec /usr/local/sbin/fws-derive ;;
  --site) verifier_site; exit "$ECHECS" ;;
  --repertoire-cles) verifier_repertoire_cles; exit "$ECHECS" ;;
  --caddy-version) shift; verifier_caddy_version "$@"; exit "$ECHECS" ;;
  --recette) verifier_recette; ressources_recette; echo "BILAN|échecs=$ECHECS"; exit "$ECHECS" ;;
  --recette-pages) shift; pages_recette "$@"; exit 0 ;;
  --audience-lancer) /usr/bin/systemctl start fws-audience.service; code=$?; /usr/bin/journalctl -u fws-audience.service --no-pager -n 12 -o cat 2>&1 | cut -c1-220; exit "$code" ;;
  --audience-jour) [[ "${2:-}" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "usage : --audience-jour AAAA-MM-JJ" >&2; exit 2; }; /usr/bin/systemd-run --quiet --collect --wait --pipe -p LoadCredential=cloudflare-analytics:/etc/fidwastafid/secrets/cloudflare-analytics -p LoadCredential=discord-infra:/etc/fidwastafid/secrets/discord-infra /usr/local/sbin/fws-audience --jour "$2" 2>&1 | cut -c1-220; exit "${PIPESTATUS[0]}" ;;
  --audience-sites) [[ "${2:-}" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "usage : --audience-sites AAAA-MM-JJ" >&2; exit 2; }; /usr/bin/systemd-run --quiet --collect --wait --pipe -p LoadCredential=cloudflare-analytics:/etc/fidwastafid/secrets/cloudflare-analytics -p LoadCredential=discord-infra:/etc/fidwastafid/secrets/discord-infra /usr/local/sbin/fws-audience --sites "$2" 2>&1 | cut -c1-220; exit "${PIPESTATUS[0]}" ;;
  --audience-echec) /usr/bin/systemd-run --quiet --collect --wait --pipe -p LoadCredential=cloudflare-analytics:/etc/fidwastafid/secrets/cloudflare-analytics -p LoadCredential=discord-infra:/etc/fidwastafid/secrets/discord-infra -E FWS_AUDIENCE_API=http://127.0.0.1:9/ /usr/local/sbin/fws-audience --jour "$(date -u -d yesterday +%F)" 2>&1 | cut -c1-220; exit "${PIPESTATUS[0]}" ;;
  --audience) verifier_audience; find /srv/fidwastafid/audience -name '*.json' 2>/dev/null | sort | tail -n 7 | while read -r f; do jq -c '{jour,visites,pages_vues}' "$f"; done; exit "$ECHECS" ;;
  --sante-test) exec /usr/local/sbin/fws-sante --test ;;
  --base-test) base_test; exit "$ECHECS" ;;
  --base) verifier_base; verifier_maj_auto; echo "BILAN|échecs=$ECHECS"; exit "$ECHECS" ;;
  --base-nas) requetes_nas; exit 0 ;;
  --acces-github)
    case "${2:-}" in ''|'public'|'prive') ;; *) echo "usage : --acces-github [public|prive]" >&2; exit 2 ;; esac
    verifier_acces_github "${2:-}"; echo "BILAN|échecs=$ECHECS"; exit "$ECHECS" ;;
  --secrets)
    verifier_secrets
    case "${2:-}" in
      '') ;;
      --github) verifier_secrets_github ;;
      *) echo "usage : --secrets [--github]" >&2; exit 2 ;;
    esac
    echo "BILAN|échecs=$ECHECS"; exit "$ECHECS" ;;
esac
verifier_acces
verifier_sudo
verifier_pare_feu
verifier_correctifs_journaux
verifier_docker
verifier_systeme
verifier_site
verifier_recette
verifier_base
verifier_audience
verifier_lynis
echo "BILAN|échecs=$ECHECS"
[ "$ECHECS" -eq 0 ]
