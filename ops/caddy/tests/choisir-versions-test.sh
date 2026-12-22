#!/usr/bin/env bash
# choisir-versions-test.sh — une version publiée il y a moins de 48 h n'est pas prise ; sans version assez ancienne, rien n'est relevé.
# Un faux `go` sert des versions et des dates fixes ; l'heure est simulée (FWS_MAINTENANT).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }

mkdir "$tmp/bin"
cat > "$tmp/bin/go" <<'EOF'
#!/bin/sh
# go list -m -versions M   |   go list -m -json M@V
if [ "$3" = "-versions" ]; then
  case "$4" in
    exemple.org/recent) echo "$4 v1.0.0 v1.1.0 v1.2.0-rc.1" ;;
    exemple.org/mixte) echo "$4 v1.0.0 v1.1.0 v1.2.0" ;;
    exemple.org/ancien) echo "$4 v0.9.0 v1.0.0" ;;
  esac
else
  case "$4" in
    exemple.org/recent@v1.0.0) t="2026-12-20T09:00:00Z" ;;   # il y a 3 h
    exemple.org/recent@v1.1.0) t="2026-12-19T12:00:00Z" ;;   # il y a 24 h
    exemple.org/mixte@v1.2.0) t="2026-12-19T10:00:01Z" ;;    # il y a 25 h
    exemple.org/mixte@v1.1.0) t="2026-12-17T12:00:00Z" ;;    # il y a 72 h
    exemple.org/mixte@v1.0.0) t="2026-12-01T12:00:00Z" ;;
    exemple.org/ancien@v1.0.0) t="2026-11-01T00:00:00.123456Z" ;;
  esac
  printf '{\n\t"Path": "x",\n\t"Version": "v",\n\t"Time": "%s"\n}\n' "$t"
fi
EOF
chmod +x "$tmp/bin/go"
printf '# commentaire\nexemple.org/recent\nexemple.org/mixte\nexemple.org/ancien\n' > "$tmp/liste.txt"
maintenant="$(date -u -d '2026-12-20 12:00:00' +%s)"
sortie="$(PATH="$tmp/bin:$PATH" FWS_MAINTENANT="$maintenant" sh choisir-versions.sh "$tmp/liste.txt" 2>"$tmp/erreurs")"

grep -q '^exemple.org/mixte v1.1.0 2026-12-17T12:00:00Z$' <<<"$sortie" && ok "publiée il y a 25 h (v1.2.0) : non prise ; la dernière de plus de 48 h (v1.1.0) est prise" || ko "mixte : $sortie"
! grep -q 'v1.2.0' <<<"$sortie" && ok "aucune version de moins de 48 h dans le résultat" || ko "version récente prise"
if grep -q '^exemple.org/recent' <<<"$sortie"; then ko "recent : une version de moins de 48 h a été prise"; else ok "toutes les versions de moins de 48 h : rien n'est relevé (version fixée par Caddy conservée)"; fi
grep -q 'exemple.org/recent' "$tmp/erreurs" && ok "le choix de conserver la version de Caddy est dit" || ko "message absent"
grep -q '^exemple.org/ancien v1.0.0 2026-11-01T00:00:00.123456Z$' <<<"$sortie" && ok "date avec fraction de seconde lue" || ko "ancien : $sortie"
# à la limite exacte de 48 h, la version est prise ; une seconde de moins, non
pile="$(PATH="$tmp/bin:$PATH" FWS_MAINTENANT="$(date -u -d '2026-12-21 12:00:00' +%s)" sh choisir-versions.sh "$tmp/liste.txt" 2>/dev/null)"
grep -q '^exemple.org/recent v1.1.0' <<<"$pile" && ok "à 48 h pile (v1.1.0 du 19/12 à 12:00 le 21/12 à 12:00) : prise" || ko "limite de 48 h"
avant="$(PATH="$tmp/bin:$PATH" FWS_MAINTENANT="$(( $(date -u -d '2026-12-21 12:00:00' +%s) - 1 ))" sh choisir-versions.sh "$tmp/liste.txt" 2>/dev/null)"
if grep -q '^exemple.org/recent' <<<"$avant"; then ko "limite : prise une seconde trop tôt"; else ok "une seconde avant les 48 h : non prise"; fi
echo "choisir-versions : tout est passé"
