#!/usr/bin/env bash
# paquet-prive.sh — PRIVE-1 : garantit qu'un paquet d'images est PRIVÉ avant qu'une vraie image y soit envoyée.
#   bash ops/images/paquet-prive.sh ghcr.io/flakpak/fws-web        (docker déjà connecté à ghcr.io, droit d'écriture)
# 1. paquet absent : créé avec une image VIDE (étiquette « naissance », aucun fichier), seulement par un envoi sur main, car ce passage a
#    attendu le verdict de ci.yml (attendre-ci.mjs). Autre branche ou lancement à la demande (aucune attente) : rien n'est créé
#    (code 0, sans « prive=oui ») ;
# 2. il est lu SANS clé. Refusé : privé, code 0 et « prive=oui » dans GITHUB_OUTPUT. Lisible, ou réponse douteuse : code 1.
# Une vraie image n'est envoyée au paquet que si « prive=oui ».
# Pourquoi : la documentation de GitHub se contredit sur la visibilité d'un paquet créé par un workflow d'un dépôt public, et un paquet
# devenu public ne peut plus redevenir privé. Seule une image vide est donc exposée si le paquet naît public.
set -euo pipefail
image="${1:?image manquante}"
[[ "$image" =~ ^ghcr\.io/[a-z0-9-]+/[a-z0-9-]+$ ]] || { echo "image refusée : $image" >&2; exit 2; }
chemin="${image#ghcr.io/}"
temoin="$image:naissance"
if ! docker manifest inspect "$temoin" >/dev/null 2>&1; then
  if [ "${GITHUB_REF:-}" != "refs/heads/main" ] || [ "${GITHUB_EVENT_NAME:-}" != "push" ]; then
    echo "$image n'existe pas encore : seul un envoi sur main, essais réussis, peut le créer ; rien n'y est publié"; exit 0
  fi
  echo "création de $image avec une image vide"
  tar -c -T /dev/null | docker import - "$temoin" >/dev/null
  docker push -q "$temoin" >/dev/null
  docker rmi "$temoin" >/dev/null
  docker manifest inspect "$temoin" >/dev/null || { echo "$temoin illisible après sa création" >&2; exit 1; }
fi
prive() { echo "ok : $image est privé (lecture sans clé refusée, HTTP $code)"; if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "prive=oui" >> "$GITHUB_OUTPUT"; fi; }
corps="$(mktemp)"; trap 'rm -f "$corps"' EXIT
code="$(curl -sS --proto '=https' -m 20 -o "$corps" -w '%{http_code}' "https://ghcr.io/token?service=ghcr.io&scope=repository:$chemin:pull")" || code=000
case "$code" in
  401|403) prive; exit 0 ;;
  200) ;;
  *) echo "KO : visibilité de $image inconnue (HTTP $code) : rien n'y est publié" >&2; exit 1 ;;
esac
jeton="$(jq -r '.token // empty' "$corps")"
code="$(printf 'header = "Authorization: Bearer %s"\nheader = "Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json"\n' "$jeton" \
  | curl -sS --proto '=https' -I -m 20 -o /dev/null -w '%{http_code}' -K - "https://ghcr.io/v2/$chemin/manifests/naissance")" || code=000
case "$code" in
  401|403) prive ;;
  200) echo "KO : $image est PUBLIC : aucune vraie image n'y est publiée. Supprimer ce paquet (il ne contient qu'une image vide), puis recommencer une fois le dépôt privé" >&2; exit 1 ;;
  *) echo "KO : visibilité de $image inconnue (HTTP $code) : rien n'y est publié" >&2; exit 1 ;;
esac
