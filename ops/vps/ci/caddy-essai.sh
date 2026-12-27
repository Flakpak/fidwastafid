#!/usr/bin/env bash
# caddy-essai.sh — essai de Caddy (CADDY-1) avec le VRAI Caddyfile (ops/vps/etc/Caddyfile-fws), des certificats
# fabriqués pour l'essai et un faux site. Aucun secret, aucun accès au serveur.
#   bash caddy-essai.sh <image Caddy> [strict|rapport]
#     strict  : sort en erreur au premier écart (version retenue)
#     rapport : va au bout et affiche les écarts sans échouer (comparaison avec l'ancienne version)
# Réseau : le faux site et le client d'essai partagent l'espace réseau du conteneur Caddy (127.0.0.1:3000,
# comme en production avec network_mode: host), donc l'essai marche aussi hors Linux.
set -uo pipefail
export MSYS_NO_PATHCONV=1
IMAGE="${1:?image Caddy manquante}"
MODE="${2:-strict}"
RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
DIR="$(mktemp -d)"
chmod 755 "$DIR"   # lisible par l'utilisateur non privilégié du conteneur client
DIRW="$(cd "$DIR" && { pwd -W 2>/dev/null || pwd; })"
RACINEW="$(cd "$RACINE" && { pwd -W 2>/dev/null || pwd; })"
SUF="$$"
C="fwcaddy-$SUF"; B="fwfaux-$SUF"; K="fwclient-$SUF"; X="fwcaddy-x-$SUF"
mkdir -p "$DIR/out" "$DIR/maint" "$DIR/sauv"
chmod 777 "$DIR/out"
RES="$DIR/resultats.tsv"
: > "$RES"
KO=0

