#!/usr/bin/env bash
# caddy-verifier-test.sh — essai de la preuve « image, condensat et version de Caddy en service » de verifier.sh (CADDY-3).
# Un vrai conteneur de l'image épinglée dans compose-fws.yml (la même que la production) sert de « Caddy en service » ;
# verifier.sh --caddy-version le lit contre des Compose de comparaison (aucun accès au serveur).
#   usage : bash ops/vps/ci/caddy-verifier-test.sh
set -uo pipefail
RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
VERIF="$RACINE/ops/vps/verifier.sh"
IMAGE="$(bash "$RACINE/ops/vps/ci/caddy-image.sh")"
NUM="${IMAGE#caddy:}"; NUM="${NUM%%-*}"                 # x.y.z épinglé
CONDENSAT="${IMAGE#*@sha256:}"
C=fws-caddy-essai
TMP="$(mktemp -d)"
KO=0
nettoyer() { docker rm -f "$C" >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap nettoyer EXIT

compose() { # fichier image
  printf 'name: fws\nservices:\n  web:\n    image: ghcr.io/flakpak/fidwastafid-web:main\n  caddy:\n    image: %s\n    restart: unless-stopped\n' "$2" > "$1"
}
attendre() { # description attendu_rc motif...  (la sortie est dans $TMP/sortie)
  local desc="$1" rc_attendu="$2" rc="$3"; shift 3
  local bon=0
  [ "$rc" -eq "$rc_attendu" ] || bon=1
  for m in "$@"; do grep -q -- "$m" "$TMP/sortie" || bon=1; done
  if [ "$bon" -eq 0 ]; then echo "[OK] $desc (code $rc)"; else echo "[KO] $desc (code $rc)"; cat "$TMP/sortie"; KO=$((KO + 1)); fi
}
lire() { bash "$VERIF" --caddy-version "$@" > "$TMP/sortie" 2>&1; echo $?; }

echo "== Image essayée : $IMAGE (version $NUM)"
docker pull --quiet "$IMAGE" >/dev/null
docker run -d --name "$C" "$IMAGE" sleep 600 >/dev/null

compose "$TMP/ok.yml" "$IMAGE"
rc="$(lire "$C" "$TMP/ok.yml")"
attendre "image et version conformes au Compose : aucun échec" 0 "$rc" "PREUVE|site_caddy_image|OK|" "PREUVE|site_caddy_version|OK|caddy version : v$NUM" "$CONDENSAT"

compose "$TMP/autre.yml" "caddy:2.10-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d"
rc="$(lire "$C" "$TMP/autre.yml")"
attendre "Compose d'une autre version : image et version en échec" 2 "$rc" "PREUVE|site_caddy_image|KO|" "PREUVE|site_caddy_version|KO|"

compose "$TMP/condensat.yml" "caddy:$NUM-alpine@sha256:$(printf '0%.0s' $(seq 1 64))"
rc="$(lire "$C" "$TMP/condensat.yml")"
attendre "bon numéro de version mais autre condensat : image en échec, version conforme" 1 "$rc" "PREUVE|site_caddy_image|KO|" "PREUVE|site_caddy_version|OK|"

compose "$TMP/etiquette.yml" "caddy:${NUM%.*}-alpine"
rc="$(lire "$C" "$TMP/etiquette.yml")"
attendre "étiquette ${NUM%.*}-alpine seule : version conforme (préfixe), image différente donc en échec" 1 "$rc" "PREUVE|site_caddy_image|KO|" "PREUVE|site_caddy_version|OK|"

# SEC-AUTO-1 : Compose sur l'étiquette locale fws-caddy:actuel (image installée par fws-caddy-deployer)
docker tag "$IMAGE" fws-caddy:actuel
compose "$TMP/etiq-locale.yml" "fws-caddy:actuel"
printf 'CADDY_SERIE=%s\n' "${NUM%.*}" > "$TMP/serie-ok.env"
printf 'CADDY_SERIE=9.9\n' > "$TMP/serie-autre.env"
rc="$(FWS_CADDY_VERSION_ENV="$TMP/serie-ok.env" lire "$C" "$TMP/etiq-locale.yml")"
attendre "étiquette fws-caddy:actuel, bonne série : image et version conformes" 0 "$rc" "PREUVE|site_caddy_image|OK|" "PREUVE|site_caddy_version|OK|"
rc="$(FWS_CADDY_VERSION_ENV="$TMP/serie-autre.env" lire "$C" "$TMP/etiq-locale.yml")"
attendre "étiquette fws-caddy:actuel, autre série : version en échec" 1 "$rc" "PREUVE|site_caddy_image|OK|" "PREUVE|site_caddy_version|KO|"
docker rmi fws-caddy:actuel >/dev/null 2>&1 || true
rc="$(FWS_CADDY_VERSION_ENV="$TMP/serie-ok.env" lire "$C" "$TMP/etiq-locale.yml")"
attendre "étiquette fws-caddy:actuel absente : image en échec" 1 "$rc" "PREUVE|site_caddy_image|KO|"

rc="$(lire "fws-caddy-absent" "$TMP/ok.yml")"
attendre "conteneur absent : image et version en échec" 2 "$rc" "PREUVE|site_caddy_image|KO|" "PREUVE|site_caddy_version|KO|"

echo "CADDY|verifier|$([ "$KO" -eq 0 ] && echo "essai réussi" || echo "$KO écart(s)")"
[ "$KO" -eq 0 ]
