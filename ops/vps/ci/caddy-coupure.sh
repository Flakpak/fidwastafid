#!/usr/bin/env bash
# caddy-coupure.sh — mesure de la coupure lors du changement d'image de Caddy (CADDY-1), sur un runner Linux,
# avec le VRAI compose-fws.yml (network_mode: host, mêmes montages), un faux site sur 127.0.0.1:3000 et des
# certificats fabriqués. Mesure : installation (ancienne -> nouvelle image) puis retour arrière (nouvelle -> ancienne).
#   bash caddy-coupure.sh <image ancienne> [image nouvelle]
# Durées mesurées avec /proc/uptime (ne recule jamais, précis à 10 ms) ; l'écart avec l'heure normale est affiché.
# Avant le premier démarrage de Caddy, le port 443 doit être libre : sinon échec immédiat, avec le nom du programme qui l'occupe.
# En cas d'échec, quel qu'il soit : état et journaux de Caddy et du faux site, heure de chaque requête en échec, certificats, port 443.
# Nécessite sudo (dossiers /etc/fidwastafid et /srv/fidwastafid) et Docker. Ne tourne que dans la CI.
set -euo pipefail
ANCIENNE="${1:?image ancienne manquante}"
RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
NOUVELLE="${2:-$(bash "$RACINE/ops/vps/ci/caddy-image.sh")}"   # par défaut : l'image officielle épinglée (version.env)
T="$(mktemp -d)"
FAUX=""; BOUCLE=""; LANCE=""

maintenant() { local u; read -r u _ </proc/uptime; echo "$((10#${u/./}0))"; }   # ms, horloge qui ne recule jamais
heure() { echo "$((${EPOCHREALTIME/[.,]/} / 1000))"; }                           # ms, heure normale de la machine
lisible() { local TZ=UTC; printf '%(%H:%M:%S)T.%03d' "$(($1 / 1000))" "$(($1 % 1000))"; }   # heure normale -> UTC lisible
REF="$(($(heure) - $(maintenant)))"   # pris avant la création des certificats : un recul ultérieur se voit
echo 0 > "$T/ecarts"
derive() { # écart (ms) entre l'heure normale et l'horloge stable depuis le départ ; négatif = l'heure a reculé
  local d; d="$(($(heure) - $(maintenant) - REF))"; echo "$d" >> "$T/ecarts"; echo "$d"
}

diagnostic() { # affiché à tout échec ; ne corrige rien
  set +e
  echo "===== DIAGNOSTIC (code de sortie $1) ====="
  echo "-- heure de la machine : $(date -u '+%Y-%m-%d %H:%M:%S.%3N') UTC ; écart avec l'horloge stable depuis le départ : $(derive) ms"
  echo "-- certificats d'essai"
  local c
  for c in origine ca client; do
    echo "$c : $(openssl x509 -in "$T/$c.pem" -noout -startdate -enddate 2>&1 | tr '\n' ' ')"
  done
  echo "-- essai de curl maintenant (code HTTP, code de sortie, message) : $(demande diagnostic)"
  echo "-- faux site : $(kill -0 "$FAUX" 2>/dev/null && echo "processus vivant" || echo "processus ARRÊTÉ") ; réponse directe : $(curl -sS -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:3000/ 2>&1)"
  echo "-- journal du faux site"; tail -n 40 "$T/faux.log"
  echo "-- port 443 : programmes à l'écoute (sudo ss -ltnp)"; port_443 2>&1
  echo "-- état de Caddy"
  docker ps -a --filter name=fws-caddy-1 --format '{{.Names}} {{.Image}} {{.Status}}'
  docker inspect -f '{{json .State}}' fws-caddy-1
  echo "-- docker compose (fin)"; tail -n 20 "$T/compose.log"
  for c in "$T"/caddy-*.log; do
    [ -e "$c" ] && { echo "-- journal de Caddy : $(basename "$c")"; tail -n 40 "$c"; }
  done
  echo "-- attentes en échec (horloge stable, heure UTC, code HTTP, code de sortie et message de curl)"; en_echec "$T/attente.log"
  echo "-- requêtes de la boucle en échec (mêmes colonnes)"; en_echec "$T/boucle.log"
  echo "-- bornes (horloge stable) : refus ${tb0:-?} à ${tb1:-?} ; installation ${t0:-?} à ${t1:-?} ; retour ${t2:-?} à ${t3:-?}"
  echo "===== FIN DU DIAGNOSTIC ====="
}
port_443() { sudo ss -Hltnp 'sport = :443'; }   # vide = libre ; lecture seule, n'arrête aucun programme
en_echec() { # fichier : horloge stable, code HTTP, heure normale, code de sortie et message de curl
  local m c h reste
  [ -e "$1" ] || return 0
  while read -r m c h reste; do
    [ "$c" = "200" ] || echo "$m $(lisible "$h") $c $reste"
  done < "$1"
}
nettoyer() {
  local code=$?
  if [ "$code" -ne 0 ]; then diagnostic "$code" 2>&1 || true; fi
  [ -z "$FAUX" ] || kill "$FAUX" 2>/dev/null || true
  [ -z "$BOUCLE" ] || kill "$BOUCLE" 2>/dev/null || true
  # seulement le Caddy lancé par cet essai, jamais celui qui occupait déjà le port
  [ -z "$LANCE" ] || docker rm -f fws-caddy-1 >/dev/null 2>&1 || true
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
  docker compose -f /etc/fidwastafid/compose.yml up -d --no-deps --force-recreate caddy >>"$T/compose.log" 2>&1
}
suivre_caddy() { # nom : garde le journal de ce conteneur, qui disparaît à la recréation
  docker logs -f --timestamps fws-caddy-1 >"$T/caddy-$1.log" 2>&1 &
}

