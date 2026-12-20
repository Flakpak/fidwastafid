#!/usr/bin/env bash
# Essai des images sur disque (DATA-4b) : copie depuis un « Supabase » simulé (HTTPS local), relance, refus des
# fichiers qui ne sont pas des WebP, sauvegarde chiffrée incrémentale, restauration en chaîne, rotation.
#   usage (root, CI) : images-test.sh <clé privée age d'essai>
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

# trois images valides, une non-WebP, une absente à la source, une clé de forme interdite
mkdir -p "$tmp/source/deals"
alphabet=23456789abcdefghijkmnpqrstuvwxyz
id1=ab${alphabet:0:8}; id2=cd${alphabet:8:8}; id3=zz${alphabet:16:8}; id4=yy${alphabet:4:8}; id5=xx${alphabet:2:8}
for id in "$id1" "$id2" "$id3"; do { printf 'RIFF\x24\x00\x00\x00WEBPVP8 '; head -c 200 /dev/urandom; } > "$tmp/source/deals/$id.webp"; done
printf 'GIF89a pas une image webp' > "$tmp/source/deals/$id4.webp"
printf 'deals/%s.webp\n' "$id1" "$id2" "$id3" "$id5" > "$tmp/cles-valides.txt"
cp "$tmp/cles-valides.txt" "$tmp/cles-avec-non-webp.txt"; printf 'deals/%s.webp\n' "$id4" >> "$tmp/cles-avec-non-webp.txt"
cp "$tmp/cles-valides.txt" "$tmp/cles-interdites.txt"; printf 'deals/../../etc/passwd.webp\n' >> "$tmp/cles-interdites.txt"

openssl req -x509 -newkey rsa:2048 -nodes -keyout "$tmp/cle.pem" -out "$tmp/cert.pem" -days 1 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
echo 204 > "$tmp/code"; : > "$tmp/journal"; port=18444
SIM_RACINE="$tmp/source" python3 "$ici/taches-simulateur.py" "$port" "$tmp/cert.pem" "$tmp/cle.pem" "$tmp/journal" "$tmp/code" &
sim=$!
trap 'kill $sim 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -s -o /dev/null --cacert "$tmp/cert.pem" -X POST "https://localhost:$port/sonde" && break; sleep 0.5; done

export FWS_IMAGES_RACINE="$tmp/srv" FWS_IMAGES_ETAT="$tmp/etat" FWS_CA_ESSAI="$tmp/cert.pem" \
  FWS_SUPABASE_URL="https://localhost:$port" FWS_SUPABASE_CLE="cle-essai-ci" FWS_DEPOT="$tmp/depot" \
  FWS_IMAGES_VERROU="$tmp/verrou" FWS_IMAGES_TRAVAIL="$tmp" FWS_CLE_AGE=/etc/fidwastafid/sauvegardes-age.pub
mkdir -p "$tmp/srv" "$tmp/depot"

echo "== copie Supabase → disque"
FWS_IMAGES_CLES="$tmp/cles-valides.txt" "$images" copier production > "$tmp/sortie"
grep -q '^IMAGES|copiées|3$' "$tmp/sortie" && grep -q '^IMAGES|manquantes|1 ' "$tmp/sortie" || { cat "$tmp/sortie"; ko "comptages inattendus"; }
for id in "$id1" "$id2" "$id3"; do
  d="$tmp/srv/images/${id:0:2}/$id.webp"
  [ -s "$d" ] || ko "$id non copiée dans le sous-dossier ${id:0:2}"
  [ "$(sha256sum < "$d")" = "$(sha256sum < "$tmp/source/deals/$id.webp")" ] || ko "$id : empreinte différente"
  [ "$(stat -c %a "$d")" = "640" ] || ko "$id : droits $(stat -c %a "$d") au lieu de 640"
