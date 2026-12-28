#!/usr/bin/env bash
# Liste des rayons Bringo (SOURCES-2) : artefact « bringo-rayons » du dernier inventaire réussi sur main, posé dans apps/pipeline.
# Le cache GitHub ne sert plus : plein, il évinçait la liste. Rien de trouvé : code 0, le collecteur prend la liste du dépôt
# et le signale sur Discord (chargerListe, scraper-bringo.mjs). Jeton du run seulement (actions: read), aucun secret.
set -euo pipefail
rm -f apps/pipeline/bringo-rayons.txt
run="$(gh run list --workflow bringo-inventaire.yml --branch main --status success --limit 1 --json databaseId --jq '.[0].databaseId // empty')" || run=""
if [ -z "$run" ]; then
  echo "::warning::Aucun inventaire Bringo réussi trouvé."
elif gh run download "$run" --name bringo-rayons --dir apps/pipeline; then
  echo "Liste de l'inventaire $run."
else
  echo "::warning::Inventaire Bringo $run : liste introuvable (artefact absent ou expiré)."
fi
