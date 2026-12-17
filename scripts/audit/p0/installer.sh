#!/usr/bin/env bash
# Banc d'essai P-0 : installation chronométrée des outils sur le runner.
# Usage : installer.sh classique|vlm <dossier de sortie> [modèle Ollama]
# Écrit <sortie>/installation.json (secondes par composant).
set -euo pipefail
mode="$1"
out="$2"
modele="${3:-qwen2.5vl:7b}"
mkdir -p "$out"
declare -A t
chrono() { local nom="$1"; shift; local d; d=$(date +%s); "$@"; t[$nom]=$(( $(date +%s) - d )); }

chrono apt sudo apt-get install -y -q poppler-utils tesseract-ocr tesseract-ocr-fra
# PaddlePaddle n'a pas de paquet pour le Python par défaut du runner : Python 3.12 du cache d'outils du runner.
py312="$(ls -d /opt/hostedtoolcache/Python/3.12.*/x64/bin/python3 2>/dev/null | tail -1)"
chrono venv "${py312:-python3}" -m venv "$RUNNER_TEMP/venv"
"$RUNNER_TEMP/venv/bin/python" --version
pip="$RUNNER_TEMP/venv/bin/pip"
if [ "$mode" = classique ]; then
  chrono pip_base "$pip" install -q pymupdf pillow anthropic
  chrono pip_paddle "$pip" install -q paddlepaddle paddleocr
else
  chrono pip_base "$pip" install -q pymupdf pillow requests
  chrono ollama docker run -d --name ollama -p 11434:11434 -v "$RUNNER_TEMP/ollama:/root/.ollama" ollama/ollama
  chrono modele docker exec ollama ollama pull "$modele"
  docker exec ollama ollama list
  free -m
  df -h /
fi
tesseract --version | head -1
{
  echo "{"
  sep=""
  for k in "${!t[@]}"; do printf '%s"%s": %s' "$sep" "$k" "${t[$k]}"; sep=", "; done
  echo "}"
} > "$out/installation.json"
cat "$out/installation.json"
