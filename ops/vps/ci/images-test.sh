#!/usr/bin/env bash
# Essai des images sur disque (DATA-4b) : copie depuis un « Supabase » simulé (HTTPS local), choix explicite de la
# source des clés, parallélisme borné, nouvel essai sur 429 et 5xx, recopie d'une image remplacée, sauvegarde
# chiffrée incrémentale (dossier de travail sous /srv, espace libre, nettoyage, fichier modifié pendant la sauvegarde),
# restauration d'une chaîne entière, rotation, alerte de 48 h.
#   usage (root, CI) : images-test.sh <clé privée age de l essai>
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
cle_privee="${1:?clé privée age de l essai}"
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
images="$ici/../bin/fws-images"
tmp="$(mktemp -d)"
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
webp() { { printf 'RIFF\x24\x00\x00\x00WEBPVP8 '; head -c "${2:-200}" /dev/urandom; } > "$1"; }

alphabet=23456789abcdefghijkmnpqrstuvwxyz
mkdir -p "$tmp/source/deals"
: > "$tmp/cles.txt"
# 40 images valides (identifiants de 10 caractères de l'alphabet du contrat)
for i in $(seq 0 39); do
  id="$(printf '%s%s' "${alphabet:$((i % 30)):2}" "${alphabet:$(((i * 7) % 24)):8}")"
  [ ! -e "$tmp/source/deals/$id.webp" ] || continue
  webp "$tmp/source/deals/$id.webp"; echo "deals/$id.webp" >> "$tmp/cles.txt"
done
valides="$(wc -l < "$tmp/cles.txt")"
[ "$valides" -ge 20 ] || ko "jeu d'essai trop petit ($valides)"
id1="$(sed -n '1s#deals/##;1s#\.webp##p' "$tmp/cles.txt")"
id2="$(sed -n '2s#deals/##;2s#\.webp##p' "$tmp/cles.txt")"
id3="$(sed -n '3s#deals/##;3s#\.webp##p' "$tmp/cles.txt")"
flaky="deals/$id3.webp"
absente="deals/xxabsente2.webp"
echo "$absente" >> "$tmp/cles.txt"

openssl req -x509 -newkey rsa:2048 -nodes -keyout "$tmp/cle.pem" -out "$tmp/cert.pem" -days 1 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
echo 204 > "$tmp/code"; : > "$tmp/journal"; port=18444
SIM_RACINE="$tmp/source" SIM_CLES="$tmp/cles.txt" SIM_FLAKY="$flaky" SIM_STATS="$tmp/stats" \
  python3 "$ici/taches-simulateur.py" "$port" "$tmp/cert.pem" "$tmp/cle.pem" "$tmp/journal" "$tmp/code" &
sim=$!
trap 'kill $sim 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -s -o /dev/null --cacert "$tmp/cert.pem" -X POST "https://localhost:$port/sonde" && break; sleep 0.5; done

export FWS_IMAGES_RACINE="$tmp/srv" FWS_IMAGES_ETAT="$tmp/etat" FWS_CA_ESSAI="$tmp/cert.pem" \
  FWS_SUPABASE_URL="https://localhost:$port" FWS_SUPABASE_CLE="cle-essai-ci" FWS_DEPOT="$tmp/depot" \
  FWS_IMAGES_VERROU="$tmp/verrou" FWS_CLE_AGE=/etc/fidwastafid/sauvegardes-age.pub FWS_IMAGES_CLES_SUPABASE="$tmp/cles.txt"
mkdir -p "$tmp/srv" "$tmp/depot"

echo "== choix explicite de la source des clés"
if "$images" copier production >/dev/null 2>"$tmp/err"; then ko "copie sans --cles acceptée"; fi
grep -q -- '--cles' "$tmp/err" || ko "message sans mention de --cles"
if "$images" copier production --cles inconnue >/dev/null 2>&1; then ko "--cles inconnue acceptée"; fi
ok "--cles <supabase|serveur> obligatoire"

