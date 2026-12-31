#!/usr/bin/env bash
# Construit l'image de récupération de la base (Dockerfile.base) et joue test-base.sh DEDANS : mêmes outils que sur le NAS.
#   bash ops/nas/tests/test-base-image.sh   (Docker requis)
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
docker build -q -f "$ICI/../Dockerfile.base" -t fidwastafid-base:test "$ICI/.." >/dev/null
# python3 : serveur factice de l'essai seulement, absent de l'image du NAS
MSYS_NO_PATHCONV=1 docker run --rm -v "$ICI/..":/nas:ro --entrypoint sh fidwastafid-base:test \
  -c 'cat /etc/alpine-release && apk add --no-cache -q python3 >/dev/null && bash /nas/tests/test-base.sh'
