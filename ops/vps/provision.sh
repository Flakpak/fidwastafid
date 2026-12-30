#!/usr/bin/env bash
# provision.sh — socle du serveur Fidwastafid (Debian 13). Idempotent, sans secret.
#
# Lancé en root :
#   - par fws-appliquer (commit de main copié dans /opt/fidwastafid/ops) ;
#   - au premier passage, par l'utilisateur initial OVH (sudo sans mot de passe).
# Options :
#   --fonction <nom>     n'exécute qu'une fonction (ex. : socle_pare_feu)
#   --retirer-initial    supprime l'utilisateur initial OVH (étape 11, après contrôle)
set -euo pipefail

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ETC=/etc/fidwastafid
ETAT=/var/lib/fidwastafid
KAMEL_UTILISATEUR=kamel

journal() { printf '[%s] %s\n' "$(date -Is)" "$*"; logger -t fws-provision -- "$*" || true; }
echec() { journal "ECHEC : $*"; exit 1; }
# installe un fichier du dépôt : installer <mode> <source relative à ops/vps> <destination>
installer() { install -m "$1" -o root -g root "$OPS/$2" "$3"; }

# Verrou des paquets (OFFRES-1). Le 27/12/2026, apt-daily.service l'a pris au milieu d'une installation : apt-get échoue aussitôt.
# Attente avant toute étape, puis avant chaque apt-get : 10 minutes au plus POUR TOUTE L'INSTALLATION, puis échec clair.
VERROUS_APT="/var/lib/apt/lists/lock /var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/cache/apt/archives/lock"
VERROUS_PROC=/proc/locks
VERROU_MAX=600
VERROU_PAS=5
VERROU_ATTENDU=0
# qui tient un verrou, ou quelle mise à jour automatique est en cours ; vide si rien
paquets_occupes() {
  local unite etat fichier inode pid
  for unite in apt-daily.service apt-daily-upgrade.service; do
    etat="$(systemctl show -p ActiveState --value "$unite" 2>/dev/null || true)"
    case "$etat" in "active" | "activating" | "deactivating" | "reloading") echo "$unite"; return 0 ;; esac
  done
  for fichier in $VERROUS_APT; do
    [ -e "$fichier" ] || continue
    inode="$(stat -c %i "$fichier")"
    # /proc/locks : « 1: POSIX ADVISORY WRITE <pid> <majeur:mineur:inode> … » ; « -> » = en attente du verrou, pas détenteur.
    # Le même numéro d'inode peut exister sur un autre disque : le processus doit avoir CE fichier ouvert.
    while read -r pid; do
      if find "/proc/$pid/fd" -lname "$fichier" 2>/dev/null | grep -q .; then
        echo "$(cat "/proc/$pid/comm" 2>/dev/null || echo processus) (processus $pid, $fichier)"
        return 0
      fi
    done < <(awk -v i="$inode" '$2 != "->" { n = split($6, a, ":"); if (a[n] == i) print $5 }' "$VERROUS_PROC")
  done
}
attendre_paquets() {
  local qui
  while qui="$(paquets_occupes)"; [ -n "$qui" ]; do
    [ "$VERROU_ATTENDU" -lt "$VERROU_MAX" ] || echec "paquets : verrou toujours pris après $((VERROU_MAX / 60)) min par $qui. Rien n'est à réparer : relancer quand cette tâche est finie"
    [ $((VERROU_ATTENDU % 60)) -ne 0 ] || journal "paquets : verrou pris par $qui, attente ($((VERROU_ATTENDU / 60)) min sur $((VERROU_MAX / 60)))"
    sleep "$VERROU_PAS"
    VERROU_ATTENDU=$((VERROU_ATTENDU + VERROU_PAS))
  done
}
apt-get() { attendre_paquets; command apt-get "$@"; }
apt_installer() { DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "$@"; }

[ "$(id -u)" -eq 0 ] || echec "à lancer en root"

# --- 1. Paquets -------------------------------------------------------------
socle_paquets() {
  journal "paquets : mise à jour et installation minimale"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get -y -q -o Dpkg::Options::=--force-confold dist-upgrade
  apt_installer nftables unattended-upgrades needrestart apt-listchanges auditd audispd-plugins \
    chrony curl git age lynis debsecan jq ssh-audit ca-certificates gnupg sudo \
    acct sysstat libpam-tmpdir debsums apt-show-versions fail2ban libpam-passwdqc rkhunter
}

socle_fuseau() {
  journal "fuseau Europe/Paris (redémarrage automatique à 03:30 heure de Paris)"
  timedatectl set-timezone Europe/Paris
  systemctl enable --now chrony
}

