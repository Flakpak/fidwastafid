#!/usr/bin/env bash
# caddy-empreinte-test.sh — essai CADDY-4 sur une machine jetable : vrais fws-appliquer, provision.sh et fws-caddy-deployer, vrai
# Docker, vrais conteneurs. Départ : les scripts de main avant CADDY-4, image officielle en service, aucune empreinte, comme sur le serveur.
#   1. l'ancien déployeur refuse notre image et la note comme échouée ;
#   2. première installation : Caddy redémarre une fois, l'empreinte est notée ; deux passages sans changement : aucun redémarrage ;
#   3. un changement de chaque élément suivi, une empreinte absente ou douteuse, un conteneur arrêté : un seul démarrage à chaque fois ;
#   4. le nouveau déployeur accepte notre image, même déjà notée comme échouée ; le fws-appliquer suivant ne redémarre pas Caddy ;
#   5. configuration invalide, clé abîmée, image qui ne s'exécute pas : refusées, Caddy en service intact, raison dite, aucune clé affichée ;
#   6. image dont le 443 ne répond pas : retour automatique à la précédente ;
#   7. image qui répond, puis s'arrête au bout de 8 s, en boucle : refusée, retour automatique à la précédente.
# Simulés : Tailscale (127.0.0.1), GitHub (dépôt local), la signature et le téléchargement (image déjà sur la machine), Discord, l'heure.
# provision.sh est limité à ses scripts et au site : le reste demande un vrai serveur.
# Détruit /etc/fidwastafid et /var/lib/fidwastafid : réservé à une machine jetable (variable CI exigée).
#   usage : sudo env CI=true bash ops/vps/ci/caddy-empreinte-test.sh [image à nous]   (défaut : l'image officielle, avec la capacité de la nôtre)
set -euo pipefail
[ "${CI:-}" = "true" ] || { echo "réservé à une machine jetable (CI=true)" >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { echo "à lancer en root" >&2; exit 2; }
[ ! -s /etc/fidwastafid/secrets/app-env ] && [ ! -e /usr/bin/tailscale ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
DEPART=a0a94659423edf0a01f7db3bfb623af30ee91b42   # main du 23/12/2026
ETC=/etc/fidwastafid; ETAT=/var/lib/fidwastafid; EMPREINTE=$ETAT/caddy-empreinte
OFFICIELLE="$(bash "$RACINE/ops/vps/ci/caddy-image.sh")"
T="$(mktemp -d)"; TRAVAIL="$T/travail"; KO=0
ok() { echo "  ok  - $*"; }
ko() { echo "KO    - $*"; KO=$((KO + 1)); echo "--- fin de la dernière sortie"; tail -n 15 "$T/sortie" 2>/dev/null || true; echo "---"; }
verif() { local d="$1"; shift; if "$@"; then ok "$d"; else ko "$d"; fi; }
PORTS='( sport = :443 or sport = :8443 or sport = :8444 or sport = :8445 or dport = :443 or dport = :8443 or dport = :8444 or dport = :8445 )'
releve_machine() { # ne corrige rien, n'arrête aucun programme
  set +e
  echo "-- $(date -u '+%H:%M:%S.%3N') UTC ; charge $(cut -d' ' -f1-3 /proc/loadavg)"
  echo "-- ports 443, 8443, 8444, 8445 : à l'écoute (ss -ltnp)"; ss -Hltnp "$PORTS"
  echo "-- mêmes ports : toutes les connexions (ss -tanp), nombre par état puis 40 premières"
  ss -Htanp "$PORTS" | awk '{print $1}' | sort | uniq -c; ss -Htanp "$PORTS" | head -n 40
  echo "-- docker ps -a"; docker ps -a --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Command}}'
  if docker inspect fws-caddy-1 >/dev/null 2>&1; then
    echo "-- état de fws-caddy-1 (dont ExitCode)"; docker inspect -f 'redémarrages={{.RestartCount}} {{json .State}}' fws-caddy-1
    echo "-- openssl s_client, une fois : messages seulement"
    timeout 5 openssl s_client -connect 127.0.0.1:443 -servername fidwastafid.com </dev/null 2>&1 | grep -aiE 'connect|errno|error|alert|^subject=' | head -n 10
    echo "-- docker logs --timestamps fws-caddy-1 (40 dernières lignes)"; docker logs --timestamps --tail 40 fws-caddy-1 2>&1 | cut -c1-400
  fi
}
diagnostic() { # titre ; rien n'est affiché si une ligne de la clé d'essai s'y trouve
  (releve_machine) > "$T/diagnostic" 2>&1 || true
  grep -vE '^-|^$' "$cle" > "$T/lignes-cle-diag" 2>/dev/null || true
  if [ ! -s "$T/lignes-cle-diag" ] || grep -qaF -f "$T/lignes-cle-diag" "$T/diagnostic" || grep -qa 'PRIVATE KEY' "$T/diagnostic"; then
    KO=$((KO + 1)); echo "KO    - diagnostic « $1 » non affiché : il contient une clé, ou la clé d'essai est illisible"; return 0
  fi
  echo "===== DIAGNOSTIC : $1"; cat "$T/diagnostic"; echo "===== FIN DU DIAGNOSTIC"
}
nettoyer() {
  docker compose -f "$ETC/compose.yml" down --remove-orphans >/dev/null 2>&1 || true
  docker network rm fws-data >/dev/null 2>&1 || true
  rm -f /usr/bin/tailscale; rm -rf "${T:?}"
}
trap nettoyer EXIT

