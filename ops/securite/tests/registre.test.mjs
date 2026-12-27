// registre.test.mjs — amendement 72, dates simulées : 90, 60, 30 jours, échéance dépassée, report unique, second report refusé, source
// injoignable, registre incomplet, blocage des nouvelles fonctions.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { alertesRegistre, bloquer, controler, dateIso, decouvrir, ignoresDependabot, joursEntre, lireRegistre, paquetsInstalles, resumer, serieDe, versionsDirectes } from "../registre.mjs";

const ligne = (o = {}) => { const e = { element: "Truc", reperes: "`npm:truc@1`", expose: "oui", service: "1.0.0", derniere: "2.0.0", fin: "31/12/2027", source: "https://exemple.test", echeance: "30/11/2027", etat: "à jour", ...o }; return `| ${Object.values(e).join(" | ")} |`; };
const md = ({ elements = [ligne()], ignores = [], reports = [] } = {}) => ["# R", "", "## Éléments", "", "|e|", "|---|", ...elements, "", "## Versions ignorées", "", "|p|", "|---|", ...ignores, "", "## Reports", "", "|e|", "|---|", ...reports, ""].join("\n");
const reg = (o) => lireRegistre(md(o));
const a = (jour, iso = "2027-12-31") => new Date(new Date(`${iso}T09:17:00Z`).getTime() - jour * 86_400_000).toISOString();
const types = (r) => r.messages.map((m) => m.type);
/** Joue chaque jour de `debut` à `fin` (jours avant la fin de support) et rend les jours où un message du type part. */
function jouer(registre, debut, fin, type, sautes = []) {
  let etat; const envois = [];
  for (let j = debut; j >= fin; j--) {
    if (sautes.includes(j)) continue;
    const r = alertesRegistre({ registre, etat, maintenant: a(j) });
    etat = r.etat;
    if (types(r).includes(type)) envois.push(j);
  }
  return envois;
}

test("dates et séries", () => {
  assert.equal(dateIso("31/01/2027"), "2027-01-31");
  for (const x of ["31/02/2027", "2027-01-31", "", "bientôt"]) assert.equal(dateIso(x), null);
  assert.equal(joursEntre("2027-03-27", "2027-03-29"), 2); // changement d'heure
  assert.deepEqual(["15.5.31", "v7", "0.35.6", "^4.0.0", "17-trixie"].map(serieDe), ["15", "7", "0.35", "4", "17"]);
});

test("fin de support : 90, 60, 30 jours, puis chaque semaine, même après la fin", () => {
  const registre = reg({ elements: [ligne({ echeance: "31/12/2028" })] });
  assert.deepEqual(jouer(registre, 95, -9, "fin-support"), [90, 60, 30, 23, 16, 9, 2, -5]);
});
test("un passage manqué ne perd pas le palier", () => assert.deepEqual(jouer(reg({ elements: [ligne({ echeance: "31/12/2028" })] }), 95, 55, "fin-support", [90, 89, 60]), [88, 59]));
test("deux passages le même jour : un seul message", () => {
  const registre = reg({ elements: [ligne({ echeance: "01/12/2027" })] });
  const un = alertesRegistre({ registre, maintenant: "2027-12-10T09:00:00Z" });
  assert.deepEqual(types(un), ["echeance", "fin-support"]);
  assert.deepEqual(types(alertesRegistre({ registre, etat: un.etat, maintenant: "2027-12-10T15:00:00Z" })), []);
});
test("échéance dépassée : rien le jour même, puis chaque jour", () => {
  const registre = reg({ elements: [ligne({ fin: "non publiée", echeance: "30/11/2027" })] });
  assert.deepEqual(jouer(registre, 32, 27, "echeance"), [30, 29, 28, 27]); // 30 jours avant le 31/12 = le 01/12
});
test("nouvelle version, nouvelle fin de support : les paliers repartent", () => {
  const un = alertesRegistre({ registre: reg(), maintenant: a(60) });
  const deux = alertesRegistre({ registre: reg({ elements: [ligne({ fin: "31/12/2030", echeance: "30/11/2030" })] }), etat: un.etat, maintenant: a(59) });
  assert.deepEqual(types(deux), []);
});