# --- 2. Comptes, sudo, root --------------------------------------------------
socle_comptes() {
  journal "compte ${KAMEL_UTILISATEUR} sans mot de passe, clé SSH déclarée"
  if ! id "$KAMEL_UTILISATEUR" >/dev/null 2>&1; then
    adduser --disabled-password --gecos "" "$KAMEL_UTILISATEUR"
  fi
  passwd -l "$KAMEL_UTILISATEUR" >/dev/null
  # kamel n'appartient à aucun groupe d'administration (ni sudo, ni docker)
  for g in sudo docker adm wheel; do
    if getent group "$g" >/dev/null && id -nG "$KAMEL_UTILISATEUR" | tr ' ' '\n' | grep -qx "$g"; then
      gpasswd -d "$KAMEL_UTILISATEUR" "$g"
    fi
  done
  install -d -m 700 -o "$KAMEL_UTILISATEUR" -g "$KAMEL_UTILISATEUR" "/home/$KAMEL_UTILISATEUR/.ssh"
  install -m 600 -o "$KAMEL_UTILISATEUR" -g "$KAMEL_UTILISATEUR" \
    "$OPS/etc/authorized_keys.kamel" "/home/$KAMEL_UTILISATEUR/.ssh/authorized_keys"
  journal "root verrouillé"
  passwd -l root >/dev/null
}

socle_sudoers() {
  journal "sudoers : kamel limité à fws-appliquer et fws-verifier"
  local tmp
  tmp="$(mktemp)"
  install -m 0440 -o root -g root "$OPS/etc/sudoers-fws-kamel" "$tmp"
  visudo -cf "${tmp:?}" >/dev/null || { rm -f "${tmp:?}"; echec "sudoers invalide"; }
  install -m 0440 -o root -g root "$tmp" /etc/sudoers.d/fws-kamel
  rm -f "${tmp:?}"
  visudo -c >/dev/null || echec "sudoers global invalide"
}

socle_scripts() {
  journal "scripts d'administration (root 0755)"
  install -d -m 0755 -o root -g root /opt/fidwastafid "$ETAT" /usr/local/sbin
  chmod 0750 "$ETAT"
  # PRIVE-1 : bibliothèque lue par les scripts suivants, donc installée AVANT eux
  installer 0755 bin/fws-github-askpass /usr/local/sbin/fws-github-askpass
  installer 0644 bin/fws-github-commun /usr/local/sbin/fws-github-commun
  installer 0755 bin/fws-appliquer /usr/local/sbin/fws-appliquer
  installer 0755 bin/fws-verifier /usr/local/sbin/fws-verifier
  for f in fws-alerte fws-sante fws-derive fws-cloudflare-maj fws-deployer fws-maintenance fws-audience \
    fws-recette-commun fws-recette-charger fws-recette-deployer fws-recette-arreter fws-recette-admin \
    fws-base-commun fws-base-image fws-base fws-sauvegarde fws-base-restaurer fws-ingestion fws-taches fws-images fws-bascule fws-repetition fws-donnees fws-donnees-commun fws-caddy-deployer fws-sonde-site fws-paquets; do
    installer 0755 "bin/$f" "/usr/local/sbin/$f"
  done
}

# --- 3. Tailscale ------------------------------------------------------------
tailscale_connecte() {
  command -v tailscale >/dev/null 2>&1 && \
    [ "$(tailscale status --json 2>/dev/null | jq -r '.BackendState // empty')" = "Running" ]
}

socle_tailscale() {
  journal "Tailscale : dépôt officiel"
  install -d -m 0755 /usr/share/keyrings
  if [ ! -s /usr/share/keyrings/tailscale-archive-keyring.gpg ]; then
    curl -fsSL --max-time 60 https://pkgs.tailscale.com/stable/debian/trixie.noarmor.gpg \
      -o /usr/share/keyrings/tailscale-archive-keyring.gpg
  fi
  cat > /etc/apt/sources.list.d/tailscale.list <<'EOF'
deb [signed-by=/usr/share/keyrings/tailscale-archive-keyring.gpg] https://pkgs.tailscale.com/stable/debian trixie main
EOF
  apt-get update -q
  apt_installer tailscale
  systemctl enable --now tailscaled
  if tailscale_connecte; then
    journal "Tailscale déjà connecté"
    return 0
  fi
  journal "Tailscale : autorisation requise (lien dans ${ETAT}/tailscale-up.log)"
  : > "$ETAT/tailscale-up.log"
  timeout 1500 tailscale up --hostname=fws-app --ssh=false --accept-dns=false --accept-routes=false \
    >> "$ETAT/tailscale-up.log" 2>&1 || echec "tailscale up (autorisation non donnée dans les 25 minutes)"
  tailscale_connecte || echec "Tailscale non connecté"
}

