#!/usr/bin/env bash
# derniere-version-test.sh — choix de la version de Caddy à reconstruire, avec des publications simulées (aucun réseau).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }
serie="$(sed -n 's/^CADDY_SERIE=//p' version.env)"; mini="$(sed -n 's/^CADDY_VERSION_MINI=//p' version.env)"

publications() { # tag:prerelease ...
  local premier=1
  printf '['
  for t in "$@"; do
    [ "$premier" = 1 ] || printf ','
    premier=0
    printf '{"tag_name":"%s","prerelease":%s,"draft":false}' "${t%%:*}" "${t##*:}"
  done
  printf ']'
}

publications "v${serie}.99:false" "v${serie}.100:false" "v${serie}.101-beta.1:true" "v9.9.9:false" "v2.9.0:false" > "$tmp/a.json"
[ "$(FWS_PUBLICATIONS_JSON="$tmp/a.json" bash derniere-version.sh)" = "${serie}.100" ] && ok "la plus haute de la série (tri par version, pas par texte), sans préversion ni autre série" || ko "plus haute de la série"

publications "v9.9.9:false" "v2.9.0:false" > "$tmp/b.json"
if FWS_PUBLICATIONS_JSON="$tmp/b.json" bash derniere-version.sh >/dev/null 2>&1; then ko "aucune version de la série : doit échouer"; else ok "aucune version de la série : échec explicite"; fi

publications "v${serie}.0:false" > "$tmp/c.json"
if FWS_PUBLICATIONS_JSON="$tmp/c.json" bash derniere-version.sh >/dev/null 2>&1; then ko "sous le plancher ($mini) : doit échouer"; else ok "version sous le plancher ($mini) : refusée"; fi
echo "derniere-version : tout est passé"