const report = (o = {}) => `| ${Object.values({ element: "Truc", inscrit: "01/11/2027", raison: "dépend d'un tiers", limite: "15/12/2027", accord: "02/11/2027", ...o }).join(" | ")} |`;
test("report unique : l'échéance devient la date limite", () => {
  const registre = reg({ reports: [report()] });
  assert.deepEqual(registre.erreurs, []);
  assert.equal(bloquer({ registre, maintenant: "2027-12-15T10:00:00Z", titre: "feat: x" }).bloque, false);
  assert.equal(bloquer({ registre, maintenant: "2027-12-16T10:00:00Z", titre: "feat: x" }).bloque, true);
});
test("second report refusé", () => {
  const registre = reg({ reports: [report(), report({ limite: "15/03/2028" })] });
  assert.match(registre.erreurs.join(), /second report refusé/);
  assert.equal(registre.elements[0].limiteIso, "2027-11-30"); // aucun des deux ne repousse l'échéance
});
test("report sans accord, sans raison ou sans date : refusé et sans effet", () => {
  for (const o of [{ accord: "" }, { raison: "" }, { limite: "bientôt" }]) {
    const registre = reg({ reports: [report(o)] });
    assert.match(registre.erreurs.join(), /obligatoires/);
    assert.equal(registre.elements[0].limiteIso, "2027-11-30");
  }
});