python3 "$RACINE/ops/vps/ci/caddy-faux-site.py" >"$T/faux.log" 2>&1 &
FAUX=$!

attendre() { # attend un 200 avec le bon certificat
  local r
  for _ in $(seq 1 60); do
    r="$(maintenant) $(demande attente)"
    echo "$r" >> "$T/attente.log"
    [ "$(cut -d' ' -f2 <<<"$r")" = "200" ] && return 0
    sleep 0.5
  done
  echo "Caddy ne répond pas" >&2; return 1
}
demande() { # appelant : affiche « code HTTP, heure normale du départ, code de sortie de curl, message d'erreur »
  local h r c=0
  h="$(heure)"
  r="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 2 --connect-timeout 1 --resolve fidwastafid.com:443:127.0.0.1 \
    --cacert "$T/origine.pem" --cert "$T/client.pem" --key "$T/client.key" https://fidwastafid.com/ 2>"$T/curl-$1.err")" || c=$?
  if [ "$c" -eq 0 ]; then echo "$r $h 0"; else echo "$r $h $c $(tr '\n' ' ' <"$T/curl-$1.err")"; fi
}

echo "== Départ : $ANCIENNE"
docker pull -q "$ANCIENNE" >/dev/null
occupant="$(port_443)" || { echo "ECHEC : port 443 non contrôlé (ss en erreur)" >&2; exit 1; }
if [ -n "$occupant" ]; then
  printf 'ECHEC : le port 443 est déjà occupé, Caddy ne peut pas démarrer. Occupé par :\n%s\n' "$occupant" >&2; exit 1
fi
LANCE=oui
installer_image "$ANCIENNE"
suivre_caddy 1-depart
attendre

# boucle de requêtes toutes les ~20 ms pendant toute la mesure
: > "$T/boucle.log"
( while :; do echo "$(maintenant) $(demande boucle)" >> "$T/boucle.log"; sleep 0.02; done ) &
BOUCLE=$!
sleep 2

echo "== Installation : validation de la nouvelle configuration AVANT de toucher à l'ancien conteneur, puis recréation"
docker image inspect "$NOUVELLE" >/dev/null 2>&1 || docker pull -q "$NOUVELLE" >/dev/null   # téléchargement hors coupure (une image locale n'a rien à tirer)
# configuration INVALIDE : refusée par la validation, sans toucher à l'ancien conteneur (aucune requête en échec attendue)
printf 'fidwastafid.com {\n\tcette_directive_n_existe_pas\n}\n' > "$T/Caddyfile-invalide"
tb0="$(maintenant)"; derive >/dev/null
if docker run --rm -v "$T/Caddyfile-invalide:/etc/caddy/Caddyfile:ro" "$NOUVELLE" caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
  echo "ECHEC : une configuration invalide a été acceptée" >&2; exit 1
