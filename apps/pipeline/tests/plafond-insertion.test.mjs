// Plafond d'insertion, disjoncteur, résumé Discord, vagues (lot SRC-2). Aucun réseau, aucune base.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerBudget, DISJONCTEUR, parRemise, PLAFOND_ENSEIGNE, SEUIL_INFORMATION } from "../_lib/plafondInsertion.mjs";
import { lireResume, messageResume, noterResume } from "../_lib/resumeRun.mjs";
import { HEURES_VAGUES, vaguesAVenir } from "../_lib/vagues.mjs";
import { messageReportees, PLAFOND_VERIFICATIONS } from "../_lib/verifierDisparus.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const prendre = (budget, n) => Array.from({ length: n }, () => budget.prendre()).filter(Boolean).length;
const dossier = mkdtempSync(join(tmpdir(), "plafond-"));

console.log("Plafond par enseigne");
const tries = parRemise([
  { t: "a", prix_promo: 80, prix_normal: 100 },
  { t: "b", prix_promo: 20, prix_normal: 100 },
  { t: "c", prix_promo: 50, prix_normal: null },
  { t: "d", prix_promo: 50, prix_normal: 100 },
]);
check("remise décroissante, sans prix barré en dernier", tries.map((d) => d.t).join("") === "bdac");
const bringo = creerBudget({ enseigne: "carrefour", actifs: 0, dossier });
check("100 au plus", prendre(bringo, 250) === PLAFOND_ENSEIGNE && PLAFOND_ENSEIGNE === 100);
check("les autres sont reportés", bringo.bilan.reportesPlafond === 150);
check("seconde source de la même enseigne : plafond partagé entre processus", prendre(creerBudget({ enseigne: "carrefour", actifs: 0, dossier }), 5) === 0);
check("autre enseigne : son propre plafond", prendre(creerBudget({ enseigne: "kiabi", actifs: 0, dossier }), 5) === 5);
check("plafond atteint : signalé (enseigne, reportés)", /carrefour.*100.*150 reporté/.test(bringo.lignes("bringo-casablanca")["plafond-bringo-casablanca"]));
check("sous le plafond : rien à signaler", Object.keys(creerBudget({ enseigne: "kiabi", actifs: 0, dossier }).lignes("kiabi")).length === 0);

console.log("Disjoncteur");
const coupe = creerBudget({ enseigne: "x", actifs: DISJONCTEUR });
check("3 000 actifs → aucune insertion, alerte (44ᵉ amendement)", DISJONCTEUR === 3000 && !coupe.prendre() && "disjoncteur" in coupe.lignes("x") && coupe.bilan.reportesDisjoncteur === 1);
const presque = creerBudget({ enseigne: "x", actifs: 2999 });
check("2 999 actifs → une seule insertion", prendre(presque, 10) === 1);
check("les insertions du run comptent, d'un processus à l'autre", prendre(creerBudget({ enseigne: "y", actifs: 2890, dossier }), 100) === 5);
check("2 500 actifs → information, insertion permise", (() => {
  const b = creerBudget({ enseigne: "x", actifs: SEUIL_INFORMATION });
  return SEUIL_INFORMATION === 2500 && "information" in b.lignes("x") && b.prendre();
})());
check("2 499 actifs → pas d'information", !("information" in creerBudget({ enseigne: "x", actifs: 2499 }).lignes("x")));
check("1 500 actifs (ancien disjoncteur) → insertion permise, rien à signaler", (() => {
  const b = creerBudget({ enseigne: "x", actifs: 1500 });
  return b.prendre() && Object.keys(b.lignes("x")).length === 0;
})());

console.log("Résumé Discord");
noterResume({ a: "ligne a", b: "ligne b" }, dossier);
noterResume({ a: "ligne a2" }, dossier);
const message = messageResume(lireResume(dossier), "https://run");
check("lignes des étapes réunies, une par clé", message.includes("ligne a2") && message.includes("ligne b") && !message.includes("ligne a\n"));
check("rien à signaler → aucun message", messageResume({}) === null);
check("message borné à 2 000 caractères", messageResume({ a: "x".repeat(5000) }).length === 2000);
const n = (k) => Array.from({ length: k });
check("SEO-2f : plus de 300 candidats → reportés signalés", PLAFOND_VERIFICATIONS === 300 && /50 reporté/.test(messageReportees({ candidats: n(300), totalCandidats: 350 })));
check("SEO-2f : 300 candidats → rien", messageReportees({ candidats: n(300), totalCandidats: 300 }) === null);

console.log("Vagues");
const heures = (iso) => vaguesAVenir(new Date(iso)).join();
const v = (jour, h) => `2026-12-${jour}T${h}:00:00.000Z`;
check("run de 05:07 → 4 vagues du jour", heures("2026-12-02T05:20:00Z") === [v("02", "08"), v("02", "12"), v("02", "17"), v("02", "21")].join());
check("run de 14:00 → vagues restantes du jour", heures("2026-12-02T14:00:00Z") === [v("02", "17"), v("02", "21")].join());
check("après 21:00 → première vague du lendemain", heures("2026-12-02T21:00:01Z") === v("03", "08"));
check("21:00 pile → première vague du lendemain", heures("2026-12-02T21:00:00Z") === v("03", "08"));
check("fin de mois", heures("2026-12-31T22:00:00Z") === "2027-01-01T08:00:00.000Z");
const sql = readFileSync(new URL("../../../packages/db/migrations/0039_publication_vagues.sql", import.meta.url), "utf8");
const jobs = [...sql.matchAll(/cron\.schedule\('fws-publier-vague-\d\d', '0 (\d+) \* \* \*'/g)].map((m) => Number(m[1]));
check("mêmes heures que les jobs pg_cron", jobs.join() === HEURES_VAGUES.join());

rmSync(dossier, { recursive: true, force: true });
if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
