#!/usr/bin/env bash
# Audit P-GEN-0, phase 1 : présence d'une couche texte et de prix, page par page (poppler).
# Diagnostic des sources seulement ; le tri de l'essai est celui de methode.py.
# Usage : couche.sh <dossier des PDF> → <dossier>/couche.json
set -euo pipefail
d="$1"
prix='[0-9]{1,5}([.,][0-9]{2})?[[:space:]]*(DH|Dhs|DHS|MAD|Dh)\b|[0-9]{1,5}[.,][0-9]{2}'
{
  echo "["
  sep=""
  for f in "$d"/*.pdf; do
    pages=$(pdfinfo "$f" 2>/dev/null | awk '/^Pages:/{print $2}')
    [ -z "$pages" ] && pages=0
    texte=0; avecprix=0
    for p in $(seq 1 "$pages"); do
      t=$(pdftotext -f "$p" -l "$p" -layout "$f" - 2>/dev/null || true)
      n=$(printf '%s' "$t" | tr -d '[:space:]' | wc -c)
      [ "$n" -ge 20 ] && texte=$((texte+1))
      printf '%s' "$t" | grep -Eq "$prix" && avecprix=$((avecprix+1))
    done
    printf '%s{"fichier":"%s","pages":%s,"pages_texte":%s,"pages_prix":%s}\n' "$sep" "$(basename "$f")" "$pages" "$texte" "$avecprix"
    sep=","
  done
  echo "]"
} > "$d/couche.json"
cat "$d/couche.json"