test("source de date injoignable : signalée une fois par jour, date du registre gardée", () => {
  const registre = reg();
  const un = alertesRegistre({ registre, maintenant: a(200), sources: [{ element: "Truc", ok: false }] });
  assert.match(un.messages[0].texte, /non vérifiée aujourd'hui.*Truc/s);
  assert.deepEqual(types(alertesRegistre({ registre, etat: un.etat, maintenant: a(200), sources: [{ element: "Truc", ok: false }] })), []);
  assert.deepEqual(types(alertesRegistre({ registre, etat: un.etat, maintenant: a(90), sources: [{ element: "Truc", ok: false }] })), ["fin-support", "source", "resume-registre"]); // et le résumé du mois, manqué
});
test("fin de support changée à la source : signalée", () => {
  const r = alertesRegistre({ registre: reg(), maintenant: a(200), sources: [{ element: "Truc", ok: true, fin: "2027-10-31" }] });
  assert.match(r.messages[0].texte, /changée à la source.*31\/10\/2027/s);
});

test("résumé le 1er du mois, une fois ; rattrapé le 2 si le 1er a été manqué", () => {
  const registre = reg();
  const v = alertesRegistre({ registre, maintenant: "2027-01-31T09:00:00Z" });
  assert.deepEqual(types(v), []);
  const un = alertesRegistre({ registre, etat: v.etat, maintenant: "2027-02-01T09:00:00Z" });
  assert.deepEqual(types(un), ["resume-registre"]);
  assert.deepEqual(types(alertesRegistre({ registre, etat: un.etat, maintenant: "2027-02-02T09:00:00Z" })), []);
  assert.deepEqual(types(alertesRegistre({ registre, etat: v.etat, maintenant: "2027-02-02T09:00:00Z" })), ["resume-registre"]);
  assert.match(resumer(reg({ elements: [ligne({ echeance: "01/01/2027" })] }), "2027-02-01"), /1 en retard\nEn retard : Truc/);
});

test("registre incomplet : élément, date, version ignorée", () => {
  const decouverts = new Map([["npm:truc@1", ["pnpm-lock.yaml"]], ["image:alpine:3.99", ["Dockerfile"]]]);
  const err = (registre, ignores = []) => controler({ registre, decouverts, ignores }).join("\n");
  assert.match(err(reg()), /image:alpine:3\.99 \(Dockerfile\) : absent du registre/);
  assert.match(err(reg({ elements: [ligne({ echeance: "" })] })), /échéance absente/);
  assert.match(err(reg({ elements: [ligne({ echeance: "bientôt" })] })), /échéance absente ou illisible/);
  assert.match(err(reg({ elements: [ligne({ fin: "" })] })), /« fin » vide/);
  assert.match(err(reg({ elements: [ligne({ fin: "2027-12-31" })] })), /fin de support illisible/);
  assert.match(err(reg({ elements: [ligne({ source: "je crois" })] })), /source officielle absente/);
  assert.match(err(reg({ elements: [ligne(), ligne()] })), /deux lignes/);
  assert.match(err(reg(), ["truc"]), /truc : ignoré dans dependabot\.yml sans ligne au registre/);
  assert.match(err(reg({ ignores: ["| `truc` | majeures | Autre | x |"] }), ["truc"]), /« Autre » n'est pas au registre/);
  assert.match(err(reg({ elements: [ligne({ reperes: "`npm:truc@1` `npm:vieux@2`" })] })), /vieux@2 n'est plus utilisé/);
  assert.match(lireRegistre("# vide").erreurs.join(), /absent/);
});
test("montée de majeure sans toucher au registre : l'essai échoue", () => {
  const lock = (v) => `importers:\n\n  apps/web:\n    dependencies:\n      truc:\n        specifier: ^${v}\n        version: ${v}(react@19.0.0)\n\npackages:\n\n  truc@${v}:\n    resolution: {}\n\nsnapshots:\n`;
  const de = (v) => controler({ registre: reg(), decouverts: decouvrir(["pnpm-lock.yaml"], () => lock(v)), ignores: [] });
  assert.deepEqual(de("1.9.0"), []);
  assert.match(de("2.0.0").join(), /truc@2 .* absent du registre/);
  assert.deepEqual([...versionsDirectes(lock("1.9.0")).get("truc")], ["1.9.0"]);
  assert.ok(paquetsInstalles(lock("1.9.0")).has("truc@1"));
});
test("découverte : étapes, condensats, arguments, actions épinglées par empreinte", () => {
  const f = { "x/Dockerfile": "ARG BASE=alpine:3.24\nFROM golang:1.27@sha256:abc AS outil\nFROM ${BASE}\nCOPY --from=outil /a /a\nFROM outil\n",
    ".github/workflows/w.yml": "jobs:\n  image:\n    runs-on: x\n    steps:\n      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567 # v7.0.1\n      - uses: ./.github/actions/x\n    services:\n      pg:\n        image: postgres:17\n" };
  assert.deepEqual([...decouvrir(Object.keys(f), (n) => f[n]).keys()].sort(), ["action:actions/checkout@7", "image:alpine:3.24", "image:golang:1.27", "image:postgres:17"]);
});
test("ignore de dependabot.yml : les commentaires ne comptent pas", () => {
  assert.deepEqual(ignoresDependabot('updates:\n  - package-ecosystem: "npm"\n    ignore:\n      # - dependency-name: "non"\n      - dependency-name: "next"\n        update-types: ["x"]\n  - package-ecosystem: "github-actions"\n    allow:\n      - dependency-name: "pas-ignore"\n'), ["next"]);
});

test("blocage : seules les nouvelles fonctions sont arrêtées, et une exception se justifie", () => {
  const registre = reg({ elements: [ligne({ echeance: "01/12/2027" })] });
  const b = (titre, corps = "", ajouts = [], auteur) => bloquer({ registre, maintenant: "2027-12-10T00:00:00Z", titre, corps, ajouts, auteur });
  const dette = "Texte\r\nDette : corrige une panne en production\r\n";
  assert.equal(bloquer({ registre, maintenant: "2027-12-01T23:00:00Z", titre: "feat: x" }).bloque, false);
  for (const t of ["feat: page", "Nouvelle page", "refactor: x", "chore: x", "perf(web): x", "constructor: x"]) assert.equal(b(t, dette).bloque, true, t);
  for (const t of ["fix: x", "fix(web)!: x", "secu: x", "deps: x", "source(kiabi): x", "revert: x", "docs: x"]) {
    assert.equal(b(t, dette).bloque, false, t);
    assert.match(b(t).raison, /Dette :/, `${t} sans raison`);
  }
  assert.equal(b("fix: x", "Dette : oui").bloque, true); // raison trop courte
  for (const f of ["apps/web/src/app/promo/page.tsx", "apps/web/src/app/api/x/route.ts", "packages/db/migrations/0099_x.sql", "apps/pipeline/scraper-x.mjs"]) {
    assert.match(b("fix: x", dette, [f]).raison, /elle ajoute/, f);
    assert.equal(b("revert: x", dette, [f]).bloque, false);
  }
  assert.equal(b("chore(deps): bump next", "", [], "dependabot[bot]").bloque, false);
  assert.equal(bloquer({ registre: lireRegistre("# vide"), maintenant: "2027-01-01", titre: "fix: x", corps: dette }).bloque, true);
});

test("le registre du dépôt est lisible et sans erreur de forme", () => {
  assert.deepEqual(lireRegistre(readFileSync(new URL("../../../docs/VERSIONS.md", import.meta.url), "utf8").replace(/\r/g, "")).erreurs, []);
});
