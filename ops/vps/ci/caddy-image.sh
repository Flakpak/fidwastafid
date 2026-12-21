#!/usr/bin/env bash
# caddy-image.sh — affiche l'image officielle de Caddy épinglée (amorçage et essais de référence).
# La version vit dans ops/caddy/version.env : c'est la SEULE définition (construction de l'image, CI, provision.sh).
# Refuse une référence qui n'est pas épinglée par version ET par condensat, ou dont la version n'est pas
# celle du plancher de la série.
set -euo pipefail
fichier="$(dirname "${BASH_SOURCE[0]}")/../../caddy/version.env"
ref="$(sed -n 's/^CADDY_AMORCAGE=//p' "$fichier")"
mini="$(sed -n 's/^CADDY_VERSION_MINI=//p' "$fichier")"
serie="$(sed -n 's/^CADDY_SERIE=//p' "$fichier")"
[[ "$ref" =~ ^caddy:[0-9]+\.[0-9]+\.[0-9]+-alpine@sha256:[0-9a-f]{64}$ ]] || { echo "image Caddy non épinglée (version x.y.z-alpine et sha256 exigés) : '$ref'" >&2; exit 1; }
[ "$ref" = "caddy:${mini}-alpine@${ref#*@}" ] || { echo "CADDY_AMORCAGE ($ref) ne correspond pas à CADDY_VERSION_MINI ($mini)" >&2; exit 1; }
case "$mini" in "$serie".*) ;; *) echo "CADDY_VERSION_MINI ($mini) hors de la série $serie" >&2; exit 1 ;; esac
printf '%s\n' "$ref"