echo "== les clés ne passent jamais par l'API Data de Supabase (schéma public retiré, 404 par construction)"
if grep -q 'rest/v1' "$images"; then ko "fws-images appelle encore /rest/v1"; fi
grep -q 'set session characteristics as transaction read only' "$images" && grep -q 'show transaction_read_only' "$images" || ko "lecture des clés non placée en lecture seule (set session characteristics + show transaction_read_only)"
ok "lecture des clés : connexion SQL en lecture seule, aucun appel /rest/v1"

echo "== copie depuis la production actuelle (Supabase, lecture seule)"
timeout 120 "$images" copier production --cles supabase > "$tmp/sortie" 2> "$tmp/trace" || { tail -n 40 "$tmp/trace" >&2; cat "$tmp/etat/production/../curl.err" 2>/dev/null; tail -n 5 "$tmp/journal" >&2; ko "copie en échec ou trop longue"; }
grep -q "^IMAGES|copiées|$valides\$" "$tmp/sortie" && grep -q '^IMAGES|manquantes|1 ' "$tmp/sortie" || { cat "$tmp/sortie"; ko "comptages inattendus"; }
for id in "$id1" "$id2" "$id3"; do
  d="$tmp/srv/images/${id:0:2}/$id.webp"
  [ -s "$d" ] || ko "$id non copiée dans ${id:0:2}/"
  [ "$(sha256sum < "$d")" = "$(sha256sum < "$tmp/source/deals/$id.webp")" ] || ko "$id : empreinte différente"
  [ "$(stat -c %a "$d")" = "640" ] || ko "$id : droits $(stat -c %a "$d")"
done
ok "$valides images copiées (dont une qui a répondu 503 puis 429), 1 manquante listée"
max="$(sed -n 's/^max=//p' "$tmp/stats")"; connexions="$(sed -n 's/^connexions=//p' "$tmp/stats")"
[ "$max" -le 8 ] || ko "plus de 8 téléchargements simultanés ($max)"
[ "$max" -ge 2 ] || ko "aucun parallélisme observé ($max)"
[ "$connexions" -le 12 ] || ko "connexions non réutilisées ($connexions connexions pour $valides images)"
ok "parallélisme $max (au plus 8), $connexions connexions pour $valides images (réutilisées)"
if ! grep -q "$flaky" "$tmp/etat/production/manquantes.txt" 2>/dev/null; then ok "image instable copiée après nouvel essai"; else ko "image instable déclarée manquante"; fi

echo "== relance : rien n'est retéléchargé"
timeout 300 "$images" copier production --cles supabase > "$tmp/sortie"
grep -q '^IMAGES|copiées|0$' "$tmp/sortie" || { cat "$tmp/sortie"; ko "la relance a recopié"; }
ok "relance : 0 copiée (requêtes conditionnelles)"

echo "== image remplacée à la source : recopiée"
webp "$tmp/source/deals/$id1.webp" 333; touch -d '+2 hours' "$tmp/source/deals/$id1.webp"
timeout 300 "$images" copier production --cles supabase > "$tmp/sortie"
grep -q '^IMAGES|copiées|1$' "$tmp/sortie" || { cat "$tmp/sortie"; ko "image remplacée non recopiée"; }
[ "$(sha256sum < "$tmp/srv/images/${id1:0:2}/$id1.webp")" = "$(sha256sum < "$tmp/source/deals/$id1.webp")" ] || ko "contenu non mis à jour"
ok "seule l'image remplacée est recopiée"

echo "== zéro clé : erreur"
cp "$tmp/cles.txt" "$tmp/cles.sauve"; : > "$tmp/cles.txt"
if "$images" copier production --cles supabase >/dev/null 2>&1; then ko "zéro image attendue acceptée"; fi
cp "$tmp/cles.sauve" "$tmp/cles.txt"
ok "zéro image attendue = erreur"

echo "== --cles serveur : clés de la base du serveur"
printf '%s\n' "deals/$id2.webp" > "$tmp/cles-serveur.txt"
FWS_IMAGES_CLES="$tmp/cles-serveur.txt" "$images" copier production --cles serveur --verifier > "$tmp/sortie"
grep -q '^IMAGES|attendues|1$' "$tmp/sortie" && grep -q '^IMAGES|manquantes|0 ' "$tmp/sortie" || { cat "$tmp/sortie"; ko "--cles serveur"; }
ok "--cles serveur lit la liste de la base du serveur"

