// OFFRES-1, partie B : rejeu des règles de catégorie sur des archives d'extraction, ancienne règle contre nouvelle.
// Usage : tsx scripts/audit/offres-1/rejeu-categories.mjs <dossier des archives> <dossier de l'ancien _lib> [sortie.json]
// Lecture de fichiers seulement : ni réseau, ni base. Sources qui ne passent pas par ces règles : ignorées.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mapCategorie as apres } from "../../../apps/pipeline/_lib/categoriser.mjs";
import { categoriser } from "../../../apps/pipeline/_lib/collecteSrc5.mjs";
import { categorieOrigine } from "../../../packages/ingestion/lib/categories-origine.mjs";
import { SOURCES_SRC5 } from "../../../packages/ingestion/lib/sourcesSrc5.mjs";
import { SOURCES_SRC6 } from "../../../packages/ingestion/lib/sourcesSrc6.mjs";
import { SOURCES_SRC8 } from "../../../packages/ingestion/lib/sourcesSrc8.mjs";

const [dossier, ancien, sortie] = process.argv.slice(2);
const charger = (f) => import(pathToFileURL(path.resolve(ancien, f)).href);
const { mapCategorie: avant } = await charger("categoriser.mjs");
const { categorieOrigine: origineAvant } = await charger("categories-origine.mjs");
const DIRECTES = new Set(["bringo-casablanca", "carrefour", "aswakassalam", "biougnach"]);

/** SRC-6 et SRC-8 (Decathlon à part : un seul rayon) : en service avant OFFRES-1, leurs archives portent la catégorie d'avant. */
const NOUVELLES = Object.fromEntries(Object.entries({ ...SOURCES_SRC6, ...SOURCES_SRC8 }).filter(([s]) => s !== "decathlon"));

function calculer(source, titre, origines, ecrite) {
  if (NOUVELLES[source]) return [ecrite, categoriser(source, NOUVELLES[source], titre, origines)];
  const cfg = SOURCES_SRC5[source];
  const rayon = origines.join(" ");
  if (cfg) {
    const a = avant("", titre, rayon, { source, origines });
    const b = categoriser(source, cfg, titre, origines);
    return [a === "Autre" ? cfg.categorieDefaut : a, cfg.rayonsImpossibles?.includes(b) ? cfg.categorieDefaut : b];
  }
  if (source === "biougnach") return [origineAvant(source, origines) ?? avant("", titre, rayon, { source, origines }), categorieOrigine(source, origines) ?? apres("", titre, rayon, { source, origines })];
  const o = { source: source === "bringo-casablanca" ? "bringo" : source, origines };
  const r = o.source === "bringo" ? (origines[0] ?? "") : rayon;
  return [avant("", titre, r, o), apres("", titre, r, o)];
}

const types = new Map();
const parLien = new Map();
let lignes = 0;
let nonFideles = 0;
for (const run of fs.readdirSync(dossier).sort()) {
  for (const f of fs.readdirSync(path.join(dossier, run)).filter((x) => x.endsWith(".json"))) {
    const source = f.slice(17).replace(/(\.trace)?\.json$/, "");
    if (!DIRECTES.has(source) && !SOURCES_SRC5[source] && !NOUVELLES[source]) continue;
    const j = JSON.parse(fs.readFileSync(path.join(dossier, run, f), "utf8"));
    for (const d of Array.isArray(j) ? j : (j.releves ?? [])) {
      if (!d.categorie || !d.titre) continue;
      lignes++;
      const [a, b] = calculer(source, d.titre, String((d.rayon ?? d.origine) || "").split(" | ").filter(Boolean), d.categorie);
      if (a === b) continue;
      // Bringo : un libellé de suivi non archivé a pu décider ; la catégorie écrite fait foi.
      if (d.categorie !== a) {
        nonFideles++;
        if (d.categorie !== "Autre") continue;
      }
      const cle = `${source} | ${a} → ${b}`;
      const t = types.get(cle) ?? types.set(cle, { lignes: 0, titres: new Set() }).get(cle);
      t.lignes++;
      t.titres.add(d.titre);
      if (d.lien) parLien.set(d.lien, { source, lien: d.lien, titre: d.titre, avant: a, apres: b });
    }
  }
}
console.log(JSON.stringify({ lignes, types: types.size, changements: [...types.values()].reduce((n, t) => n + t.lignes, 0), titres: [...types.values()].reduce((n, t) => n + t.titres.size, 0), nonFideles }));
for (const [cle, t] of [...types].sort()) console.log(`${cle} : ${t.lignes} ligne(s), ${t.titres.size} titre(s) :: ${[...t.titres].slice(0, process.env.TOUS ? 999 : 5).join(" ; ")}`);
if (sortie) fs.writeFileSync(sortie, JSON.stringify([...parLien.values()], null, 1) + "\n");