# --- 4. SSH (appliqué en dernier) --------------------------------------------
socle_ssh() {
  tailscale_connecte || echec "Tailscale non connecté : sshd n'est pas modifié"
  local ip4 ip6
  ip4="$(tailscale ip -4 | head -n1)"
  ip6="$(tailscale ip -6 | head -n1 || true)"
  [ -n "$ip4" ] || echec "adresse Tailscale IPv4 introuvable"
  journal "SSH : AllowUsers kamel, clé seulement, écoute sur l'adresse Tailscale"
  install -m 0644 -o root -g root "$OPS/etc/sysctl-fws.conf" /etc/sysctl.d/90-fws.conf
  sysctl --system >/dev/null
  install -d -m 0755 /etc/systemd/system/ssh.service.d
  install -m 0644 -o root -g root "$OPS/systemd/ssh.service.d-fws.conf" /etc/systemd/system/ssh.service.d/fws.conf
  {
    cat "$OPS/etc/sshd-fws.conf"
    echo "ListenAddress $ip4"
    [ -z "$ip6" ] || echo "ListenAddress $ip6"
  } > /etc/ssh/sshd_config.d/10-fws.conf
  chmod 0644 /etc/ssh/sshd_config.d/10-fws.conf
  # le port public est retiré : seule l'adresse Tailscale est écoutée
  rm -f /etc/ssh/sshd_config.d/50-cloud-init.conf
  # clés d'hôte : ed25519 seulement
  rm -f /etc/ssh/ssh_host_rsa_key /etc/ssh/ssh_host_rsa_key.pub /etc/ssh/ssh_host_ecdsa_key /etc/ssh/ssh_host_ecdsa_key.pub
  if [ ! -s /etc/ssh/ssh_host_ed25519_key ]; then ssh-keygen -q -t ed25519 -N "" -f /etc/ssh/ssh_host_ed25519_key; fi
  sshd -t || echec "configuration sshd invalide : rien n'est redémarré"
  if systemctl is-enabled ssh.socket >/dev/null 2>&1 || systemctl is-active ssh.socket >/dev/null 2>&1; then
    systemctl disable --now ssh.socket
  fi
  systemctl daemon-reload
  systemctl enable ssh.service
  systemctl restart ssh.service
  sleep 2
  ss -tlnH 'sport = :22' | grep -q "$ip4" || echec "sshd n'écoute pas sur $ip4"
}

# --- 5. Pare-feu nftables ----------------------------------------------------
socle_pare_feu() {
  tailscale_connecte || echec "Tailscale non connecté : pare-feu non appliqué (le port 22 serait fermé)"
  journal "pare-feu : table inet fws (jamais de flush ruleset)"
  install -d -m 0755 -o root -g root "$ETC"
  # le service nftables d'origine commence par « flush ruleset » : il effacerait les règles de Docker
  systemctl disable --now nftables.service >/dev/null 2>&1 || true
  printf '# Géré par fidwastafid (ops/vps) : ne pas utiliser nftables.service (flush ruleset).\n# Les règles du serveur sont dans /etc/fidwastafid/nftables-fws.conf (unité fws-nftables).\n' > /etc/nftables.conf
  installer 0644 etc/nftables-fws.conf "$ETC/nftables-fws.conf"
  installer 0644 systemd/fws-nftables.service /etc/systemd/system/fws-nftables.service
  if [ ! -s "$ETC/cloudflare-sets.nft" ]; then
    printf '# plages Cloudflare : fichier vide jusqu au premier téléchargement réussi\n' > "$ETC/cloudflare-sets.nft"
  fi
  systemctl daemon-reload
  nft -c -f "$ETC/nftables-fws.conf" || echec "règles nftables invalides"
  systemctl enable fws-nftables.service
  systemctl restart fws-nftables.service
  # plages Cloudflare : téléchargement immédiat ; l'échec alerte mais ne bloque pas le socle
  /usr/local/sbin/fws-cloudflare-maj || journal "plages Cloudflare : mise à jour en échec (443 reste fermé)"
}

# --- 6. Correctifs automatiques ----------------------------------------------
socle_correctifs() {
  journal "correctifs : unattended-upgrades, needrestart, redémarrage 03:30"
  installer 0644 etc/apt-20auto-upgrades /etc/apt/apt.conf.d/20auto-upgrades
  installer 0644 etc/apt-52fws-unattended /etc/apt/apt.conf.d/52fws-unattended
  install -d -m 0755 /etc/needrestart/conf.d
  installer 0644 etc/needrestart-fws.conf /etc/needrestart/conf.d/90-fws.conf
  systemctl enable --now unattended-upgrades
  systemctl enable --now apt-daily.timer apt-daily-upgrade.timer
}

# --- 7. Journaux et audit ------------------------------------------------------
socle_journaux_audit() {
  journal "journald persistant (1 Go), auditd"
  install -d -m 2755 -o root -g systemd-journal /var/log/journal
  install -d -m 0755 /etc/systemd/journald.conf.d
  installer 0644 etc/journald-fws.conf /etc/systemd/journald.conf.d/fws.conf
  systemctl restart systemd-journald
  journalctl --flush || true
  install -d -m 0750 /etc/audit/rules.d
  installer 0640 etc/audit-fws.rules /etc/audit/rules.d/fws.rules
  # la règle -e 2 (verrouillage) n'est pas utilisée : modifiable sans redémarrage
  augenrules --load >/dev/null || true
  systemctl enable --now auditd
}