echo "== fichier non WebP et clé sortante refusés"
printf 'GIF89a pas une image webp' > "$tmp/source/deals/yyzzzzzzzz.webp"
printf 'deals/yyzzzzzzzz.webp\n' >> "$tmp/cles.txt"
if "$images" copier production --cles supabase >/dev/null 2>&1; then ko "un fichier non WebP a été accepté"; fi
[ ! -e "$tmp/srv/images/yy/yyzzzzzzzz.webp" ] || ko "le fichier non WebP a été écrit"
sed -i '$d' "$tmp/cles.txt"
ok "refusés, rien d'écrit"

echo "== sauvegarde : espace libre, dossier de travail sous /srv, nettoyage, fichier modifié pendant la sauvegarde"
export FWS_IMAGES_SOURCE="$tmp/srv/images"
if FWS_IMAGES_ESPACE_LIBRE=1000 "$images" sauvegarde >/dev/null 2>"$tmp/err"; then ko "sauvegarde sans espace libre acceptée"; fi
grep -qi "espace" "$tmp/err" "$tmp/etat/derniere-erreur" 2>/dev/null || ko "message d'espace manquant"
[ ! -e "$tmp/srv/images-travail" ] || [ -z "$(ls -A "$tmp/srv/images-travail")" ] || ko "dossier de travail resté après refus"
ok "espace libre contrôlé avant de commencer"
# l'essai injecte, pendant la sauvegarde : une image ajoutée, une image remplacée, une image retirée
cat > "$tmp/hook.sh" <<HOOK
#!/usr/bin/env bash
ls -d "$tmp/srv/images-travail/fws-images."* >/dev/null 2>&1 || exit 7
[ -z "\$(ls -d /run/fws-images.* /tmp/fws-images.* 2>/dev/null)" ] || exit 8
printf 'RIFF\x24\x00\x00\x00WEBPVP8 nouvelle' > "$tmp/srv/images/ne/.tmp-neuve" && mv "$tmp/srv/images/ne/.tmp-neuve" "$tmp/srv/images/ne/neuveimage.webp"
printf 'RIFF\x24\x00\x00\x00WEBPVP8 remplacee' > "$tmp/srv/images/${id2:0:2}/$id2.webp"
HOOK
chmod +x "$tmp/hook.sh"; mkdir -p "$tmp/srv/images/ne"
FWS_IMAGES_HOOK_PENDANT="$tmp/hook.sh" "$images" sauvegarde
n0="$(find "$tmp/depot/images" -name 'images-n0-*.tar.age' | head -n1)"
[ -n "$n0" ] && [ "$(head -c 21 "$n0")" = "age-encryption.org/v1" ] || ko "sauvegarde complète absente ou non chiffrée"
[ -z "$(ls -A "$tmp/srv/images-travail" 2>/dev/null)" ] || ko "dossier de travail resté"
[ "$(find "$tmp/depot" -type f ! -name '*.age' ! -name '*.sha256' ! -name MANIFESTE | wc -l)" = "0" ] || ko "fichier en clair dans le dépôt"
ok "sauvegarde réussie malgré une image ajoutée et une remplacée pendant son déroulement ; dossier de travail sous /srv, nettoyé"
# échec (clé absente) : rien ne reste
if FWS_CLE_AGE="$tmp/absente.pub" "$images" sauvegarde >/dev/null 2>&1; then ko "sauvegarde sans clé acceptée"; fi
[ -z "$(ls -A "$tmp/srv/images-travail" 2>/dev/null)" ] || ko "dossier de travail resté après échec"
ok "nettoyage après échec"