# --- machine ------------------------------------------------------------------------------------------------------------
rm -rf "${ETAT:?}"; mkdir -p "$ETC/secrets" "$ETC/maintenance" "$ETAT" /srv/fidwastafid/sauvegardes "$T/faux"
: > "$ETC/secrets/app-env"   # lu par le Compose (service web, non démarré ici) ; vide : aucune minuterie n'est activée
cle="$ETC/secrets/origine-cle"; cert="$ETC/secrets/origine-cert"
certifier() { # certificat pour la clé en place
  openssl req -x509 -key "$cle" -out "$cert" -days 2 -subj "/CN=fidwastafid.com" -addext "subjectAltName=DNS:fidwastafid.com,DNS:www.fidwastafid.com" 2>/dev/null
  chmod 0600 "$cle" "$cert"
}
openssl genrsa -out "$cle" 2048 2>/dev/null; certifier
docker network create fws-data >/dev/null 2>&1 || true
docker rm -f fws-caddy-1 >/dev/null 2>&1 || true
docker rmi -f fws-caddy:actuel fws-caddy:precedent >/dev/null 2>&1 || true
printf '#!/bin/sh\ncase "$1" in\n  ip) echo 127.0.0.1 ;;\n  status) echo %s ;;\nesac\n' "'{\"Self\":{\"DNSName\":\"localhost.\"}}'" > /usr/bin/tailscale
chmod +x /usr/bin/tailscale
docker pull -q "$OFFICIELLE" >/dev/null
deriver() { printf 'FROM %s\n%s\n' "$2" "$3" | docker build -q -t "fws-essai:$1" - >/dev/null; }   # nom base instruction
if [ -n "${1:-}" ]; then docker tag "$1" fws-essai:notre; else deriver notre "$OFFICIELLE" 'RUN setcap cap_net_bind_service=+ep /usr/bin/caddy'; fi   # comme la nôtre : refusée sans NET_BIND_SERVICE
deriver suivante fws-essai:notre 'LABEL essai=suivante'
deriver vide fws-essai:notre 'RUN rm /usr/bin/caddy'
deriver muette fws-essai:notre 'CMD ["sh", "-c", "trap \"exit 0\" TERM; sleep 600 & wait"]'
deriver fugace fws-essai:notre 'CMD ["sh", "-c", "caddy run --config /etc/caddy/Caddyfile --adapter caddyfile & p=$!; trap \"kill $p; exit 0\" TERM; sleep 8 & wait $!; kill $p; wait $p; exit 1"]'

