#!/usr/bin/env bash
# acces-github-lancer.sh — lance acces-github-test.sh (PRIVE-1) dans un serveur jetable : conteneur Debian 13 avec son propre systemd
# et son propre Docker, sans accès au Docker de la machine. Marche sur un poste et sur un runner.
set -euo pipefail
racine="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
image=fws-essai-acces-github
nom="fws-essai-acces-github-$$"
version="$(sed -n 's/^COSIGN_VERSION=//p' "$racine/ops/vps/provision.sh")"
somme="$(sed -n 's/^COSIGN_SHA256=//p' "$racine/ops/vps/provision.sh")"
# sous Git Bash, les chemins du conteneur ne doivent pas être traduits
docker() { MSYS_NO_PATHCONV=1 command docker "$@"; }
tar -c -C "$racine/ops/vps/ci/acces-github" Dockerfile | docker build -q --build-arg "COSIGN_VERSION=$version" --build-arg "COSIGN_SHA256=$somme" -t "$image" - >/dev/null
trap 'docker rm -f -v "$nom" >/dev/null 2>&1 || true' EXIT
# l'état de départ (PR 422) et l'état essayé sont donnés par un tube : ni montage, ni .git à l'intérieur
DEPART=c76a559040a538cff3a5199c5ada03914a30f72b
docker run -d --name "$nom" --privileged --cgroupns=private --tmpfs /run --tmpfs /tmp "$image" >/dev/null
docker exec "$nom" mkdir -p /essai/depart /essai/nouveau
git -C "$racine" archive "$DEPART" ops | docker exec -i "$nom" tar -x -C /essai/depart
tar -c -C "$racine" ops | docker exec -i "$nom" tar -x -C /essai/nouveau
docker exec "$nom" bash /essai/nouveau/ops/vps/ci/acces-github-test.sh
