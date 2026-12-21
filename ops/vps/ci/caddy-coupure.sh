#!/usr/bin/env bash
# caddy-coupure.sh — mesure de la coupure lors du changement d'image de Caddy (CADDY-1), sur un runner Linux,
# avec le VRAI compose-fws.yml (network_mode: host, mêmes montages), un faux site sur 127.0.0.1:3000 et des
# certificats fabriqués. Mesure : installation (ancienne -> nouvelle image) puis retour arrière (nouvelle -> ancienne).
#   bash caddy-coupure.sh <image ancienne> [image nouvelle]
# Nécessite sudo (dossiers /etc/fidwastafid et /srv/fidwastafid) et Docker. Ne tourne que dans la CI.
set -euo pipefail
ANCIENNE="${1:?image ancienne manquante}"
RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
NOUVELLE="${2:-$(bash "$RACINE/ops/vps/ci/caddy-image.sh")}"   # par défaut : l'image officielle épinglée (version.env)
T="$(mktemp -d)"
FAUX=""; BOUCLE=""
nettoyer() {
  [ -z "$FAUX" ] || kill "$FAUX" 2>/dev/null || true
  [ -z "$BOUCLE" ] || kill "$BOUCLE" 2>/dev/null || true
  docker rm -f fws-caddy-1 >/dev/null 2>&1 || true
}
trap nettoyer EXIT

sudo mkdir -p /etc/fidwastafid/secrets /etc/fidwastafid/maintenance /srv/fidwastafid/sauvegardes /srv/fidwastafid/cache/web
sudo touch /etc/fidwastafid/secrets/app-env
cd "$T"
openssl req -x509 -newkey rsa:2048 -nodes -keyout origine.key -out origine.pem -days 2 -subj "/CN=fidwastafid.com" \
  -addext "subjectAltName=DNS:fidwastafid.com,DNS:www.fidwastafid.com" 2>/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 2 -subj "/CN=autorite-essai" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout client.key -out client.csr -subj "/CN=client-essai" 2>/dev/null
printf 'extendedKeyUsage=clientAuth\nbasicConstraints=CA:FALSE\n' > client.ext
openssl x509 -req -in client.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 2 -extfile client.ext -out client.pem 2>/dev/null
sed -e 's/@@TAILSCALE_IP@@/127.0.0.1/g' -e 's/@@TAILSCALE_DNS@@/localhost/g' "$RACINE/ops/vps/etc/Caddyfile-fws" > Caddyfile
sudo install -m 0644 Caddyfile /etc/fidwastafid/Caddyfile
sudo install -m 0644 origine.pem /etc/fidwastafid/secrets/origine-cert
sudo install -m 0644 origine.key /etc/fidwastafid/secrets/origine-cle
sudo install -m 0644 ca.pem /etc/fidwastafid/cloudflare-aop-ca.pem
sudo install -m 0644 "$RACINE/ops/vps/etc/compose-fws.yml" /etc/fidwastafid/compose.yml
# l'image en service est l'étiquette locale fws-caddy:actuel (déplacée par fws-caddy-deployer)
grep -q 'image: fws-caddy:actuel' "$RACINE/ops/vps/etc/compose-fws.yml"
installer_image() { # référence : déplace l'étiquette puis recrée le conteneur (comme fws-caddy-deployer)
  docker tag "$1" fws-caddy:actuel
  docker compose -f /etc/fidwastafid/compose.yml up -d --no-deps --force-recreate caddy >/dev/null 2>&1
}

python3 "$RACINE/ops/vps/ci/caddy-faux-site.py" &
FAUX=$!

maintenant() { date +%s%3N; }
attendre() { # attend un 200 avec le bon certificat
  for _ in $(seq 1 60); do
    [ "$(demande)" = "200" ] && return 0
    sleep 0.5
  done
  echo "Caddy ne répond pas" >&2; return 1
}
demande() {
  curl -s -o /dev/null -w '%{http_code}' --max-time 2 --connect-timeout 1 --resolve fidwastafid.com:443:127.0.0.1 \
    --cacert "$T/origine.pem" --cert "$T/client.pem" --key "$T/client.key" https://fidwastafid.com/ 2>/dev/null || true
}

