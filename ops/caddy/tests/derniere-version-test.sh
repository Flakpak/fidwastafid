#!/usr/bin/env bash
# derniere-version-test.sh — choix de la version de Caddy à reconstruire, avec des publications simulées (aucun réseau).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }
serie="$(sed -n 's/^CADDY_SERIE=//p' version.env)"; mini="$(sed -n 's/^CADDY_VERSION_MINI=//p' version.env)"

export FWS_MAINTENANT=2026-12-28T12:00:00Z
publications() { # tag:prerelease[:date] ...
  local premier=1
  printf '['
  for t in "$@"; do
    [ "$premier" = 1 ] || printf ','
    premier=0
    nom="${t%%:*}"; pre="${t#*:}"
    pre="${pre%%:*}"; date="$(sed -n 's/^[^:]*:[^:]*:\(..*\)$/\1/p' <<<"$t")"
    printf '{"tag_name":"%s","prerelease":%s,"draft":false,"published_at":"%s"}' "$nom" "$pre" "${date:-2026-01-01T00:00:00Z}"
  done
  printf ']'
}

publications "v${serie}.99:false" "v${serie}.100:false" "v${serie}.101-beta.1:true" "v9.9.9:false" "v2.9.0:false" > "$tmp/a.json"
[ "$(FWS_PUBLICATIONS_JSON="$tmp/a.json" bash derniere-version.sh)" = "${serie}.100" ] && ok "la plus haute de la série (tri par version, pas par texte), sans préversion ni autre série" || ko "plus haute de la série"

publications "v9.9.9:false" "v2.9.0:false" > "$tmp/b.json"
if FWS_PUBLICATIONS_JSON="$tmp/b.json" bash derniere-version.sh >/dev/null 2>&1; then ko "aucune version de la série : doit échouer"; else ok "aucune version de la série : échec explicite"; fi

publications "v${serie}.0:false" > "$tmp/c.json"
if FWS_PUBLICATIONS_JSON="$tmp/c.json" bash derniere-version.sh >/dev/null 2>&1; then ko "sous le plancher ($mini) : doit échouer"; else ok "version sous le plancher ($mini) : refusée"; fi

publications "v${serie}.99:false" "v${serie}.100:false:2026-12-26T12:00:00Z" > "$tmp/d.json"
[ "$(FWS_PUBLICATIONS_JSON="$tmp/d.json" bash derniere-version.sh)" = "${serie}.99" ] && ok "publiée depuis deux jours : la précédente est gardée" || ko "âge minimal"
[ "$(FWS_AGE_MINI=0 FWS_PUBLICATIONS_JSON="$tmp/d.json" bash derniere-version.sh)" = "${serie}.100" ] && ok "correctif de sécurité (âge 0) : prise tout de suite" || ko "âge 0"
[ "$(FWS_MAINTENANT=2026-12-29T12:00:00Z FWS_PUBLICATIONS_JSON="$tmp/d.json" bash derniere-version.sh)" = "${serie}.100" ] && ok "trois jours exactement : admise" || ko "trois jours"
publications "v${serie}.100:false:2026-12-28T11:00:00Z" > "$tmp/e.json"
if FWS_PUBLICATIONS_JSON="$tmp/e.json" bash derniere-version.sh >/dev/null 2>&1; then ko "toutes trop récentes : doit échouer"; else ok "toutes trop récentes : échec explicite"; fi
if FWS_AGE_MINI=x FWS_PUBLICATIONS_JSON="$tmp/a.json" bash derniere-version.sh >/dev/null 2>&1; then ko "âge invalide : doit échouer"; else ok "âge invalide : refusé"; fi
echo "derniere-version : tout est passé"
