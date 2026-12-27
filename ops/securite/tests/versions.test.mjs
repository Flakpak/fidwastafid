// versions.test.mjs — SEC-AUTO-2 (C5, C7) : versions, avis et horloges simulés. Aucun réseau.
import assert from "node:assert/strict";
import test from "node:test";
import { interrupteur } from "../interrupteur.mjs";
import { decouper, lireRegistre } from "../registre.mjs";
import { analyser, avisTouchants, comparer, dansPlage, dateAnglaise, retard } from "../versions.mjs";

const T = "2026-12-29T09:17:00Z"; // un mardi
const plus = (j, de = T) => new Date(new Date(de).getTime() + j * 86_400_000).toISOString();
const registre = lireRegistre(["", "## Éléments", "", "|e|", "|---|",
  "| Next.js | `npm:next@15` | oui | 15.5.31 | 16.5.3 | non publiée | https://x.test | 20/01/2027 | en retard |",
  "| Node | `outil:node` | oui | 24.24.0 | 26.0.0 | non publiée | https://x.test | 31/03/2028 | à jour |",
  "| Caddy | `outil:caddy@2` | oui | 2.11.9 | 2.11.9 | non publiée | https://x.test | 31/03/2028 | à jour |",
  "| Outil | `npm:outil@1` | non | 1.0.0 | 1.0.0 | non publiée | https://x.test | 31/03/2028 | à jour |",
  "", "## Versions ignorées", "", "|p|", "|---|", "", "## Reports", "", "|e|", "|---|", ""].join("\n"));
const PUB = { "15.5.29": "2026-12-01T00:00:00Z", "15.5.31": "2026-12-15T21:00:00Z", "16.5.2": "2026-12-15T21:00:00Z", "16.6.0-canary.1": "2026-12-20T00:00:00Z" };
const avis1512 = { ghsa_id: "GHSA-7v27-pfr2-q832", cve_id: "CVE-2026-154799", severity: "high", vulnerabilities: [
  { package: { name: "next" }, vulnerable_version_range: ">= 16.0.0, <= 16.5.1", patched_versions: "16.5.2" },
  { package: { name: "next" }, vulnerable_version_range: ">= 15.5.0, <= 15.5.29", patched_versions: "15.5.31" }] };
const releve = (o = {}) => ({ elements: { next: { service: [o.next ?? "15.5.31"], publications: o.pub ?? PUB }, ...o.elements }, avis: { "vercel/next.js": o.avis ?? [], "nodejs/node": [], "caddyserver/caddy": [] }, avisGlobaux: { next: o.globaux ?? [] }, sources: [], ...o.brut });
const jouer = (o = {}, etat, maintenant = T, extra = {}) => analyser({ releve: releve(o), registre, etat, maintenant, valeurInterrupteur: "MARCHE", ...extra });
const types = (d) => d.messages.map((m) => m.type);
const texte = (d) => d.messages.map((m) => m.texte).join("\n");

test("ordre des versions et préversions", () => {
  assert.deepEqual(["15.5.31", "15.5.4", "15.10.0", "15.5.31-canary.1"].sort(comparer), ["15.5.4", "15.5.31-canary.1", "15.5.31", "15.10.0"]);
});
test("plages d'avis, y compris celles écrites à la main dans les vrais avis de Next.js", () => {
  const p = (v, r, c) => dansPlage(v, r, c);
  assert.equal(p("15.5.29", ">= 15.5.0, <= 15.5.29"), true);
  assert.equal(p("15.5.31", ">= 15.5.0, <= 15.5.29"), false);
  assert.equal(p("15.5.31", ">= 16.0.0 < 16.3.?"), false);
  assert.equal(p("16.1.0", ">= 16.0.0 < 16.3.?"), null); // borne haute illisible : à vérifier, jamais « non concerné »
  assert.equal(p("15.1.0", ">15.0.4 and <15.2.0"), true);
  assert.equal(p("15.2.1", "=>15.0 <15.2.3"), true);
  assert.equal(p("15.5.31", ">=13.5.1", "13.5.7"), false);
  assert.equal(p("13.5.2", ">=13.5.1", "13.5.7"), true);
  assert.equal(p("8.0.5", "< 7.2 || >= 8, < 8.1"), true);
  for (const r of ["", undefined, "toutes"]) assert.equal(p("1.0.0", r), null);
});