echo "== chaîne entière : complète, puis incrémentales avec suppression, remplacement, ajout"
sleep 1
rm -f "$tmp/srv/images/${id3:0:2}/$id3.webp"
webp "$tmp/srv/images/${id1:0:2}/$id1.webp" 444
mkdir -p "$tmp/srv/images/zy"; webp "$tmp/srv/images/zy/zyaaaaaaaa.webp" 120
"$images" sauvegarde
sleep 1
rm -f "$tmp/srv/images/ne/neuveimage.webp"; webp "$tmp/srv/images/zy/zybbbbbbbb.webp" 90
"$images" sauvegarde
mapfile -t chaine < <("$images" chaine)
[ "${#chaine[@]}" -ge 3 ] || ko "chaîne de ${#chaine[@]} archive(s), 3 attendues"
case "${chaine[0]}" in *images-n0-*) ;; *) ko "la chaîne ne commence pas par une complète" ;; esac
mkdir "$tmp/clair"; arch=()
for a in "${chaine[@]}"; do age -d -i "$cle_privee" "$tmp/depot/$a" > "$tmp/clair/$(basename "$a").tar"; arch+=("$tmp/clair/$(basename "$a").tar"); done
"$images" restaurer "$tmp/restauration" "${arch[@]}"
diff -r "$tmp/srv/images" "$tmp/restauration" || ko "la restauration de la chaîne diffère de la source"
[ ! -e "$tmp/restauration/${id3:0:2}/$id3.webp" ] || ko "image supprimée toujours présente après restauration"
[ ! -e "$tmp/restauration/ne/neuveimage.webp" ] || ko "image supprimée (2e incrémentale) toujours présente"
if "$images" restaurer "$tmp/restauration" "${arch[@]}" >/dev/null 2>&1; then ko "restauration dans un dossier non vide acceptée"; fi
if "$images" restaurer "$tmp/restauration2" "${arch[@]:1}" >/dev/null 2>&1; then ko "chaîne sans complète acceptée"; fi
(cd "$tmp/depot" && sha256sum -c --quiet MANIFESTE) || ko "MANIFESTE incohérent"
ok "chaîne de ${#chaine[@]} archives restaurée à l'identique, suppressions comprises ; dossier non vide et chaîne sans complète refusés"

echo "== rotation"
mkdir -p "$tmp/rot/images"
for j in 30 29 20 19 9 8; do
  h="$(date -u -d "$j days ago" +%Y%m%dT%H%M%SZ)"
  if [ "$j" = 30 ] || [ "$j" = 20 ] || [ "$j" = 9 ]; then niv=n0; else niv=n1; fi
  touch "$tmp/rot/images/images-$niv-$h.tar.age"
done
"$images" rotation "$tmp/rot"
[ "$(find "$tmp/rot/images" -type f | wc -l)" = "4" ] || ko "rotation : 4 archives attendues"
ok "rotation de la chaîne"

echo "== alerte : aucune sauvegarde d'images réussie depuis 48 h"
export FWS_IMAGES_ETAT="$tmp/etat" FWS_TACHES_ACTIVE="$tmp/active"
# shellcheck source=/dev/null
. "$ici/../bin/fws-sante-images"
declare -A ANOM=()
rm -f "$tmp/active"; ANOM=(); images_anomalies "$(date +%s)"
[ "${#ANOM[@]}" -eq 0 ] || ko "alerte alors que les tâches ne sont pas activées"
: > "$tmp/active"; echo "$(( $(date +%s) - 47 * 3600 ))" > "$tmp/etat/derniere-sauvegarde"; ANOM=(); images_anomalies "$(date +%s)"
[ "${#ANOM[@]}" -eq 0 ] || ko "alerte à 47 h"
echo "$(( $(date +%s) - 49 * 3600 ))" > "$tmp/etat/derniere-sauvegarde"; ANOM=(); images_anomalies "$(date +%s)"
[ -n "${ANOM[images-sauvegarde]:-}" ] || ko "pas d'alerte à 49 h"
rm -f "$tmp/etat/derniere-sauvegarde"; ANOM=(); images_anomalies "$(date +%s)"
[ -n "${ANOM[images-sauvegarde]:-}" ] || ko "pas d'alerte sans aucune sauvegarde"
ok "alerte à 49 h et sans sauvegarde, aucune à 47 h ni tâches inactives"
echo "IMAGES|essai complet réussi"
