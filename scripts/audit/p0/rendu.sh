#!/usr/bin/env bash
# Banc d'essai P-0 : pour chaque catalogue téléchargé, nombre de pages, couche
# texte page par page (caractères non blancs), images incluses par page, et
# rendu JPEG à 150 dpi de chaque page (choix de l'échantillon).
# Usage : rendu.sh <dossier des PDF> <dossier de sortie>
set -euo pipefail
src="$1"
out="$2"
mkdir -p "$out"
cp "$src/catalogues.json" "$src/journal.jsonl" "$out/"
for pdf in "$src"/*.pdf; do
  id="$(basename "$pdf" .pdf)"
  mkdir -p "$out/$id"
  pages="$(pdfinfo "$pdf" | awk '/^Pages:/{print $2}')"
  taille="$(pdfinfo "$pdf" | awk -F': *' '/^Page size:/{print $2}')"
  echo "$id : $pages pages ($taille)"
  for p in $(seq 1 "$pages"); do
    car="$(pdftotext -f "$p" -l "$p" "$pdf" - | tr -d '[:space:]' | wc -c)"
    img="$(pdfimages -f "$p" -l "$p" -list "$pdf" | tail -n +3 | wc -l)"
    echo "$id $p $car $img" >> "$out/pages.txt"
  done
  pdftoppm -r 150 -jpeg -jpegopt quality=80 "$pdf" "$out/$id/p"
done
cat "$out/pages.txt"

# Essai à blanc du banc (sans Haiku) sur la page 3 de chaque catalogue : aucune
# requête de plus vers l'enseigne, sert à corriger les scripts avant le banc.
ici="$(cd "$(dirname "$0")" && pwd)"
python3 -m py_compile "$ici/banc.py"
spec=""
for pdf in "$src"/*.pdf; do spec="$spec$(basename "$pdf" .pdf):3;"; done
bash "$ici/installer.sh" classique "$out/blanc" || echo "::warning::installation en échec"
P0_SANS_E=1 "$RUNNER_TEMP/venv/bin/python" -I "$ici/banc.py" classique "$src" "$out/blanc" "$spec" || echo "::warning::essai à blanc en échec"
rm -rf "$out/blanc/travail"
