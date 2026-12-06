#!/usr/bin/env bash
# Essai P-0b : installation chronométrée des outils gratuits sur le runner GitHub.
# Aucune API payante : couche texte (poppler), PaddleOCR et EasyOCR exécutés localement.
# Usage : installer-b.sh <dossier de sortie>  → <sortie>/installation.json (secondes par composant)
set -euo pipefail
out="$1"
mkdir -p "$out"
declare -A t
chrono() { local nom="$1"; shift; local d; d=$(date +%s); "$@"; t[$nom]=$(( $(date +%s) - d )); }

chrono apt sudo apt-get install -y -q poppler-utils
# PaddlePaddle n'a pas de paquet pour le Python par défaut du runner : Python 3.12 du cache d'outils (comme P-0).
py312="$(ls -d /opt/hostedtoolcache/Python/3.12.*/x64/bin/python3 2>/dev/null | tail -1)"
chrono venv "${py312:-python3}" -m venv "$RUNNER_TEMP/venv"
"$RUNNER_TEMP/venv/bin/python" --version
pip="$RUNNER_TEMP/venv/bin/pip"
chrono pip_base "$pip" install -q pymupdf pillow
chrono pip_paddle "$pip" install -q paddlepaddle paddleocr
# EasyOCR : torch pour processeur seul (index officiel PyTorch), sans le paquet OpenCV d'EasyOCR
# pour ne pas écraser celui de PaddleOCR (cv2 déjà présent).
chrono pip_torch "$pip" install -q torch torchvision --index-url https://download.pytorch.org/whl/cpu
chrono pip_easyocr "$pip" install -q --no-deps easyocr
chrono pip_easyocr_deps "$pip" install -q scipy scikit-image python-bidi PyYAML Shapely pyclipper ninja
"$RUNNER_TEMP/venv/bin/python" -c "import cv2, easyocr, paddleocr, fitz; print('cv2', cv2.__version__)"
"$pip" freeze | grep -iE '^(paddlepaddle|paddleocr|easyocr|torch|torchvision|pymupdf|pillow|opencv[^=]*)==' || true
{
  echo "{"
  sep=""
  for k in "${!t[@]}"; do printf '%s"%s": %s' "$sep" "$k" "${t[$k]}"; sep=", "; done
  echo "}"
} > "$out/installation.json"
cat "$out/installation.json"