done
grep -q "deals/$id5.webp" "$tmp/etat/production/manquantes.txt" || ko "image manquante non listée"
[ "$(find "$tmp/srv/images" -name '.tmp-*' -o -name '.copie.*' | wc -l)" = "0" ] || ko "fichier temporaire resté"
[ "$(wc -l < "$tmp/etat/production/empreintes.tsv")" = "3" ] || ko "empreintes : 3 lignes attendues"
ok "3 images copiées (sous-dossier, SHA-256, droits 0640), 1 manquante listée, rien d'écrit à la source"
FWS_IMAGES_CLES="$tmp/cles-valides.txt" "$images" copier production > "$tmp/sortie"
grep -q '^IMAGES|copiées|0$' "$tmp/sortie" && grep -q '^IMAGES|déjà présentes|3$' "$tmp/sortie" || { cat "$tmp/sortie"; ko "la relance a recopié"; }
ok "relance : 0 copiée, 3 déjà présentes"
FWS_IMAGES_CLES="$tmp/cles-valides.txt" "$images" copier production --verifier > "$tmp/sortie"
grep -q '^IMAGES|manquantes|1 ' "$tmp/sortie" || ko "vérification : comptage inattendu"
ok "vérification sans téléchargement"
if FWS_IMAGES_CLES="$tmp/cles-avec-non-webp.txt" "$images" copier production >/dev/null; then ko "un fichier non WebP a été accepté"; fi
[ ! -e "$tmp/srv/images/${id4:0:2}/$id4.webp" ] || ko "le fichier non WebP a été écrit"
if FWS_IMAGES_CLES="$tmp/cles-interdites.txt" "$images" copier production >/dev/null; then ko "une clé de forme interdite a été acceptée"; fi
ok "fichier non WebP et clé sortante refusés (erreur, rien d'écrit)"

echo "== sauvegarde chiffrée incrémentale"
export FWS_IMAGES_SOURCE="$tmp/srv/images"
"$images" sauvegarde
n0="$(find "$tmp/depot/images" -name 'images-n0-*.tar.age' | head -n1)"
[ -n "$n0" ] && [ "$(head -c 21 "$n0")" = "age-encryption.org/v1" ] || ko "sauvegarde complète absente ou non chiffrée"
[ "$(find "$tmp/depot" -type f ! -name '*.age' ! -name '*.sha256' ! -name MANIFESTE | wc -l)" = "0" ] || ko "fichier en clair dans le dépôt"
nouvelle=ee${alphabet:10:8}
mkdir -p "$tmp/srv/images/ee"; { printf 'RIFF\x24\x00\x00\x00WEBPVP8 '; head -c 100 /dev/urandom; } > "$tmp/srv/images/ee/$nouvelle.webp"
sleep 1
"$images" sauvegarde
n1="$(find "$tmp/depot/images" -name 'images-n1-*.tar.age' | head -n1)"
[ -n "$n1" ] || ko "sauvegarde incrémentale absente"
age -d -i "$cle_privee" "$n1" > "$tmp/n1.tar"
tar -tf "$tmp/n1.tar" > "$tmp/n1.liste"
grep -q "$nouvelle.webp" "$tmp/n1.liste" || ko "l'incrémentale ne contient pas la nouvelle image"
[ "$(grep -c "${id1}.webp" "$tmp/n1.liste" || true)" = "0" ] || ko "l'incrémentale contient une image inchangée"
(cd "$tmp/depot" && sha256sum -c --quiet MANIFESTE && grep -q ' images/images-n0-' MANIFESTE && grep -q ' images/images-n1-' MANIFESTE) || ko "MANIFESTE incohérent"
mkdir "$tmp/restauration"
for a in "$n0" "$n1"; do age -d -i "$cle_privee" "$a" | tar -xf - --listed-incremental=/dev/null -C "$tmp/restauration"; done
diff -r "$tmp/srv/images" "$tmp/restauration" || ko "la restauration en chaîne diffère de la source"
ok "complète + incrémentale chiffrées, MANIFESTE à jour, restauration en chaîne identique à la source"

echo "== rotation"
mkdir -p "$tmp/rot/images"
for j in 30 29 20 19 9 8; do
  h="$(date -u -d "$j days ago" +%Y%m%dT%H%M%SZ)"
  if [ "$j" = 30 ] || [ "$j" = 20 ] || [ "$j" = 9 ]; then niv=n0; else niv=n1; fi
  touch "$tmp/rot/images/images-$niv-$h.tar.age"
done
"$images" rotation "$tmp/rot"
[ "$(find "$tmp/rot/images" -type f | wc -l)" = "4" ] || ko "rotation : 4 archives attendues, $(find "$tmp/rot/images" -type f | wc -l) restantes"
ok "rotation : la dernière complète au-delà de 14 jours et sa chaîne sont gardées, les plus anciennes retirées"
echo "IMAGES|essai complet réussi"