# --- 8. Docker -----------------------------------------------------------------
socle_docker() {
  journal "Docker Engine (dépôt officiel), démon durci"
  install -d -m 0755 /etc/apt/keyrings
  if [ ! -s /etc/apt/keyrings/docker.asc ]; then
    curl -fsSL --max-time 60 https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  fi
  local empreinte
  empreinte="$(gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc | awk -F: '/^fpr:/ {print $10; exit}')"
  [ "$empreinte" = "9DC858229FC7DD38854AE2D88D81803C0EBFCD88" ] || echec "empreinte de la clé Docker inattendue : $empreinte"
  chmod 0644 /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.list <<'EOF'
deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian trixie stable
EOF
  install -d -m 0755 /etc/docker
  installer 0644 etc/docker-daemon.json /etc/docker/daemon.json
  apt-get update -q
  apt_installer docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable docker
  # démon.json modifié : live-restore se recharge sans coupure
  if systemctl is-active docker >/dev/null 2>&1; then
    systemctl reload docker || systemctl restart docker
  else
    systemctl start docker
  fi
}

# --- 9. Arborescence --------------------------------------------------------------
socle_arborescence() {
  journal "arborescence /etc/fidwastafid, /srv/fidwastafid"
  install -d -m 0755 -o root -g root "$ETC" /opt/fidwastafid
  install -d -m 0700 -o root -g root "$ETC/secrets"
  for d in images cache sauvegardes audience; do
    install -d -m 0750 -o root -g root "/srv/fidwastafid/$d"
  done
  # données PostgreSQL et WAL : propriété de l'utilisateur du conteneur, ne jamais les re-propriétariser
  for d in postgres wal; do
    [ -d "/srv/fidwastafid/$d" ] || install -d -m 0700 -o root -g root "/srv/fidwastafid/$d"
  done
  install -d -m 0750 -o root -g root /srv/fidwastafid-recette
  install -d -m 0750 -o root -g root "$ETAT"
  if [ -s "$ETC/sauvegardes-age.pub" ]; then
    grep -q '^age1' "$ETC/sauvegardes-age.pub" || echec "sauvegardes-age.pub n'est pas une clé publique age"
    if grep -q 'AGE-SECRET-KEY' "$ETC/sauvegardes-age.pub"; then echec "clé privée age détectée sur le serveur"; fi
  else
    journal "AVERTISSEMENT : $ETC/sauvegardes-age.pub absent (à transmettre depuis le poste)"
  fi
}

# unités « user@UID » d'un compte supprimé (utilisateur initial) : état en échec sans objet
nettoyer_unites_orphelines() {
  local unite uid
  for unite in $(systemctl --failed --no-legend --plain | awk '{print $1}' | grep -E '^user(-runtime-dir)?@[0-9]+\.service$' || true); do
    uid="${unite#*@}"; uid="${uid%.service}"
    if ! getent passwd "$uid" >/dev/null; then systemctl reset-failed "$unite"; fi
  done
  # unités transitoires (systemd-run) restées en échec avant l'ajout de --collect : seules les unités run-pN-iN.service
  for unite in $(systemctl --failed --no-legend --plain | awk '{print $1}' | grep -E '^run-p[0-9]+-i[0-9]+\.service$' || true); do
    systemctl reset-failed "$unite"
  done
}