test("preuve C5 : Next.js 15.5.29 alerte sur le retard ET sur l'avis du 15/12, lu seulement dans le dépôt officiel", () => {
  const d = jouer({ next: "15.5.29", avis: [avis1512], globaux: [] });
  assert.match(texte(d), /15\.5\.29 en service, 15\.5\.31 publiée/);
  assert.match(texte(d), /CVE-2026-154799 \(grave\) : corrigée en 15\.5\.31/);
  assert.deepEqual(types(jouer({ next: "15.5.31", avis: [avis1512] })), []);
});
test("le retard alerte sans aucune base de failles", () => assert.match(texte(jouer({ next: "15.5.29", avis: [] })), /retard depuis le 15\/12\/2026/));
test("version de moins de trois jours : pas encore un retard ; ensuite, rappel chaque jour, puis fin", () => {
  const pub = { ...PUB, "15.5.32": plus(-2) };
  let d = jouer({ pub }); assert.deepEqual(types(d), []);
  d = jouer({ pub }, d.etat, plus(2)); assert.deepEqual(types(d), ["version"]);
  assert.deepEqual(types(jouer({ pub }, d.etat, plus(2.2))), []);
  d = jouer({ pub }, d.etat, plus(3)); assert.deepEqual(types(d), ["version-rappel", "resume-registre"]); // 1er janvier
  d = jouer({ pub, next: "15.5.32" }, d.etat, plus(4)); assert.deepEqual(types(d), ["version-fin"]);
});
test("le retard compte depuis la PREMIÈRE version manquée : des sorties fréquentes ne le cachent pas", () => {
  const r = retard({ service: "15.5.31", publications: { "15.5.32": plus(-5), "15.5.33": plus(-1) }, maintenant: T });
  assert.equal(r.derniere, "15.5.33"); assert.equal(Math.floor(r.jours), 5);
  assert.equal(retard({ service: "15.5.31", publications: { "15.6.0": plus(-9), "16.0.0": plus(-9), "15.5.32": plus(1) }, maintenant: T }), null);
});
test("nouvelle majeure absente du registre : signalée une fois par semaine", () => {
  const pub = { ...PUB, "17.0.0": plus(-1) };
  const d = jouer({ pub }); assert.match(texte(d), /next 17\.0\.0.*absente du registre/);
  assert.deepEqual(types(jouer({ pub }, d.etat, plus(1))), []);
});
test("avis corrigé seulement dans une majeure : majeure à essayer, rappel hebdomadaire tant que l'échéance n'est pas passée", () => {
  const a = { ghsa_id: "G1", severity: "high", vulnerabilities: [{ package: { name: "next" }, vulnerable_version_range: "< 16.5.2", patched_versions: "16.5.2" }] };
  const d = jouer({ avis: [a] });
  assert.deepEqual(d.majeures, ["next"]);
  assert.match(texte(d), /seulement dans une version majeure \(16\.5\.2\), prévue au plus tard le 20\/01\/2027/);
  assert.ok(!types(jouer({ avis: [a] }, d.etat, plus(1))).includes("version-rappel"));
  assert.ok(types(jouer({ avis: [a] }, { ...d.etat }, "2027-01-21T09:00:00Z")).includes("version-rappel"));
});
test("avis moyen : pas d'alerte ; avis d'un autre paquet du même dépôt : ignoré", () => {
  assert.deepEqual(avisTouchants({ nom: "next", version: "15.5.29", avis: [{ ...avis1512, severity: "medium" }, { ...avis1512, vulnerabilities: [{ ...avis1512.vulnerabilities[1], package: { name: "@next/autre" } }] }] }), []);
});

test("source injoignable : alerte, et aucune faille n'est déclarée réglée", () => {
  const un = jouer({ next: "15.5.29", avis: [avis1512] });
  for (const casse of [{ brut: { avis: {} } }, { brut: { elements: { next: { service: ["15.5.29"] } } } }, { brut: { elements: { next: { service: [], publications: PUB } } } }, { brut: { avisGlobaux: {} } }]) {
    const d = jouer({ next: "15.5.29", ...casse }, un.etat, plus(1));
    assert.ok(types(d).includes("source"), JSON.stringify(casse));
    assert.ok(!types(d).includes("version-fin"), JSON.stringify(casse));
    assert.equal(d.incomplet, true);
  }
  const vide = analyser({ releve: { elements: {}, erreurs: ["relevé absent"] }, registre, etat: un.etat, maintenant: plus(1), valeurInterrupteur: "" });
  assert.match(texte(vide), /INCOMPLET.*relevé absent/s);
  assert.ok(!types(vide).includes("version-fin"));
});

