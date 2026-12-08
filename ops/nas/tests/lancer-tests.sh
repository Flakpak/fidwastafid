#!/usr/bin/env bash
# Construit l'image et lance les tests dans un conteneur jetable (Docker requis).
#   bash ops/nas/tests/lancer-tests.sh
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
docker build -q -t fidwastafid-sauvegarde:test "$ICI/.." >/dev/null
# MSYS_NO_PATHCONV : Git Bash sous Windows ne doit pas réécrire les chemins du conteneur.
MSYS_NO_PATHCONV=1 docker run --rm -v "$ICI":/tests:ro --entrypoint sh fidwastafid-sauvegarde:test \
  -c 'apk add --no-cache -q zip >/dev/null && bash /tests/test.sh'