# --- 10. Supervision ---------------------------------------------------------------
socle_supervision() {
  nettoyer_unites_orphelines
  journal "supervision : santé 15 min, dérive hebdomadaire, plages Cloudflare hebdomadaires"
  for u in fws-sante fws-derive fws-cloudflare; do
    installer 0644 "systemd/$u.service" "/etc/systemd/system/$u.service"
    installer 0644 "systemd/$u.timer" "/etc/systemd/system/$u.timer"
  done
  journal "redémarrage 03:30 si nécessaire (REDEM-1)"
  installer 0755 bin/fws-redemarrer /usr/local/sbin/fws-redemarrer
  installer 0644 bin/fws-sante-memoire /usr/local/sbin/fws-sante-memoire
  journal "mises à jour automatiques : délai de 30 min sur apt-daily (MAJ-AUTO)"
  installer 0644 bin/fws-sante-apt /usr/local/sbin/fws-sante-apt
  installer 0644 bin/fws-sante-images /usr/local/sbin/fws-sante-images
  install -d -m 0755 /etc/systemd/system/apt-daily.service.d
  installer 0644 etc/apt-daily-delai.conf /etc/systemd/system/apt-daily.service.d/fws-delai.conf
  installer 0644 "systemd/fws-redemarrage.service" "/etc/systemd/system/fws-redemarrage.service"
  installer 0644 "systemd/fws-redemarrage.timer" "/etc/systemd/system/fws-redemarrage.timer"
  journal "historique d'audience quotidien (MESURE-1)"
  installer 0644 "systemd/fws-audience.service" "/etc/systemd/system/fws-audience.service"
  installer 0644 "systemd/fws-audience.timer" "/etc/systemd/system/fws-audience.timer"
  journal "tâches du serveur (DATA-4b) : unités installées, JAMAIS activées ici (fws-taches activer)"
  installer 0644 "systemd/fws-taches@.service" "/etc/systemd/system/fws-taches@.service"
  for u in pipeline controle resume purges espace securite surveillance; do
    installer 0644 "systemd/fws-taches-$u.timer" "/etc/systemd/system/fws-taches-$u.timer"
  done
  for u in purges-images purges-lignes; do
    installer 0644 "systemd/fws-$u.timer" "/etc/systemd/system/fws-$u.timer"
  done
  installer 0644 "systemd/fws-images-sauvegarde.service" "/etc/systemd/system/fws-images-sauvegarde.service"
  installer 0644 "systemd/fws-images-sauvegarde.timer" "/etc/systemd/system/fws-images-sauvegarde.timer"
  installer 0644 "systemd/fws-sonde-site.service" "/etc/systemd/system/fws-sonde-site.service"
  installer 0644 "systemd/fws-sonde-site.timer" "/etc/systemd/system/fws-sonde-site.timer"
  systemctl daemon-reload
  systemctl enable --now fws-sante.timer fws-derive.timer fws-cloudflare.timer fws-audience.timer fws-redemarrage.timer
}

# --- Réglages système (Lynis) ---------------------------------------------------------
# fixe une clé de /etc/login.defs (la remplace ou l'ajoute)
definir_login_defs() {
  if grep -qE "^#?[[:space:]]*$1[[:space:]]" /etc/login.defs; then
    sed -i -E "s|^#?[[:space:]]*$1[[:space:]].*|$1 $2|" /etc/login.defs
  else
    printf '%s %s\n' "$1" "$2" >> /etc/login.defs
  fi
}

socle_durcissement() {
  journal "durcissement système (sysctl, bannières, umask, modules)"
  installer 0644 etc/sysctl-fws.conf /etc/sysctl.d/90-fws.conf
  sysctl --system >/dev/null
  installer 0644 etc/modprobe-fws.conf /etc/modprobe.d/fws-durcissement.conf
  installer 0644 etc/issue-fws /etc/issue
  installer 0644 etc/issue-fws /etc/issue.net
  definir_login_defs UMASK 027
  definir_login_defs PASS_MAX_DAYS 365
  definir_login_defs PASS_MIN_DAYS 1
  definir_login_defs SHA_CRYPT_MIN_ROUNDS 100000
  definir_login_defs SHA_CRYPT_MAX_ROUNDS 100000
  [ -f /etc/fail2ban/jail.local ] || cp /etc/fail2ban/jail.conf /etc/fail2ban/jail.local
  installer 0644 etc/fail2ban-fws.conf /etc/fail2ban/jail.d/fws.conf
  systemctl enable --now fail2ban >/dev/null 2>&1 || true
  sed -i "s/^ENABLED=.*/ENABLED=\"true\"/" /etc/default/sysstat 2>/dev/null || true
  systemctl enable --now sysstat >/dev/null 2>&1 || true
  systemctl enable --now acct >/dev/null 2>&1 || true
  # paquets supprimés dont la configuration reste
  dpkg -l | awk '/^rc/ {print $2}' | xargs -r dpkg --purge
}

# --- 11. Fermeture : utilisateur initial OVH ------------------------------------------
retirer_utilisateur_initial() {
  local initial="${FWS_UTILISATEUR_INITIAL:-debian}"
  id "$KAMEL_UTILISATEUR" >/dev/null 2>&1 || echec "kamel absent : l'utilisateur initial est conservé"
  [ -s "/home/$KAMEL_UTILISATEUR/.ssh/authorized_keys" ] || echec "clé de kamel absente : l'utilisateur initial est conservé"
  journal "retrait de l'utilisateur initial $initial"
  rm -f /etc/ssh/sshd_config.d/90-initial.conf
  systemctl reload ssh.service
  pkill -KILL -u "$initial" 2>/dev/null || true
  if id "$initial" >/dev/null 2>&1; then
    userdel -r "$initial" || true
  fi
  nettoyer_unites_orphelines
  rm -f "/etc/sudoers.d/90-cloud-init-users" "/etc/sudoers.d/${initial:?}"
  install -d -m 0755 /etc/cloud/cloud.cfg.d
  # cloud-init ne doit pas recréer l'utilisateur ni réécrire les clés
  printf 'users: []\nssh_pwauth: false\n' > /etc/cloud/cloud.cfg.d/99-fws.cfg
  visudo -c >/dev/null || echec "sudoers invalide après retrait"
  journal "utilisateur initial retiré"
}