# dépôt : le main de départ, puis la version essayée ; la bibliothèque de fws-appliquer lit la configuration locale de depot.git
export GIT_AUTHOR_NAME=essai GIT_AUTHOR_EMAIL=essai@example.test GIT_COMMITTER_NAME=essai GIT_COMMITTER_EMAIL=essai@example.test
git config --global --add safe.directory '*'
git init -q --bare "$T/github.git"; git init -q -b main "$TRAVAIL"; git init -q --bare "$ETAT/depot.git"
git -C "$ETAT/depot.git" config "url.file://$T/github.git.insteadOf" https://github.com/Flakpak/fidwastafid.git
reduire() { # provision.sh limité à ses scripts et au site
  awk '/^tout\(\) \{/ {print "tout() { socle_scripts; site_fichiers; site_demarrer; }"; saut=1; next} saut && /^}/ {saut=0; next} !saut' \
    "$TRAVAIL/ops/vps/provision.sh" > "$T/provision" && cat "$T/provision" > "$TRAVAIL/ops/vps/provision.sh"
}
appliquer() { # le contenu de $TRAVAIL devient main, puis fws-appliquer
  git -C "$TRAVAIL" add -A && git -C "$TRAVAIL" commit -q --allow-empty -m essai && git -C "$TRAVAIL" push -q "$T/github.git" main
  local rc=0
  /usr/local/sbin/fws-appliquer "$(git -C "$TRAVAIL" rev-parse HEAD)" > "$T/sortie" 2>&1 || rc=$?
  cat "$T/sortie" >> "$T/tout"; return "$rc"
}
heure() { docker inspect -f '{{.Id}} {{.State.StartedAt}}' fws-caddy-1; }
image_en_service() { docker inspect -f '{{.Image}}' fws-caddy-1; }
id_de() { docker image inspect -f '{{.Id}}' "$1"; }
# démarrages du conteneur du service caddy (jamais les conteneurs jetables de validation, sans étiquette de Compose)
demarrages() { docker events --since "$1" --until "$(date +%s.%N)" --filter label=com.docker.compose.service=caddy --filter event=start --format x | wc -l; }
certificat_recu() { # même contrôle que fws-caddy-deployer (le code de s_client ne dit rien de la santé)
  local certificat
  certificat="$(openssl s_client -connect 127.0.0.1:443 -servername fidwastafid.com </dev/null 2>/dev/null || true)"
  [ -n "$certificat" ] && [[ "$(openssl x509 -noout -subject <<<"$certificat" 2>/dev/null)" == *fidwastafid.com* ]]
}
repond() { # le 443 présente le certificat d'origine
  local n
  for n in $(seq 1 60); do
    if certificat_recu; then
      [ "$n" -eq 1 ] || echo "  (443 : réponse à l'essai $n)"
      return 0
    fi
    sleep 0.25
  done
  diagnostic "le 443 ne répond pas"
  return 1
}
passage() { # description, démarrages attendus, texte attendu dans le journal
  local t0 n avant; t0="$(date +%s.%N)"; avant="$(heure)"
  if ! appliquer; then ko "$1 : fws-appliquer en erreur"; return; fi
  n="$(demarrages "$t0")"
  if [ "$n" != "$2" ] || ! grep -q "$3" "$T/sortie"; then ko "$1 : $n démarrage(s) au lieu de $2, ou « $3 » absent du journal"; return; fi
  if [ "$2" = 0 ] && [ "$(heure)" != "$avant" ]; then ko "$1 : heure de démarrage changée"; return; fi
  if ! repond; then ko "$1 : le 443 ne répond pas"; return; fi
  ok "$1 : $n démarrage ; journal : $(sed -n 's/.*caddy : //p' "$T/sortie" | tail -n 1)"
}