echo "== Départ : $ANCIENNE"
docker pull -q "$ANCIENNE" >/dev/null
installer_image "$ANCIENNE"
attendre

# boucle de requêtes toutes les ~20 ms pendant toute la mesure
: > "$T/boucle.log"
( while :; do echo "$(maintenant) $(demande)" >> "$T/boucle.log"; sleep 0.02; done ) &
BOUCLE=$!
sleep 2

echo "== Installation : validation de la nouvelle configuration AVANT de toucher à l'ancien conteneur, puis recréation"
docker image inspect "$NOUVELLE" >/dev/null 2>&1 || docker pull -q "$NOUVELLE" >/dev/null   # téléchargement hors coupure (une image locale n'a rien à tirer)
# configuration INVALIDE : refusée par la validation, sans toucher à l'ancien conteneur (aucune requête en échec attendue)
printf 'fidwastafid.com {\n\tcette_directive_n_existe_pas\n}\n' > "$T/Caddyfile-invalide"
tb0="$(maintenant)"
if docker run --rm -v "$T/Caddyfile-invalide:/etc/caddy/Caddyfile:ro" "$NOUVELLE" caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
  echo "ECHEC : une configuration invalide a été acceptée" >&2; exit 1
fi
tb1="$(maintenant)"
sleep 1
docker run --rm -v /etc/fidwastafid/Caddyfile:/etc/caddy/Caddyfile:ro -v /etc/fidwastafid/secrets/origine-cert:/certs/origine.pem:ro \
  -v /etc/fidwastafid/secrets/origine-cle:/certs/origine.key:ro -v /etc/fidwastafid/cloudflare-aop-ca.pem:/certs/cloudflare-aop-ca.pem:ro \
  -v /etc/fidwastafid/maintenance:/maint:ro -v /srv/fidwastafid/sauvegardes:/sauvegardes:ro "$NOUVELLE" \
  caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1
t0="$(maintenant)"
installer_image "$NOUVELLE"
attendre
t1="$(maintenant)"
sleep 2
[ "$(docker inspect -f '{{.Image}}' fws-caddy-1)" = "$(docker image inspect -f '{{.Id}}' "$NOUVELLE")" ]

echo "== Retour arrière : ancienne image"
t2="$(maintenant)"
installer_image "$ANCIENNE"
attendre
t3="$(maintenant)"
sleep 2
kill "$BOUCLE" 2>/dev/null || true
BOUCLE=""

# plus long intervalle sans réponse 200 dans chaque fenêtre
plage() { # début fin
  awk -v d="$1" -v f="$2" '$1 >= d - 1000 && $1 <= f + 1500 { if ($2 == "200") { if (dernier && $1 - dernier > max) max = $1 - dernier; dernier = $1 } else ko++ } END { printf "%d %d", max, ko }' "$T/boucle.log"
}
read -r gap1 ko1 <<<"$(plage "$t0" "$t1")"
read -r gap2 ko2 <<<"$(plage "$t2" "$t3")"
read -r gap0 ko0 <<<"$(plage "$tb0" "$tb1")"
{
  echo "### Coupure mesurée lors du changement d'image de Caddy (runner GitHub, boucle de requêtes toutes les ~20 ms)"
  echo
  echo "| Opération | Commande | Durée de la commande | Plus long silence entre deux réponses 200 | Requêtes en échec |"
  echo "|---|---|---|---|---|"
  echo "| Configuration invalide refusée (validation avant l'arrêt) | \`caddy validate\` | $((tb1 - tb0)) ms | ${gap0} ms | $ko0 |"
  echo "| Installation (\`$ANCIENNE\` → \`$NOUVELLE\`) | \`docker tag\` + \`docker compose up -d --no-deps --force-recreate caddy\` | $((t1 - t0)) ms | ${gap1} ms | $ko1 |"
  echo "| Retour arrière (nouvelle → ancienne) | idem | $((t3 - t2)) ms | ${gap2} ms | $ko2 |"
  echo
} | tee "$T/coupure.md"
[ "$ko0" -eq 0 ] || { echo "ECHEC : requêtes en échec pendant le refus d'une configuration invalide ($ko0)" >&2; exit 1; }
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$T/coupure.md" >> "$GITHUB_STEP_SUMMARY"
echo "boucle : $(wc -l < "$T/boucle.log") requêtes"