# --- 11. Site (SITE-1) : Compose de production, Caddy, déploiement signé ------------------------
COSIGN_VERSION=v3.1.6
COSIGN_SHA256=318a99ade4156a0c4113aa983b46c0a0830fa7896a096c63121ee47b610a94c6

site_cosign() {
  if [ "$(/usr/local/bin/cosign version 2>/dev/null | awk '/GitVersion/ {print $2}')" = "$COSIGN_VERSION" ]; then return 0; fi
  journal "cosign $COSIGN_VERSION (somme de contrôle figée dans le dépôt)"
  local tmp; tmp="$(mktemp)"
  curl -fsSL --max-time 120 "https://github.com/sigstore/cosign/releases/download/$COSIGN_VERSION/cosign-linux-amd64" -o "$tmp"
  if [ "$(sha256sum "${tmp:?}" | cut -d' ' -f1)" != "$COSIGN_SHA256" ]; then rm -f "${tmp:?}"; echec "somme de contrôle de cosign inattendue"; fi
  install -m 0755 -o root -g root "$tmp" /usr/local/bin/cosign
  rm -f "${tmp:?}"
}

site_fichiers() {
  journal "site : Compose, Caddy, maintenance, cache, unités de déploiement"
  install -d -m 0755 -o root -g root "$ETC/maintenance"
  install -d -m 0750 -o root -g root "$ETAT/deployer-home" "$ETAT/deployer-home/.docker"
  install -d -m 0750 -o 1001 -g 1001 /srv/fidwastafid/cache/web
  # DATA-4b : images de deals sur disque (propriété de l'utilisateur du conteneur web)
  install -d -m 0750 -o 1001 -g 1001 /srv/fidwastafid/images
  local ip4 dns tmp
  ip4="$(tailscale ip -4 2>/dev/null | head -n1)"
  [ -n "$ip4" ] || echec "adresse Tailscale introuvable (Caddy écoute l'administration dessus)"
  dns="$(tailscale status --json 2>/dev/null | jq -r '.Self.DNSName // empty' | sed 's/\.$//')"
  [ -n "$dns" ] || echec "nom Tailscale (MagicDNS) introuvable (Caddy sert la recette dessus)"
  tmp="$(mktemp)"
  sed -e "s/@@TAILSCALE_IP@@/$ip4/g" -e "s/@@TAILSCALE_DNS@@/$dns/g" "$OPS/etc/Caddyfile-fws" > "$tmp"
  # CADDY-2 : la configuration est validée avec l'image PRÉVUE avant d'installer le moindre fichier ; en cas d'échec,
  # rien n'est écrit dans /etc/fidwastafid et le Caddy en service n'est pas touché
  if ! site_valider_caddy "$OPS/etc/compose-fws.yml" "$tmp" "$OPS/etc/cloudflare-aop-ca.pem"; then
    rm -f "${tmp:?}"
    echec "configuration de Caddy invalide avec l'image prévue : rien n'est installé, le Caddy en service est inchangé"
  fi
  installer 0644 etc/compose-fws.yml "$ETC/compose.yml"
  installer 0644 etc/cloudflare-aop-ca.pem "$ETC/cloudflare-aop-ca.pem"
  install -m 0644 -o root -g root "$tmp" "$ETC/Caddyfile"
  rm -f "${tmp:?}"
  installer 0644 systemd/fws-deployer.service /etc/systemd/system/fws-deployer.service
  installer 0644 systemd/fws-deployer.timer /etc/systemd/system/fws-deployer.timer
  # SEC-AUTO-1 : version de Caddy (une seule définition), fenêtres interdites, installation automatique de Caddy
  installer 0644 ../caddy/version.env "$ETC/caddy-version.env"
  install -d -m 0755 -o root -g root /usr/local/lib
  installer 0755 ../securite/fenetres.sh /usr/local/lib/fws-fenetres
  installer 0644 systemd/fws-caddy-deployer.service /etc/systemd/system/fws-caddy-deployer.service
  installer 0644 systemd/fws-caddy-deployer.timer /etc/systemd/system/fws-caddy-deployer.timer
  systemctl daemon-reload
}