test("Node et Caddy : reconstruction sans faille connue, après trois jours, trois essais au plus, jamais une version refusée", () => {
  const caddy = (age) => ({ elements: { caddy: { service: ["2.11.9"], publications: { "2.11.10": plus(-age), "2.12.0": plus(-30) } } } });
  assert.equal(jouer(caddy(2)).reconstruire.caddy, false);
  let d = jouer(caddy(4)); assert.equal(d.reconstruire.caddy, true); assert.equal(d.reconstruire.site, false);
  assert.equal(jouer(caddy(4), d.etat, plus(0.5)).reconstruire.caddy, false); // pas deux fois le même jour
  d = jouer(caddy(4), d.etat, plus(1)); d = jouer(caddy(4), d.etat, plus(2)); assert.equal(d.reconstruire.caddy, true);
  assert.equal(jouer(caddy(4), d.etat, plus(3)).reconstruire.caddy, false);
  assert.equal(jouer(caddy(4), undefined, T, { refusees: ["caddy@2.11.10"] }).reconstruire.caddy, false);
  const node = { elements: { node: { service: ["24.24.0"], publications: { "v24.25.0": plus(-4), "v26.1.0": plus(-40) } } } };
  assert.equal(jouer(node).reconstruire.site, true);
  for (const v of ["", undefined, "ARRET 2027-01-05", "n'importe"]) assert.equal(jouer(caddy(4), undefined, T, { valeurInterrupteur: v }).reconstruire.caddy, false, String(v));
});

test("interrupteur : absent, marche, arrêt, date dépassée, illisible", () => {
  const i = (v, t = T) => interrupteur(v, t);
  assert.deepEqual([i(""), i(undefined)].map((x) => [x.nouveaux, x.existants, x.message]), [[false, true, null], [false, true, null]]);
  assert.deepEqual([i("MARCHE").nouveaux, i("MARCHE").existants], [true, true]);
  const arret = i("ARRET 2027-01-05"); assert.deepEqual([arret.nouveaux, arret.existants], [false, false]); assert.match(arret.message, /05\/01\/2027/);
  const passe = i("ARRET 2026-12-28"); assert.equal(passe.nouveaux, false); assert.match(passe.message, /TOUJOURS suspendues/);
  assert.doesNotMatch(i("ARRET 2026-12-29").message, /TOUJOURS/); // le dernier jour compte encore
  for (const v of ["ARRET", "ARRET 2027-02-31", "marche", "ARRET demain"]) { assert.equal(i(v).existants, false, v); assert.match(i(v).message, /illisible/, v); }
});
test("interrupteur sur arrêt : rappel chaque jour, une fois par jour", () => {
  const e = { valeurInterrupteur: "ARRET 2027-01-05" };
  const un = jouer({}, undefined, T, e); assert.deepEqual(types(un), ["interrupteur"]);
  assert.deepEqual(types(jouer({}, un.etat, plus(0.3), e)), []);
  assert.deepEqual(types(jouer({}, un.etat, plus(1), e)), ["interrupteur"]);
});
test("résumé du lundi, une fois", () => {
  const d = jouer({}, undefined, "2026-12-28T09:17:00Z", { refusees: ["next@15.5.30"] });
  assert.match(texte(d), /résumé de la semaine.*next 15\.5\.31.*Refusées : next@15\.5\.30/s);
  assert.deepEqual(types(jouer({}, d.etat, "2026-12-28T15:00:00Z")), []);
});
test("fusion faite malgré une échéance dépassée : annoncée une fois", () => {
  const extra = { fusions: [{ numero: 500, titre: "fix: panne", corps: "Dette : panne en production", auteur: "Flakpak", date: "2027-01-25T10:00:00Z" }, { numero: 501, titre: "feat: page", corps: "", auteur: "Flakpak", date: "2027-01-25T11:00:00Z" }] };
  const d = jouer({}, undefined, "2027-01-26T09:00:00Z", extra);
  assert.match(texte(d), /PR 500.*correctif.*panne en production/); assert.match(texte(d), /PR 501.*RÈGLE NON RESPECTÉE/);
  assert.ok(!types(jouer({}, d.etat, "2027-01-26T15:00:00Z", extra)).includes("exception"));
});
test("messages longs : découpés, aucune ligne perdue", () => {
  const lignes = Array.from({ length: 60 }, (_, i) => `• ligne ${i} ${"x".repeat(100)}`);
  const m = decouper("t", "Titre", lignes);
  assert.ok(m.length > 1 && m.every((x) => x.texte.length <= 1800));
  assert.equal(m.flatMap((x) => x.texte.split("\n").slice(1)).length, 60);
  assert.deepEqual(decouper("t", "Titre", []), []);
});
test("dates anglaises des pages officielles", () => { assert.equal(dateAnglaise("Jan. 31, 2027"), "2027-01-31"); assert.equal(dateAnglaise("November 8, 2029"), "2029-11-08"); assert.equal(dateAnglaise("bientôt"), null); });