nettoyer() { docker rm -f "$C" "$B" "$K" "$X" "$X-b" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap nettoyer EXIT

verifier() { # nom attendu obtenu ok(0/1)
  local etat=OK
  [ "$4" -eq 0 ] || { etat=KO; KO=$((KO + 1)); }
  printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$etat" >> "$RES"
  echo "[$etat] $1 — attendu : $2 — obtenu : $3"
}

# --- certificats fabriqués -------------------------------------------------------------------------
cd "$DIR" || exit 1
openssl req -x509 -newkey rsa:2048 -nodes -keyout origine.key -out origine.pem -days 2 -subj "/CN=fidwastafid.com" \
  -addext "subjectAltName=DNS:fidwastafid.com,DNS:www.fidwastafid.com" 2>/dev/null
for a in A B; do
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "ca$a.key" -out "ca$a.pem" -days 2 -subj "/CN=autorite-essai-$a" \
    -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign" 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -keyout "client$a.key" -out "client$a.csr" -subj "/CN=client-essai-$a" 2>/dev/null
  printf 'extendedKeyUsage=clientAuth\nbasicConstraints=CA:FALSE\n' > "client$a.ext"
  openssl x509 -req -in "client$a.csr" -CA "ca$a.pem" -CAkey "ca$a.key" -CAcreateserial -days 2 -extfile "client$a.ext" -out "client$a.pem" 2>/dev/null
done
printf 'pas un certificat\n' > garbage.pem
chmod 644 ./*.pem ./*.key
head -c $((3 * 1024 * 1024)) /dev/zero > corps-3Mo
head -c $((5 * 1024 * 1024)) /dev/zero > corps-5Mo
head -c $((11 * 1024 * 1024)) /dev/zero > corps-11Mo
head -c $((13 * 1024 * 1024)) /dev/zero > corps-13Mo
sed -e 's/@@TAILSCALE_IP@@/127.0.0.1/g' -e 's/@@TAILSCALE_DNS@@/localhost/g' "$RACINE/ops/vps/etc/Caddyfile-fws" > Caddyfile
chmod 644 Caddyfile corps-*

echo "== Image essayée : $IMAGE"
docker run --rm "$IMAGE" caddy version | head -1

lancer_caddy() { # nom fichier_ca_monté (vide = non monté)
  local nom="$1" ca="$2" args=()
  [ -n "$ca" ] && args=(-v "$DIRW/$ca:/certs/cloudflare-aop-ca.pem:ro")
  docker run -d --name "$nom" --read-only --tmpfs /tmp --tmpfs /data --tmpfs /config --cap-drop ALL --cap-add NET_BIND_SERVICE \
    --security-opt no-new-privileges \
    -v "$DIRW/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$DIRW/origine.pem:/certs/origine.pem:ro" -v "$DIRW/origine.key:/certs/origine.key:ro" \
    -v "$DIRW/maint:/maint:ro" -v "$DIRW/sauv:/sauvegardes:ro" "${args[@]}" "$IMAGE" >/dev/null
}

# --- 1. Caddy en service (autorité A), faux site, client d'essai -----------------------------------
lancer_caddy "$C" caA.pem
docker run -d --name "$B" --network "container:$C" -v "$RACINEW/ops/vps/ci/caddy-faux-site.py:/faux.py:ro" python:3.13-alpine python /faux.py >/dev/null
docker run -d --name "$K" --network "container:$C" -v "$DIRW:/t:ro" -v "$DIRW/out:/o" --entrypoint sleep curlimages/curl:latest 3600 >/dev/null

cur() { docker exec "$K" curl -sS --max-time 25 --resolve fidwastafid.com:443:127.0.0.1 --resolve www.fidwastafid.com:443:127.0.0.1 --cacert /t/origine.pem --path-as-is "$@"; }
bon() { cur --cert /t/clientA.pem --key /t/clientA.key "$@"; }

pret=1
for _ in $(seq 1 40); do
  code="$(docker exec "$K" curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:8445/ 2>/dev/null || true)"
  if [ "$code" = "404" ] || [ "$code" = "200" ]; then pret=0; break; fi
  sleep 1
done
if [ "$pret" -ne 0 ]; then
  echo "Caddy n'a pas démarré avec le vrai Caddyfile :"; docker logs "$C" 2>&1 | tail -20
  verifier "démarrage avec le vrai Caddyfile" "Caddy en service" "ne démarre pas" 1
fi
verifier "démarrage avec le vrai Caddyfile" "Caddy en service" "en service" "$pret"
for _ in $(seq 1 20); do
  [ "$(bon -o /dev/null -w '%{http_code}' https://fidwastafid.com/ 2>/dev/null)" = "200" ] && break
  sleep 1
done

# --- 2. client_auth ----------------------------------------------------------------------------------
cur -o /dev/null -w '%{http_code}' https://fidwastafid.com/ >/o/s1 2>/o/e1; rc=$?
verifier "sans certificat client" "refusé (échec TLS)" "sortie curl $rc, HTTP $(cat "$DIR/out/s1" 2>/dev/null)" "$([ "$rc" -ne 0 ] && echo 0 || echo 1)"
cur --cert /t/clientB.pem --key /t/clientB.key -o /dev/null -w '%{http_code}' https://fidwastafid.com/ >/o/s2 2>/o/e2; rc=$?
verifier "certificat d'une autre autorité" "refusé (échec TLS)" "sortie curl $rc, HTTP $(cat "$DIR/out/s2" 2>/dev/null)" "$([ "$rc" -ne 0 ] && echo 0 || echo 1)"
code="$(bon -o /o/b3 -w '%{http_code}' https://fidwastafid.com/)"
verifier "bon certificat client" "200 (faux site)" "$code" "$([ "$code" = "200" ] && grep -q faux_site "$DIR/out/b3" && echo 0 || echo 1)"

# --- 3. /admin jamais servi sur 443 ----------------------------------------------------------------
for p in /admin /ADMIN /%61dmin /api/v1/admin /admin/x /%41dmin /api/v1/ADMIN /api/v1/%61dmin /api/v1/admin/x; do
  code="$(bon -o /o/ba -w '%{http_code}' "https://fidwastafid.com$p")"
  fuite=""; grep -q faux_site "$DIR/out/ba" && fuite=" (LE FAUX SITE A RÉPONDU)"
  verifier "443 $p" "404" "$code$fuite" "$([ "$code" = "404" ] && [ -z "$fuite" ] && echo 0 || echo 1)"
done

# --- 4. limites de corps ---------------------------------------------------------------------------
corps() { # fichier url
  bon -o /o/bc -w '%{http_code}' -X POST -H 'Content-Type: application/octet-stream' --data-binary "@/t/$1" "$2" 2>/dev/null || true
}
code="$(corps corps-3Mo https://fidwastafid.com/api/v1/ingestion/depot)"; verifier "ingestion 3 Mo" "200" "$code" "$([ "$code" = "200" ] && echo 0 || echo 1)"
code="$(corps corps-5Mo https://fidwastafid.com/api/v1/ingestion/depot)"; verifier "ingestion 5 Mo (> 4 Mo)" "413" "$code" "$([ "$code" = "413" ] && echo 0 || echo 1)"
code="$(corps corps-11Mo https://fidwastafid.com/api/autre)"; verifier "autre route 11 Mo" "200" "$code" "$([ "$code" = "200" ] && echo 0 || echo 1)"
code="$(corps corps-13Mo https://fidwastafid.com/api/autre)"; verifier "autre route 13 Mo (> 12 Mo)" "413" "$code" "$([ "$code" = "413" ] && echo 0 || echo 1)"

# --- 5. redirection www ----------------------------------------------------------------------------
code="$(bon -D /o/h -o /dev/null -w '%{http_code}' 'https://www.fidwastafid.com/promo?x=1')"
loc="$(tr -d '\r' < "$DIR/out/h" | awk 'tolower($1)=="location:" {print $2}')"
verifier "redirection www" "308 vers https://fidwastafid.com/promo?x=1" "$code $loc" "$([ "$code" = "308" ] && [ "$loc" = "https://fidwastafid.com/promo?x=1" ] && echo 0 || echo 1)"

# --- 6. mode maintenance ---------------------------------------------------------------------------
: > "$DIR/maint/actif"
sleep 1
code="$(bon -D /o/h -o /dev/null -w '%{http_code}' https://fidwastafid.com/)"
ra="$(tr -d '\r' < "$DIR/out/h" | awk 'tolower($1)=="retry-after:" {print $2}')"
verifier "mode maintenance (fichier témoin présent)" "503, Retry-After 600" "$code, Retry-After $ra" "$([ "$code" = "503" ] && [ "$ra" = "600" ] && echo 0 || echo 1)"
rm -f "$DIR/maint/actif"
sleep 1
code="$(bon -o /dev/null -w '%{http_code}' https://fidwastafid.com/)"
verifier "fin de maintenance" "200" "$code" "$([ "$code" = "200" ] && echo 0 || echo 1)"

# --- 7. X-Forwarded-For -----------------------------------------------------------------------------
bon -o /o/bx -H 'X-Forwarded-For: 1.2.3.4' -H 'CF-Connecting-IP: 203.0.113.9' https://fidwastafid.com/x >/dev/null
xff="$(sed -n 's/.*"xff": *"\([^"]*\)".*/\1/p' "$DIR/out/bx")"
verifier "X-Forwarded-For transmis" "203.0.113.9 (CF-Connecting-IP), pas 1.2.3.4" "$xff" "$([ "$xff" = "203.0.113.9" ] && echo 0 || echo 1)"

# --- 7 bis. pays transmis ; site arrêté : ni adresse IP, ni cookie dans le journal (CLICS-1) ------------
bon -o /o/bp -H 'CF-IPCountry: MA' https://fidwastafid.com/x >/dev/null
pays="$(sed -n 's/.*"pays": *"\([^"]*\)".*/\1/p' "$DIR/out/bp")"
verifier "CF-IPCountry transmis" "MA" "$pays" "$([ "$pays" = "MA" ] && echo 0 || echo 1)"
docker stop -t 1 "$B" >/dev/null
code="$(bon -o /dev/null -w '%{http_code}' -X POST -H 'CF-Connecting-IP: 203.0.113.99' -H 'Cookie: fid_session=secret-essai' https://fidwastafid.com/api/v1/mesures/clics)"
docker start "$B" >/dev/null
docker logs "$C" >"$DIR/out/journal" 2>&1
notee="$(grep -c '"uri":"/api/v1/mesures/clics"' "$DIR/out/journal" || true)"
fuite="$(grep '"uri":"/api/v1/mesures/clics"' "$DIR/out/journal" | grep -cE 'remote_ip|client_ip|203\.0\.113\.99|secret-essai' || true)"
verifier "site arrêté : requête journalisée sans adresse IP ni en-têtes" "502, 1 ligne ou plus, 0 fuite" "$code, $notee ligne(s), $fuite fuite(s)" "$([ "$code" = "502" ] && [ "$notee" -ge 1 ] && [ "$fuite" = "0" ] && echo 0 || echo 1)"
for _ in $(seq 1 20); do
  [ "$(bon -o /dev/null -w '%{http_code}' https://fidwastafid.com/ 2>/dev/null)" = "200" ] && break
  sleep 1
done

# --- 8. fichier d'autorité absent ou illisible : Caddy doit refuser de démarrer -------------------
etat_ca() { # nom ; attend jusqu'à 15 s que le conteneur s'arrête
  for _ in $(seq 1 15); do
    [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "false" ] && { echo arrete; return; }
    sleep 1
  done
  echo demarre
}
docker rm -f "$C" "$B" "$K" >/dev/null 2>&1
lancer_caddy "$X" ""
s="$(etat_ca "$X")"
extra=""
if [ "$s" = "demarre" ]; then
  # démarré malgré l'absence d'autorité : on regarde si un client sans certificat passe (échec ouvert)
  docker run -d --name "$B" --network "container:$X" -v "$RACINEW/ops/vps/ci/caddy-faux-site.py:/faux.py:ro" python:3.13-alpine python /faux.py >/dev/null
  docker run -d --name "$K" --network "container:$X" -v "$DIRW:/t:ro" -v "$DIRW/out:/o" --entrypoint sleep curlimages/curl:latest 3600 >/dev/null
  sleep 3
  c2="$(cur -o /dev/null -w '%{http_code}' https://fidwastafid.com/ 2>/dev/null || true)"
  extra=" ; client SANS certificat : HTTP ${c2:-aucun}"
fi
verifier "fichier d'autorité absent" "Caddy refuse de démarrer" "$([ "$s" = "arrete" ] && echo 'refuse de démarrer' || echo "DÉMARRE$extra")" "$([ "$s" = "arrete" ] && echo 0 || echo 1)"
docker rm -f "$X" "$B" "$K" >/dev/null 2>&1
# Cas hors cahier des charges (ajouté après un premier essai local) : fichier présent mais sans aucun certificat.
# Critère : ne jamais laisser passer un client sans certificat (refuser de démarrer, ou démarrer en refusant tous les clients).
lancer_caddy "$X-b" garbage.pem
s="$(etat_ca "$X-b")"
if [ "$s" = "arrete" ]; then
  verifier "(hors cahier) fichier d'autorité sans certificat valide" "jamais ouvert" "refuse de démarrer" 0
else
  docker run -d --name "$K" --network "container:$X-b" -v "$DIRW:/t:ro" -v "$DIRW/out:/o" --entrypoint sleep curlimages/curl:latest 3600 >/dev/null
  sleep 3
  cur -o /dev/null -w '%{http_code}' https://fidwastafid.com/ >/dev/null 2>&1; r_sans=$?
  bon -o /dev/null -w '%{http_code}' https://fidwastafid.com/ >/dev/null 2>&1; r_bon=$?
  verifier "(hors cahier) fichier d'autorité sans certificat valide" "jamais ouvert" "démarre ; sans certificat : sortie curl $r_sans ; bon certificat : sortie curl $r_bon (0 = passe)" "$([ "$r_sans" -ne 0 ] && echo 0 || echo 1)"
fi

# --- bilan --------------------------------------------------------------------------------------------
{
  echo "### Essai de Caddy : \`$IMAGE\`"
  echo
  echo "| Essai | Attendu | Obtenu | Résultat |"
  echo "|---|---|---|---|"
  awk -F'\t' '{printf "| %s | %s | %s | %s |\n", $1, $2, $3, $4}' "$RES"
  echo
} > "$DIR/bilan.md"
cat "$DIR/bilan.md"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$DIR/bilan.md" >> "$GITHUB_STEP_SUMMARY"
[ -n "${CADDY_BILAN:-}" ] && cp "$DIR/bilan.md" "$CADDY_BILAN"
echo "== $KO écart(s) sur $(wc -l < "$RES") essais"
if [ "$MODE" = "strict" ] && [ "$KO" -gt 0 ]; then exit 1; fi
exit 0
