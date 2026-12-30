#!/usr/bin/env bash
# caddy-validation-test.sh — essai de la validation de la configuration de Caddy par provision.sh (CADDY-2).
# Sur un runner GitHub (Linux, root, Docker) : provision.sh est lancé pour de vrai (site_fichiers puis site_demarrer),
# avec un faux « tailscale » (127.0.0.1) et un faux « systemctl », des certificats fabriqués et le vrai Caddyfile, à une ligne près :
# dans la copie d'ops/ utilisée ici, Caddy n'écoute que sur 127.0.0.1 (CI-443, voir caddy-port443.sh).
#   0. port 443 : occupé sur 127.0.0.2, accepté (et gardé occupé jusqu'à la fin) ; sur 127.0.0.1 ou toutes les adresses, refusé ;
#   1. configuration valide : installée, Caddy démarre ;
#   2. configuration valide, même image : Caddy redémarré (la configuration n'est lue qu'au démarrage) ;
#   3. configuration INVALIDE : provision.sh échoue avec un message clair, rien n'est installé dans /etc/fidwastafid
#      (Caddyfile et Compose inchangés) et le Caddy en service n'est ni recréé ni redémarré, il répond toujours.
# Détruit /etc/fidwastafid : réservé au runner (variable CI exigée).
#   usage : sudo bash ops/vps/ci/caddy-validation-test.sh
set -euo pipefail
[ "${CI:-}" = "true" ] || { echo "réservé au runner GitHub (CI=true)" >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { echo "à lancer en root" >&2; exit 2; }
RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
ETC=/etc/fidwastafid
TMP="$(mktemp -d)"
KO=0
OCCUPANT=""; VOISIN=""
# shellcheck source=ops/vps/ci/caddy-port443.sh
source "$RACINE/ops/vps/ci/caddy-port443.sh"
ok() { echo "[OK] $*"; }
ko() { echo "[KO] $*"; KO=$((KO + 1)); }
verifier() { # description condition(0 = vrai)
  if [ "$2" -eq 0 ]; then ok "$1"; else ko "$1"; fi
}
nettoyer() {
  liberer_443 "$OCCUPANT" || true
  [ "$VOISIN" = "$OCCUPANT" ] || liberer_443 "$VOISIN" || true
  docker compose -f "$ETC/compose.yml" down --remove-orphans >/dev/null 2>&1 || true
  docker network rm fws-data >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap nettoyer EXIT

# --- 0. port 443 ----------------------------------------------------------------------------------
echo "== 0. port 443 : ce qui gêne l'essai, et ce qui ne le gêne pas"
port_443_libre || exit 1
for adresse in 127.0.0.1 0.0.0.0 ::; do # avant 127.0.0.2, qui empêcherait 0.0.0.0
  if [ -z "$(ecoutes_443)" ] || [ "$adresse" = 127.0.0.1 ]; then
    occuper_443 "$adresse"
    rc=0; port_443_libre > "$TMP/port" 2>&1 || rc=$?
    [ "$rc" -ne 0 ] && grep -q 'déjà occupé' "$TMP/port" && grep -q "python3.*pid=$OCCUPANT," "$TMP/port" && v=0 || v=1
    verifier "443 occupé sur $adresse : refusé, avec le nom du programme" "$v"
    liberer_443 "$OCCUPANT"; OCCUPANT=""
  else
    echo "[--] 443 sur $adresse : non essayable, un programme de la machine occupe déjà une autre adresse"
  fi
done
occuper_443 127.0.0.2; VOISIN="$OCCUPANT"
rc=0; port_443_libre > "$TMP/port" 2>&1 || rc=$?
cat "$TMP/port"
[ "$rc" -eq 0 ] && grep -q '127\.0\.0\.2:443' "$TMP/port" && v=0 || v=1
verifier "443 occupé sur 127.0.0.2 : affiché, accepté" "$v"

# --- décor --------------------------------------------------------------------------------------
mkdir -p "$ETC/secrets" "$ETC/maintenance" /srv/fidwastafid/sauvegardes "$TMP/faux"
: > "$ETC/secrets/app-env"   # le Compose le référence (service web, non démarré ici) ; vide : le minuteur de déploiement reste inactif
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$ETC/secrets/origine-cle" -out "$ETC/secrets/origine-cert" -days 2 \
  -subj "/CN=fidwastafid.com" -addext "subjectAltName=DNS:fidwastafid.com,DNS:www.fidwastafid.com" 2>/dev/null
chmod 0600 "$ETC/secrets/origine-cle" "$ETC/secrets/origine-cert"
docker network create fws-data >/dev/null
printf '#!/bin/sh\ncase "$1" in\n  ip) echo 127.0.0.1 ;;\n  status) echo %s ;;\nesac\n' "'{\"Self\":{\"DNSName\":\"localhost.\"}}'" > "$TMP/faux/tailscale"
printf '#!/bin/sh\nexit 0\n' > "$TMP/faux/systemctl"
chmod +x "$TMP/faux/tailscale" "$TMP/faux/systemctl"

provisionner() { # dossier ops/vps à appliquer ; sortie dans $TMP/sortie
  env PATH="$TMP/faux:$PATH" bash -c 'bash "$1" --fonction site_fichiers && bash "$1" --fonction site_demarrer' _ "$1/provision.sh" > "$TMP/sortie" 2>&1
}
caddy_id() { docker compose -f "$ETC/compose.yml" ps -q caddy; }
demarre() { docker inspect -f '{{.State.StartedAt}}' "$1"; }
diagnostic() { # titre ; affichage seulement, aucun critère ; rien n'est montré si une ligne de la clé d'essai s'y trouve
  { echo "-- état"; docker inspect -f '{{json .State}} redémarrages={{.RestartCount}}' fws-caddy-1
    echo "-- journal"; docker logs --timestamps --tail 40 fws-caddy-1
    echo "-- ports"; ss -ltnp '( sport = :443 or sport = :8443 or sport = :8444 or sport = :8445 )'
    echo "-- conteneurs"; docker ps -a; } > "$TMP/diagnostic" 2>&1 || true
  grep -vE '^-|^$' "$ETC/secrets/origine-cle" > "$TMP/lignes-cle" || true
  if [ ! -s "$TMP/lignes-cle" ] || grep -qaF -f "$TMP/lignes-cle" "$TMP/diagnostic" || grep -qa 'PRIVATE KEY' "$TMP/diagnostic"; then
    echo "DIAGNOSTIC « $1 » non affiché : clé présente ou contrôle impossible"; return 0
  fi
  echo "===== DIAGNOSTIC : $1"; cut -c1-600 "$TMP/diagnostic"; echo "===== FIN DU DIAGNOSTIC"
}
repond() { # Caddy répond (404 ou 200 sur 8445), jusqu'à 30 s
  local code
  for _ in $(seq 1 30); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:8445/ || true)"
    [ "$code" = "404" ] || [ "$code" = "200" ] && return 0
    sleep 1
  done
  diagnostic "Caddy ne répond pas"
  return 1
}

# copie d'ops/ : seul le Caddyfile y change, d'une ligne
cp -a "$RACINE/ops" "$TMP/ops"
ecoute_locale "$TMP/ops/vps/etc/Caddyfile-fws"

# --- 1. configuration valide, première installation ------------------------------------------------
diagnostic "avant le premier démarrage de Caddy"
echo "== 1. configuration valide : installation"
rc=0; provisionner "$TMP/ops/vps" || rc=$?
tail -n 15 "$TMP/sortie"
verifier "provision.sh réussit" "$rc"
grep -q 'configuration valide avec l.image prévue' "$TMP/sortie" && v=0 || v=1
verifier "la validation avec l'image prévue a eu lieu" "$v"
repond && v=0 || v=1
verifier "Caddy répond" "$v"
ID1="$(caddy_id)"; D1="$(demarre "$ID1")"
[ -n "$ID1" ] && v=0 || v=1
verifier "conteneur Caddy en service" "$v"

# --- 2. configuration valide, même image : redémarrage -------------------------------------------
echo "== 2. configuration valide, même image : Caddy redémarré pour relire la configuration"
sleep 1
rc=0; provisionner "$TMP/ops/vps" || rc=$?
verifier "provision.sh réussit" "$rc"
repond && v=0 || v=1
verifier "Caddy répond" "$v"
ID2="$(caddy_id)"; D2="$(demarre "$ID2")"
[ "$ID2" = "$ID1" ] && [ "$D2" != "$D1" ] && v=0 || v=1
verifier "même conteneur, redémarré une fois" "$v"

# --- 3. configuration invalide -----------------------------------------------------------------
echo "== 3. configuration invalide : provision.sh échoue, Caddy en service intact"
cp -a "$TMP/ops/vps" "$TMP/ops-invalide"
printf '\nhttps://invalide.test:9999 {\n\tdirective_inconnue_xyz\n}\n' >> "$TMP/ops-invalide/etc/Caddyfile-fws"
H_CADDYFILE="$(sha256sum "$ETC/Caddyfile" | cut -d' ' -f1)"
H_COMPOSE="$(sha256sum "$ETC/compose.yml" | cut -d' ' -f1)"
H_CA="$(sha256sum "$ETC/cloudflare-aop-ca.pem" | cut -d' ' -f1)"
rc=0; provisionner "$TMP/ops-invalide" || rc=$?
tail -n 15 "$TMP/sortie"
[ "$rc" -ne 0 ] && v=0 || v=1
verifier "provision.sh échoue (code $rc)" "$v"
grep -q 'ECHEC : configuration de Caddy invalide avec l.image prévue' "$TMP/sortie" && v=0 || v=1
verifier "message d'erreur clair" "$v"
[ "$(sha256sum "$ETC/Caddyfile" | cut -d' ' -f1)" = "$H_CADDYFILE" ] && v=0 || v=1
verifier "Caddyfile installé inchangé" "$v"
[ "$(sha256sum "$ETC/compose.yml" | cut -d' ' -f1)" = "$H_COMPOSE" ] && [ "$(sha256sum "$ETC/cloudflare-aop-ca.pem" | cut -d' ' -f1)" = "$H_CA" ] && v=0 || v=1
verifier "Compose et autorité installés inchangés" "$v"
ID3="$(caddy_id)"
[ "$ID3" = "$ID1" ] && [ "$(demarre "$ID3")" = "$D2" ] && v=0 || v=1
verifier "Caddy en service ni recréé ni redémarré" "$v"
[ "$(docker inspect -f '{{.State.Running}}' "$ID3")" = "true" ] && repond && v=0 || v=1
verifier "Caddy en service répond toujours" "$v"

# 127.0.0.2 toujours occupé : les trois cas ci-dessus ont donc été joués comme sur une machine avec outbound-proxy
grep -q '127\.0\.0\.2:443' <<<"$(ecoutes_443)" && v=0 || v=1
verifier "127.0.0.2:443 occupé pendant tout l'essai" "$v"

echo "CADDY|validation|$([ "$KO" -eq 0 ] && echo "essai réussi" || echo "$KO écart(s)")"
[ "$KO" -eq 0 ]
