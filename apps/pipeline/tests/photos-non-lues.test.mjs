// Offres non publiées faute de photo et alertes, dans le message de fin de collecte (lot SOURCES-2). Aucun réseau.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { causesImages, compterEchecStockage, preparerImage, reinitialiserBilanImages } from "../images.mjs";
import { analyserIncidents, evaluerSources, messageFinRun } from "../_lib/messageFinRun.mjs";
import { causeTelechargement, lignesPhotosNonLues, noterCausesPhotos, noterNonPubliees } from "../_lib/photosNonLues.mjs";
import { lireAlertes, noterAlerte } from "../_lib/resumeRun.mjs";
import { RefusRobots } from "../robots.mjs";

let echecs = 0;
function check(nom, condition, vu) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition ? "" : ` : ${JSON.stringify(vu)}`}`);
  if (!condition) echecs++;
}
const muet = async (f) => {
  const { log } = console;
  console.log = () => {};
  try { return await f(); } finally { console.log = log; }
};
const dossier = mkdtempSync(join(tmpdir(), "photos-"));

console.log("causes relevées à la lecture");
await muet(async () => {
  const lire = (telecharger) => preparerImage({ photo_url: "https://exemple.test/p.jpg" }, "x", { telecharger });
  const lever = (err) => async () => { throw err; };
  await lire(lever(new RefusRobots("https://exemple.test/p.jpg", "robots.txt injoignable : HTTP 400")));
  await lire(lever(new RefusRobots("https://exemple.test/p.jpg", "robots.txt injoignable : HTTP 400")));
  await lire(lever(new Error("HTTP 429")));
  await lire(async () => Buffer.from("<html>"));
  compterEchecStockage();
});
const causes = causesImages();
check("robots.txt, code HTTP, format, dépôt", JSON.stringify(causes) === JSON.stringify({ "robots.txt injoignable : HTTP 400": 2, "HTTP 429": 1, "format non reconnu": 1, "dépôt en échec": 1 }), causes);
check("aucune adresse dans une cause", !/https?:/.test(causeTelechargement(new Error("échec https://exemple.test/secret?x=1 fin"))));
check("délai dépassé et code réseau", causeTelechargement(Object.assign(new Error("x"), { name: "TimeoutError" })) === "délai dépassé" && causeTelechargement(new Error("fetch failed", { cause: { code: "ENOTFOUND" } })) === "ENOTFOUND");
reinitialiserBilanImages();
check("remise à zéro", Object.keys(causesImages()).length === 0);

console.log("lignes du message");
check("rien de noté : aucune ligne", lignesPhotosNonLues(dossier).length === 0);
noterCausesPhotos("biougnach", { "robots.txt injoignable : HTTP 400": 2 }, dossier);
noterCausesPhotos("kiabi", {}, dossier);
noterNonPubliees([
  { source: "biougnach", motifs: { image_absente: 2 } },
  { source: "lematelas", motifs: { image_absente: 1, titre_trop_court: 3 } },
  { source: "monjouet", motifs: { titre_trop_court: 2 } },
], dossier);
const lignes = lignesPhotosNonLues(dossier);
check("texte validé, mot pour mot", lignes[0] === "biougnach : 2 offre(s) non publiée(s), photo non lue (robots.txt injoignable : HTTP 400)", lignes);
check("cause absente : dite", lignes[1] === "lematelas : 1 offre(s) non publiée(s), photo non lue (non relue pendant cette collecte)", lignes);
check("aucune ligne pour une source sans photo manquante", lignes.length === 2, lignes);

console.log("place dans le message");
await muet(async () => noterAlerte("bringo-liste", "⚠️ bringo-casablanca : liste du dépôt utilisée", dossier));
const attendues = Array.from({ length: 18 }, (_, i) => `source-${i}`);
const sources = evaluerSources({ attendues, lignes: attendues.map((source) => ({ source, cause: "deja_en_base", inseres: 0 })) });
const message = messageFinRun({ jour: "26/12/2026", run: "https://exemple.test/run", sources, incidents: analyserIncidents([]), alertes: lireAlertes(dossier), photos: lignes, resume: Array(30).fill("r".repeat(280)), mode: "api" });
check("message plein : alerte et photos gardées, sous 2 000 caractères", message.length <= 2000 && message.includes("liste du dépôt utilisée") && lignes.every((l) => message.includes(l)) && message.includes("… et"), message);
check("avant la liste des sources", message.indexOf(lignes[0]) < message.indexOf("Sources ok :"));
rmSync(dossier, { recursive: true, force: true });

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
