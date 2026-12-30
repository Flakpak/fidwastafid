// RAPPORTS-1 (amendement 80) : toute source de la collecte a sa ligne dans analytique.couvertures. Sans base ni réseau : la liste
// des sources vient du workflow, les couvertures des migrations du serveur.
import { readFileSync, readdirSync } from "node:fs";

let echecs = 0;
function check(nom, condition, detail) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!condition) echecs++;
}
const racine = new URL("../../../", import.meta.url);
const lire = (f) => readFileSync(new URL(f, racine), "utf8");
const ATTENDUES = (lire(".github/workflows/pipeline-quotidien.yml").match(/SOURCES_ATTENDUES: >-\r?\n([\s\S]*?)\r?\n\r?\njobs:/)?.[1] ?? "").split(/[\s,]+/).filter(Boolean);
const DOSSIER = "packages/db/migrations-serveur/";
const couvertures = readdirSync(new URL(DOSSIER, racine))
  .filter((f) => f.endsWith(".sql"))
  .flatMap((f) => [...lire(DOSSIER + f).matchAll(/insert into analytique\.couvertures[\s\S]*?\);\r?$/gm)].flatMap(([bloc]) => [...bloc.matchAll(/^\s*\('([^']+)', '([^']+)', '([^']+)', '(\d{4}-\d\d-\d\d)'/gm)]))
  .map(([, source, enseigne, lecture, depuis]) => ({ source, enseigne, lecture, depuis }));
const manquantes = (sources) => sources.filter((s) => !couvertures.some((c) => c.source === s));

console.log("couverture des sources de la collecte");
check("29 sources lues dans le workflow", ATTENDUES.length === 29, ATTENDUES);
check("chaque source de la collecte a sa couverture", manquantes(ATTENDUES).length === 0, manquantes(ATTENDUES));
check("une source ajoutée sans couverture ferait échouer cet essai", manquantes([...ATTENDUES, "nouvelle-source"]).join() === "nouvelle-source");
check("aucune couverture d'une source inconnue", couvertures.every((c) => ATTENDUES.includes(c.source)), couvertures.filter((c) => !ATTENDUES.includes(c.source)));
const compte = (l) => couvertures.filter((c) => c.lecture === l).length;
check("8 catalogues, 7 lectures partielles, 14 lectures de promotions", compte("catalogue") === 8 && compte("partiel") === 7 && compte("promos") === 14);
// l'enseigne d'une source porte son nom, sauf Bringo, qui lit Carrefour
check("enseigne de chaque source", couvertures.every((c) => c.enseigne === (c.source === "bringo-casablanca" ? "carrefour" : c.source)));

if (echecs > 0) {
  console.error(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log("\nCouvertures : tout est vert.");
