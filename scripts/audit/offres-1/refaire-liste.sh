#!/usr/bin/env bash
# refaire-liste.sh — refait la liste des offres à changer de rayon (OFFRES-1), le jour de la mise en ligne, sur le poste.
#   bash scripts/audit/offres-1/refaire-liste.sh        (Git Bash, à la racine du dépôt, branche feat/offres-1)
# Lit les archives des 30 dernières collectes (GitHub) et les offres en ligne (API publique de notre site) ; aucune enseigne, aucune base.
# Écrit packages/db/migrations-serveur/0004_rayons_offres_1.sql et docs/audits/OFFRES-1-rayons.md, à relire puis à commiter.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
AVANT=e9268f3   # dernier commit d'avant les règles d'OFFRES-1
T="$(mktemp -d)"; trap 'rm -rf "${T:?}"' EXIT
if command -v cygpath >/dev/null; then T="$(cygpath -m "$T")"; fi
mkdir -p "$T/archives" "$T/avant"

echo "1/4 archives des collectes"
gh run list --workflow pipeline-quotidien.yml --status completed -L 30 --json databaseId --jq '.[].databaseId' > "$T/runs"
[ -s "$T/runs" ] || { echo "aucune collecte trouvée" >&2; exit 1; }
# une collecte sans archive (échec, ou archive expirée) est sautée ; il en faut assez pour couvrir les offres en ligne
tr -d '\r' < "$T/runs" | xargs -P 6 -I{} sh -c 'gh run download "$1" -n "extractions-$1" -D "$2/archives/$1" 2>/dev/null || echo "   collecte $1 : pas d archive"' _ {} "$T"
n="$(find "$T/archives" -mindepth 1 -maxdepth 1 -type d | wc -l)"
[ "$n" -ge 7 ] || { echo "$n collecte(s) seulement : liste non refaite" >&2; exit 1; }
echo "   $n collectes"

echo "2/4 règles d'avant"
git show "$AVANT:apps/pipeline/_lib/categoriser.mjs" > "$T/avant/categoriser.mjs"
git show "$AVANT:packages/ingestion/lib/categories-origine.mjs" > "$T/avant/categories-origine.mjs"

echo "3/4 offres en ligne"
node --input-type=module - "$T/enligne.json" <<'JS'
import fs from "node:fs";
const offres = new Map();
let suite = null;
do {
  const r = await fetch(`https://fidwastafid.com/api/v1/deals?tri=recent&limit=100${suite ? `&cursor=${encodeURIComponent(suite)}` : ""}`);
  if (!r.ok) throw new Error(`HTTP ${r.status} sur notre API`);
  const j = await r.json();
  for (const d of j.data) offres.set(d.publicId, d);
  suite = j.nextCursor;
} while (suite);
if (offres.size === 0) throw new Error("aucune offre en ligne lue");
fs.writeFileSync(process.argv[2], JSON.stringify([...offres.values()]));
console.log(`   ${offres.size} offres`);
JS

echo "4/4 liste"
apps/pipeline/node_modules/.bin/tsx scripts/audit/offres-1/rejeu-categories.mjs "$T/archives" "$T/avant" "$T/changements.json" | cut -c1-240
node scripts/audit/offres-1/preparer-rayons.mjs "$T/changements.json" "$T/enligne.json" "$(node -p 'new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)')" "$T/archives"
git diff --stat -- packages/db/migrations-serveur docs/audits