# --- déployeur : signature, téléchargement, fenêtres et Discord simulés ; docker, openssl et Compose réels ----------------------
cat > "$T/faux/cosign" <<'SH'
#!/bin/sh
printf '[{"critical":{"image":{"docker-manifest-digest":"%s"}}}]\n' "$ESSAI_CONDENSAT"
SH
cat > "$T/faux/docker" <<'SH'
#!/bin/bash
[ "$1" != pull ] || exit 0
a=(); for x in "$@"; do a+=("${x//"ghcr.io/flakpak/fidwastafid-caddy@$ESSAI_CONDENSAT"/$ESSAI_IMAGE}"); done
exec /usr/bin/docker "${a[@]}"
SH
printf '#!/bin/sh\nexit 1\n' > "$T/faux/fenetres"
printf '#!/bin/sh\nprintf "%%s\\n" "$*" >> "%s"\n' "$T/alertes" > "$T/faux/alerte"
chmod +x "$T"/faux/*
deployer() { # image locale, publiée sous un condensat propre à ce nom
  local rc=0 debut=$SECONDS; : > "$T/alertes"
  env ESSAI_IMAGE="fws-essai:$1" ESSAI_CONDENSAT="sha256:$(printf '%s' "$1" | sha256sum | cut -d' ' -f1)" FWS_PATH="$T/faux:$PATH" \
    FWS_FENETRES="$T/faux/fenetres" FWS_ALERTE="$T/faux/alerte" FWS_PAUSE=0.5 /usr/local/sbin/fws-caddy-deployer > "$T/sortie" 2>&1 || rc=$?
  echo "  (déployeur, image « $1 » : code $rc en $((SECONDS - debut)) s)"
  cat "$T/sortie" "$T/alertes" >> "$T/tout"; return "$rc"
}
refus() { # description, image, texte attendu sur Discord, texte attendu dans le journal
  local avant; avant="$(heure)"
  if deployer "$2"; then ko "$1 : acceptée"; return; fi
  if [ "$(heure)" != "$avant" ] || ! repond; then ko "$1 : Caddy en service touché"; return; fi
  if ! grep -q "$3" "$T/alertes" || ! grep -q "$4" "$T/sortie"; then cat "$T/alertes"; ko "$1 : raison absente"; return; fi
  ok "$1 : refusée, Caddy en service intact, raison dite"
}

# --- 1. état actuel du serveur ----------------------------------------------------------------------------------------------
echo "== 1. départ : main avant CADDY-4, image officielle"
git -C "$RACINE" archive "$DEPART" ops | tar -x -C "$TRAVAIL"; reduire
install -m 0755 "$TRAVAIL/ops/vps/bin/fws-appliquer" /usr/local/sbin/fws-appliquer
diagnostic "avant le premier démarrage de Caddy"
appliquer || ko "installation de l'état de départ"
verif "image officielle en service, aucune empreinte" test "$(image_en_service)" = "$(id_de "$OFFICIELLE")" -a ! -e "$EMPREINTE"
avant="$(heure)"; appliquer || ko "second passage de l'ancienne version"
verif "témoin : l'ancien provision.sh redémarre Caddy sans raison" test "$(heure)" != "$avant"
repond || ko "443 de départ"
avant="$(heure)"; deployer notre && ko "l'ancien déployeur accepte notre image : le défaut n'est pas reproduit"
verif "témoin : l'ancien déployeur refuse notre image et la note comme échouée" test -s "$ETAT/caddy-image-echec" -a "$(heure)" = "$avant"

# --- 2. première installation, puis rien -------------------------------------------------------------------------------------
echo "== 2. installation de CADDY-4, sans empreinte"
rm -rf "${TRAVAIL:?}/ops"; cp -R "$RACINE/ops" "$TRAVAIL/ops"; reduire
passage "première installation" 1 'caddy : .*aucune empreinte notée'
verif "empreinte notée, lisible par root seulement" test "$(stat -c '%a %U' "$EMPREINTE")" = "600 root"
passage "premier passage sans changement" 0 "caddy : rien n'a changé"
passage "second passage sans changement" 0 "caddy : rien n'a changé"

# --- 3. chaque changement ----------------------------------------------------------------------------------------------------
echo "== 3. un changement à la fois"
echo '# essai' >> "$TRAVAIL/ops/vps/etc/compose-fws.yml"; passage "Compose" 1 'changé : compose'
echo '# essai' >> "$TRAVAIL/ops/vps/etc/Caddyfile-fws"; passage "Caddyfile" 1 'changé : caddyfile'
echo >> "$TRAVAIL/ops/vps/etc/cloudflare-aop-ca.pem"; passage "autorité Cloudflare" 1 'changé : autorite'
certifier; passage "certificat d'origine" 1 'changé : certificat'
echo >> "$cle"; passage "clé d'origine" 1 'changé : cle'
docker tag fws-essai:suivante fws-caddy:actuel; passage "image" 1 'changé : image'
verif "nouvelle image en service" test "$(image_en_service)" = "$(id_de fws-essai:suivante)"
docker tag "$OFFICIELLE" fws-caddy:actuel; passage "retour à l'image officielle" 1 'changé : image'
rm -f "$EMPREINTE"; passage "empreinte absente" 1 'aucune empreinte notée'
echo abîmée > "$EMPREINTE"; passage "empreinte illisible" 1 'empreinte illisible'
sed -i '/^cle /d' "$EMPREINTE"; passage "empreinte incomplète" 1 'empreinte illisible'
docker restart fws-caddy-1 >/dev/null; passage "conteneur redémarré par autre chose" 1 'empreinte douteuse'
docker stop fws-caddy-1 >/dev/null; passage "conteneur arrêté" 1 'conteneur absent ou arrêté'
docker rm -f fws-caddy-1 >/dev/null
appliquer && repond && ok "conteneur supprimé : recréé" || ko "conteneur supprimé : non recréé"
passage "passage suivant sans changement" 0 "caddy : rien n'a changé"

# --- 4. notre image ------------------------------------------------------------------------------------------------------------
echo "== 4. le déployeur installe notre image"
t0="$(date +%s.%N)"
deployer notre || { ko "notre image refusée"; diagnostic "notre image refusée"; }
verif "notre image, notée comme échouée par l'ancien déployeur : acceptée et en service, un seul démarrage" \
  test "$(image_en_service)" = "$(id_de fws-essai:notre)" -a "$(demarrages "$t0")" = 1
grep -q '✅ Caddy' "$T/alertes" && ok "message Discord : $(cat "$T/alertes")" || ko "message d'installation absent"
passage "fws-appliquer après l'installation" 0 "caddy : rien n'a changé"

# --- 5. refus -------------------------------------------------------------------------------------------------------------------
echo "== 5. refus"
cp -p "$ETC/Caddyfile" "$T/Caddyfile"; cp -p "$cle" "$T/cle"
printf '\nhttps://invalide.test:9999 {\n\tdirective_inconnue_xyz\n}\n' >> "$ETC/Caddyfile"
refus "configuration invalide" suivante 'la CONFIGURATION est invalide' '| .*unrecognized directive: directive_inconnue_xyz'
cp -p "$T/Caddyfile" "$ETC/Caddyfile"
sed -i '3s/^./*/' "$cle"
refus "clé d'origine abîmée" suivante 'la CONFIGURATION est invalide' '| .*tls'
cp -p "$T/cle" "$cle"
refus "image qui ne s'exécute pas" vide "l'IMAGE ne s'exécute pas" '| .*caddy'
passage "fws-appliquer après les refus" 0 "caddy : rien n'a changé"