# CADDY-2 : « caddy validate » avec l'image prévue (celle du Compose à installer), dans un conteneur jetable, avec le
# Caddyfile et les certificats qui seront ceux du service, montés en lecture seule. Ne touche à rien d'installé.
#   site_valider_caddy [compose] [Caddyfile] [autorité Cloudflare]   (par défaut : les fichiers déjà installés)
site_valider_caddy() {
  local compose="${1:-$ETC/compose.yml}" caddyfile="${2:-$ETC/Caddyfile}" ca="${3:-$ETC/cloudflare-aop-ca.pem}" image
  if [ ! -s "$ETC/secrets/origine-cert" ] || [ ! -s "$ETC/secrets/origine-cle" ]; then
    journal "AVERTISSEMENT : certificat d'origine absent, Caddy non démarré : configuration non validée"
    return 0
  fi
  image="$(awk '/^  caddy:/ {dans=1; next} dans && /^  [a-z]/ {dans=0} dans && $1 == "image:" {print $2; exit}' "$compose")"
  # SEC-AUTO-1 : le Compose désigne l'étiquette locale fws-caddy:actuel. L'image prévue est celle qui porte cette étiquette ;
  # tant qu'elle n'existe pas (premier passage), c'est l'image officielle d'amorçage épinglée de ops/caddy/version.env.
  if [ "$image" = "fws-caddy:actuel" ]; then
    if docker image inspect fws-caddy:actuel >/dev/null 2>&1; then
      image="$(docker image inspect -f '{{.Id}}' fws-caddy:actuel)"
      [[ "$image" =~ ^sha256:[0-9a-f]{64}$ ]] || { journal "identifiant de fws-caddy:actuel illisible : '$image'"; return 1; }
    else
      image="$(sed -n 's/^CADDY_AMORCAGE=//p' "$OPS/../caddy/version.env")"
    fi
  fi
  [[ "$image" =~ ^caddy:[0-9]+\.[0-9]+\.[0-9]+-alpine@sha256:[0-9a-f]{64}$ || "$image" =~ ^sha256:[0-9a-f]{64}$ ]] || { journal "image Caddy non épinglée dans $compose : '$image'"; return 1; }
  journal "caddy : validation de la configuration avec $image"
  if [[ "$image" != sha256:* ]]; then
    docker pull --quiet "$image" >/dev/null || { journal "téléchargement de $image impossible"; return 1; }
  fi
  # mêmes montages, mêmes droits et même absence de variables d'environnement que le service (compose-fws.yml)
  docker run --rm --read-only --tmpfs /tmp --tmpfs /data --tmpfs /config --cap-drop ALL --cap-add NET_BIND_SERVICE \
    --security-opt no-new-privileges --network none \
    -v "$caddyfile:/etc/caddy/Caddyfile:ro" \
    -v "$ETC/secrets/origine-cert:/certs/origine.pem:ro" -v "$ETC/secrets/origine-cle:/certs/origine.key:ro" \
    -v "$ca:/certs/cloudflare-aop-ca.pem:ro" \
    -v "$ETC/maintenance:/maint:ro" -v /srv/fidwastafid/sauvegardes:/sauvegardes:ro \
    "$image" caddy validate --config /etc/caddy/Caddyfile >&2 || { journal "caddy validate a échoué avec $image"; return 1; }
  journal "caddy : configuration valide avec l'image prévue"
}

site_demarrer() {
  if [ ! -s "$ETC/secrets/origine-cert" ] || [ ! -s "$ETC/secrets/origine-cle" ]; then
    journal "AVERTISSEMENT : certificat d'origine absent, Caddy non démarré"
    return 0
  fi
  chmod 0600 "$ETC/secrets/origine-cert" "$ETC/secrets/origine-cle"
  # image en service : l'étiquette locale fws-caddy:actuel (déplacée ensuite par fws-caddy-deployer, jamais ici) ;
  # absente (premier passage) : image officielle épinglée par condensat dans ops/caddy/version.env
  if ! docker image inspect fws-caddy:actuel >/dev/null 2>&1; then
    amorcage="$(sed -n 's/^CADDY_AMORCAGE=//p' "$ETC/caddy-version.env")"
    [[ "$amorcage" =~ ^caddy:[0-9.]+-alpine@sha256:[0-9a-f]{64}$ ]] || echec "CADDY_AMORCAGE invalide dans caddy-version.env"
    docker pull -q "$amorcage" >/dev/null
    docker tag "$amorcage" fws-caddy:actuel
  fi
  local avant apres
  avant="$(docker compose -f "$ETC/compose.yml" ps -q caddy 2>/dev/null || true)"
  docker compose -f "$ETC/compose.yml" up -d --no-deps caddy
  apres="$(docker compose -f "$ETC/compose.yml" ps -q caddy)"
  # La configuration a été validée avant l'installation (site_valider_caddy). Le fichier de configuration n'est lu qu'au
  # démarrage : un conteneur que « up » n'a pas recréé (même image, même Compose) est redémarré ; un conteneur recréé
  # vient de démarrer avec la nouvelle configuration, sans second redémarrage (une seule coupure).
  if [ -n "$avant" ] && [ "$avant" = "$apres" ]; then
    docker compose -f "$ETC/compose.yml" restart caddy
  fi
  if [ -s "$ETC/secrets/app-env" ]; then
    systemctl enable --now fws-deployer.timer
    systemctl enable --now fws-caddy-deployer.timer
  else
    journal "AVERTISSEMENT : app-env absent, déploiement automatique non activé"
  fi
}

