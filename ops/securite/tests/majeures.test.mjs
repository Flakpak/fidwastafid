// majeures.test.mjs — SEC-AUTO-2 : choix des majeures, lecture des erreurs, messages sans répétition. Aucun réseau.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { annoncer, erreursTypes, groupes, relire } from "../majeures.mjs";

const T = "2027-01-02T09:25:00Z";
const VIEUX = "2026-06-01T00:00:00Z";
const s = (o) => new Map(Object.entries(o).map(([n, v]) => [n, new Set([].concat(v))]));

test("choix : majeures seulement, avec les paquets qui montent ensemble, plus de trois jours, sans préversion", () => {
  const service = s({ "@asteasolutions/zod-to-openapi": "7.3.4", zod: "3.25.76", next: "15.5.31", pg: "8.22.0", nouveau: "1.0.0", "@types/node": "22.0.0", sharp: ["0.35.3", "0.35.6"] });
  const publications = { zod: { "4.6.7": VIEUX, "4.6.8": "2027-01-01T00:00:00Z" }, "@asteasolutions/zod-to-openapi": { "9.3.0": VIEUX }, next: { "16.5.3": VIEUX, "17.0.0-canary.1": VIEUX }, pg: { "8.23.1": VIEUX }, nouveau: { "2.0.0": "2027-01-01T00:00:00Z" }, "@types/node": { "26.0.0": VIEUX }, sharp: { "0.36.0": VIEUX } };
  const g = groupes({ service, publications, maintenant: T });
  assert.deepEqual(g.map((x) => [x.nom, x.paquets.map((p) => `${p.nom}@${p.vers}`).join(" ")]), [["zod", "zod@4.6.7 @asteasolutions/zod-to-openapi@9.3.0"], ["next", "next@16.5.3"], ["sharp", "sharp@0.36.0"]]);
  assert.deepEqual(groupes({ service, publications, maintenant: T, seulement: ["zod"] }).map((x) => x.nom), ["zod"]);
});
test("erreurs de types comptées, avec ou sans préfixe et couleurs", () => {
  assert.deepEqual(erreursTypes("apps/web typecheck: src/a.ts(3,5): error TS2345: x\napps/web typecheck: src/a.ts(9,1): error TS1: y\n\u001b[31mpackages/db typecheck: src/b.ts(1,1): error TS2: z\u001b[0m\nrien"), { erreurs: 3, fichiers: ["apps/web/src/a.ts", "packages/db/src/b.ts"] });
});
const choix = { groupes: [{ nom: "zod", paquets: [{ nom: "zod", de: "3.25.76", vers: "4.6.7" }], expose: true, failles: ["CVE-1"] }] };
test("résultats du job non fiable : nombres seulement, tout le reste vaut « non essayée »", () => {
  const e = (r) => relire(r, choix)[0].etat;
  assert.equal(e([{ nom: "zod", installation: true, types: 0, forme: 0, essais: 0, fichiers: 0 }]), "prête");
  assert.equal(e([{ nom: "zod", installation: true, types: 57, forme: 0, essais: 2, fichiers: 9 }]), "travail");
  assert.equal(e([{ nom: "zod", installation: false }]), "travail");
  for (const r of [null, [], "x", [{ nom: "zod", installation: true }], [{ nom: "zod", installation: true, types: "@everyone", forme: 0, essais: 0, fichiers: 0 }], [{ nom: "zod", installation: true, types: -1, forme: 0, essais: 0, fichiers: 0 }]]) assert.equal(e(r), "non essayée");
});
test("message : contenu, aucune répétition si rien n'a changé, nouvel envoi au changement", () => {
  const r = (types) => relire([{ nom: "zod", installation: true, types, forme: 0, essais: 1, fichiers: 9 }], choix);
  const a = annoncer({ resultats: r(57), etat: {}, maintenant: T });
  assert.match(a.messages[0].texte, /zod.*3\.25\.76 → 4\.6\.7 ; exposé : oui ; faille corrigée : CVE-1.*demande du travail.*57 erreur.*9 fichier/s);
  assert.equal(annoncer({ resultats: r(57), etat: a.etat, maintenant: T }).messages.length, 0);
  assert.equal(annoncer({ resultats: r(12), etat: a.etat, maintenant: T }).messages.length, 1);
  assert.deepEqual(annoncer({ resultats: [], etat: a.etat, maintenant: T }).etat, {});
  assert.deepEqual(annoncer({ resultats: [], etat: a.etat, maintenant: T, partiel: true }).etat, a.etat);
  assert.match(annoncer({ resultats: relire([], choix), etat: {}, maintenant: T }).messages[0].texte, /non terminé/);
});
test("l'essai refuse de démarrer si un secret est présent", () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("../majeures.mjs", import.meta.url)), "essayer", "--choix", "x"], { env: { ...process.env, GH_TOKEN: "x" }, encoding: "utf8" });
  assert.notEqual(r.status, 0); assert.match(r.stderr, /un secret est présent/);
});