# --- 6. retour automatique -------------------------------------------------------------------------------------------------------
echo "== 6. 443 hors service après l'installation"
deployer muette && ko "image sans 443 déclarée installée"
verif "retour automatique à l'image précédente, 443 en service" test "$(image_en_service)" = "$(id_de fws-essai:notre)"
repond && grep -q 'retour automatique à la version précédente, site en service' "$T/alertes" && ok "message Discord de retour" || ko "retour non annoncé"
passage "fws-appliquer après le retour" 0 "caddy : rien n'a changé"

# --- 7. image qui répond, puis s'arrête en boucle -----------------------------------------------------------------------------------
echo "== 7. Caddy répond, puis s'arrête au bout de 8 s, en boucle"
( set +e; while :; do   # témoin : l'image fugace en service, avec un 443 correct, au moins deux fois
    if [ "$(image_en_service 2>/dev/null)" = "$(id_de fws-essai:fugace)" ] && certificat_recu; then echo vu >> "$T/fugace"; fi; sleep 1
  done ) & temoin=$!
deployer fugace && ko "image qui s'arrête en boucle déclarée installée"
kill "$temoin" 2>/dev/null || true; wait "$temoin" 2>/dev/null || true
verif "témoin : cette image a bien répondu sur le 443 ($(wc -l < "$T/fugace" 2>/dev/null || echo 0) fois)" test "$(wc -l < "$T/fugace" 2>/dev/null || echo 0)" -ge 2
verif "image qui s'arrête en boucle : refusée, retour automatique à la précédente" test "$(image_en_service)" = "$(id_de fws-essai:notre)"
repond && grep -q 'retour automatique à la version précédente, site en service' "$T/alertes" && ok "443 en service, message Discord de retour" || ko "retour non annoncé"
passage "fws-appliquer après ce retour" 0 "caddy : rien n'a changé"

# --- aucune clé --------------------------------------------------------------------------------------------------------------------
grep -vE '^-|^$' "$cle" > "$T/lignes-cle"
verif "aucune ligne de la clé ni son empreinte dans les sorties et les messages" \
  test "$(grep -cF -f "$T/lignes-cle" "$T/tout")" = 0 -a "$(grep -c "$(sha256sum < "$cle" | cut -d' ' -f1)" "$T/tout")" = 0
echo "CADDY|empreinte|$([ "$KO" -eq 0 ] && echo "essai réussi" || echo "$KO écart(s)")"
[ "$KO" -eq 0 ]