site() {
  site_cosign
  site_fichiers
  site_demarrer
}

# --- 12. Recette (REC-1) : pile séparée, jamais démarrée ici (fws-appliquer --recette-charger la crée) ----
recette() {
  journal "recette : dossiers, Compose, état"
  install -d -m 0750 -o root -g root /srv/fidwastafid-recette
  # données PostgreSQL : propriété de l'utilisateur du conteneur une fois la base initialisée, ne jamais les re-propriétariser
  [ -d /srv/fidwastafid-recette/postgres ] || install -d -m 0700 -o root -g root /srv/fidwastafid-recette/postgres
  install -d -m 0750 -o 1001 -g 1001 /srv/fidwastafid-recette/cache/web
  install -d -m 0750 -o root -g root "$ETAT/recette"
  installer 0644 etc/compose-recette.yml "$ETC/compose-recette.yml"
}

# --- 13. Base de production et sauvegardes (DATA-4a) ------------------------------------------
# age : la clé publique des sauvegardes est post-quantique (age1pq1…), illisible par l'age 1.2 de Debian 13
AGE_VERSION=v1.4.0
AGE_SHA256=63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd

base_age() {
  if [ "$(/usr/local/bin/age --version 2>/dev/null)" = "$AGE_VERSION" ]; then return 0; fi
  journal "age $AGE_VERSION (somme de contrôle figée dans le dépôt)"
  local tmp; tmp="$(mktemp -d)"
  curl -fsSL --max-time 120 "https://github.com/FiloSottile/age/releases/download/$AGE_VERSION/age-$AGE_VERSION-linux-amd64.tar.gz" -o "$tmp/age.tar.gz"
  if [ "$(sha256sum "$tmp/age.tar.gz" | cut -d' ' -f1)" != "$AGE_SHA256" ]; then rm -rf "${tmp:?}"; echec "somme de contrôle de age inattendue"; fi
  tar -xzf "$tmp/age.tar.gz" -C "$tmp"
  install -m 0755 -o root -g root "$tmp/age/age" /usr/local/bin/age
  rm -rf "${tmp:?}"
}

# PG-RETOUR : une base en échec n'empêche ni les minuteries des sauvegardes ni socle_ssh d'être installées ; l'échec est rendu à la fin
BASE_EN_ECHEC=non
base() {
  base_age
  journal "base de production : Compose, droits, démarrage, minuteries des sauvegardes"
  installer 0644 etc/compose-base.yml "$ETC/compose-base.yml"
  # 0644 : lu par l'utilisateur du conteneur ; aucun secret
  installer 0644 etc/pg_hba-base.conf "$ETC/pg_hba-base.conf"
  /usr/local/sbin/fws-base demarrer || { BASE_EN_ECHEC=oui; journal "ECHEC de la base : la suite de l'installation continue"; }
  installer 0644 "systemd/fws-sauvegarde@.service" "/etc/systemd/system/fws-sauvegarde@.service"
  local n
  for n in dump wal base; do
    installer 0644 "systemd/fws-sauvegarde-$n.timer" "/etc/systemd/system/fws-sauvegarde-$n.timer"
  done
  systemctl daemon-reload
  systemctl enable --now fws-sauvegarde-dump.timer fws-sauvegarde-wal.timer fws-sauvegarde-base.timer
}

# --- Orchestration -----------------------------------------------------------------------
tout() {
  attendre_paquets   # avant toute autre étape : en cas d'échec ici, rien n'a été changé
  socle_paquets
  socle_fuseau
  socle_comptes
  socle_sudoers
  socle_scripts
  socle_tailscale
  socle_journaux_audit
  socle_docker
  socle_arborescence
  socle_correctifs
  socle_durcissement
  socle_supervision
  socle_pare_feu
  site
  recette
  base
  socle_ssh        # en dernier : l'accès par Tailscale doit être vérifié avant de fermer la session courante
  [ "$BASE_EN_ECHEC" = oui ] || journal "provisionnement terminé"
}

case "${1:-}" in
  "") tout ;;
  --fonction)
    fonction="${2:-}"
    case "$fonction" in
      socle_*|site|site_*|recette|recette_*|base|base_*) "$fonction" "${@:3}" ;;
      *) echec "fonction inconnue : $fonction" ;;
    esac ;;
  --retirer-initial) retirer_utilisateur_initial ;;
  *) echec "option inconnue : $1" ;;
esac
[ "$BASE_EN_ECHEC" = non ] || echec "base de production : voir le message ci-dessus ; tout le reste est installé"