fi
tb1="$(maintenant)"; derive >/dev/null
sleep 3
docker run --rm -v /etc/fidwastafid/Caddyfile:/etc/caddy/Caddyfile:ro -v /etc/fidwastafid/secrets/origine-cert:/certs/origine.pem:ro \
  -v /etc/fidwastafid/secrets/origine-cle:/certs/origine.key:ro -v /etc/fidwastafid/cloudflare-aop-ca.pem:/certs/cloudflare-aop-ca.pem:ro \
  -v /etc/fidwastafid/maintenance:/maint:ro -v /srv/fidwastafid/sauvegardes:/sauvegardes:ro "$NOUVELLE" \
  caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1
t0="$(maintenant)"; derive >/dev/null
# fenêtres de mesure : refus jusqu'à tb1 + 1500 ms, installation à partir de t0 - 1000 ms
if [ "$((t0 - 1000))" -le "$((tb1 + 1500))" ]; then
  echo "ECHEC : les fenêtres du refus et de l'installation se chevauchent (écart $((t0 - tb1)) ms, il faut plus de 2500 ms) : mesure impossible" >&2; exit 1
fi
installer_image "$NOUVELLE"
suivre_caddy 2-installation
attendre
t1="$(maintenant)"; derive >/dev/null
sleep 2
[ "$(docker inspect -f '{{.Image}}' fws-caddy-1)" = "$(docker image inspect -f '{{.Id}}' "$NOUVELLE")" ]

echo "== Retour arrière : ancienne image"
t2="$(maintenant)"; derive >/dev/null
installer_image "$ANCIENNE"
suivre_caddy 3-retour
attendre
t3="$(maintenant)"; derive >/dev/null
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
# écart entre l'heure normale et l'horloge stable : plus bas et plus haut relevés depuis la création des certificats
awk -v r="$REF" '{ print $3 - $1 - r }' "$T/boucle.log" "$T/attente.log" >> "$T/ecarts"   # à chaque requête aussi
read -r ecart_min ecart_max <<<"$(sort -n "$T/ecarts" | sed -n '1p;$p' | tr '\n' ' ')"
{
  echo "### Coupure mesurée lors du changement d'image de Caddy (runner GitHub, boucle de requêtes toutes les ~20 ms)"
  echo
  echo "| Opération | Commande | Durée de la commande | Plus long silence entre deux réponses 200 | Requêtes en échec |"
  echo "|---|---|---|---|---|"
  echo "| Configuration invalide refusée (validation avant l'arrêt) | \`caddy validate\` | $((tb1 - tb0)) ms | ${gap0} ms | $ko0 |"
  echo "| Écart entre la fin du refus et le début de l'installation | attente de 3 s + validation | $((t0 - tb1)) ms | – | – |"
  echo "| Installation (\`$ANCIENNE\` → \`$NOUVELLE\`) | \`docker tag\` + \`docker compose up -d --no-deps --force-recreate caddy\` | $((t1 - t0)) ms | ${gap1} ms | $ko1 |"
  echo "| Retour arrière (nouvelle → ancienne) | idem | $((t3 - t2)) ms | ${gap2} ms | $ko2 |"
  echo
  echo "Heure normale comparée à l'horloge stable, depuis la création des certificats : de ${ecart_min} à ${ecart_max} ms (0 attendu, négatif = l'heure a reculé)."
  echo
} | tee "$T/coupure.md"
[ "$ko0" -eq 0 ] || { echo "ECHEC : requêtes en échec pendant le refus d'une configuration invalide ($ko0)" >&2; exit 1; }
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$T/coupure.md" >> "$GITHUB_STEP_SUMMARY"
echo "boucle : $(wc -l < "$T/boucle.log") requêtes"
