#!/usr/bin/env bash
# caddy-image.sh — affiche la référence de l'image Caddy du service « caddy » de compose-fws.yml.
# C'est la SEULE définition de la version de Caddy : la CI (ops-vps.yml, caddy-essai.yml) la lit ici.
# Refuse une référence qui n'est pas épinglée par version ET par condensat.
set -euo pipefail
fichier="$(dirname "${BASH_SOURCE[0]}")/../etc/compose-fws.yml"
ref="$(awk '/^  caddy:/ {dans=1; next} dans && /^  [a-z]/ {dans=0} dans && $1 == "image:" {print $2; exit}' "$fichier")"
[[ "$ref" =~ ^caddy:[0-9]+\.[0-9]+\.[0-9]+-alpine@sha256:[0-9a-f]{64}$ ]] || { echo "image Caddy non épinglée (version x.y.z-alpine et sha256 exigés) : '$ref'" >&2; exit 1; }
printf '%s\n' "$ref"
