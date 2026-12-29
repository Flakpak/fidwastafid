// Essais de la règle de choix (CI-ECO), sans réseau : node --test .github/scripts/tests/ci-eco.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { choisir, classer, ESSAIS, LOURDS } from "../choisir-essais.mjs";
import { ancienUserAgent, choisirPreuve, decider, examinerPreuve } from "../tri.mjs";
import { JOBS, juger } from "../verdict.mjs";
import { etat } from "../attendre-ci.mjs";

const essais = (...f) => choisir(f).essais;
const SITE = ["qualite", "integration", "image"];

test("documentation seule : aucun essai", () => {
  assert.deepEqual(essais("docs/SUIVI.md", "CLAUDE.md", "docs/audits/ev-audit/resultats/inwi.json", "ops/vps/README.md", "ops/nas/README.md", ".claude/skills/fidwastafid-regles/SKILL.md"), []);
});
test("la documentation lue par un essai n'est pas de la documentation seule", () => assert.deepEqual(essais("docs/migration/bascule-ordre.md"), ["base"]));
test("site seul", () => assert.deepEqual(essais("apps/web/src/app/layout.tsx"), SITE));
test("ops seul : serveur et base, sans Caddy ni coupure", () => assert.deepEqual(essais("ops/vps/bin/fws-sante"), ["ops", "base"]));
test("mélange", () => assert.deepEqual(essais("docs/SUIVI.md", "apps/web/src/app/layout.tsx", "ops/vps/bin/fws-sante"), [...SITE, "ops", "base"]));
test("migrations : base et serveur complets", () => {
  for (const d of ["migrations", "migrations-auth", "migrations-serveur"]) assert.deepEqual(essais(`packages/db/${d}/0099_x.sql`), ["qualite", "integration", "migrations", "image", "ops", "base"]);
});
test("coupure : seulement si Caddy change réellement", () => {
  for (const f of ["ops/vps/provision.sh", "ops/vps/verifier.sh", "ops/vps/bin/fws-caddy-deployer", "ops/vps/bin/fws-caddy-commun", "ops/vps/ci/caddy-essai.sh", "ops/caddy/tests/derniere-version-test.sh"]) {
    assert.ok(!essais(f).includes("coupure"), f);
    assert.ok(essais(f).includes("caddy"), f);
  }
  for (const f of ["ops/caddy/version.env", "ops/caddy/Dockerfile", "ops/vps/etc/Caddyfile-fws", "ops/vps/etc/compose-fws.yml", "ops/vps/ci/caddy-coupure.sh"]) assert.ok(essais(f).includes("coupure"), f);
});
test("fichiers lus par un essai d'un autre domaine", () => {
  assert.ok(essais("apps/web/src/app/page.tsx").includes("ops"));
  assert.ok(essais("apps/pipeline/purger-images.mjs").includes("base"));
  assert.ok(essais("apps/pipeline/remise.mjs").includes("image"));
  assert.ok(essais("packages/ingestion/lib/stockageImages.mjs").includes("base"));
  assert.ok(essais("ops/vps/etc/recette-ingestion.sql").includes("integration"));
});
test("workflows, scripts de la CI, fichiers non classés, liste vide : passage complet", () => {
  for (const f of [".github/workflows/ci.yml", ".github/scripts/tri.mjs", ".github/actions/alerte-issue/action.yml", ".github/dependabot.yml", "package.json", "pnpm-lock.yaml", "tsconfig.base.json", ".dockerignore", "eslint.config.js", "docs/outil.sh", "docs/outil.mjs", "nouveau/fichier.x", "packages/nouveau/index.ts"]) {
    assert.deepEqual(essais("docs/SUIVI.md", f), ESSAIS, f);
  }
  assert.deepEqual(essais(), ESSAIS);
});
test("chaque fichier d'apps, packages, ops et scripts est classé et lance au moins un essai (sauf README d'ops)", () => {
  const suivis = execFileSync("git", ["ls-files", "-z", "apps", "packages", "ops", "scripts"], { encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(suivis.length > 500);
  for (const f of suivis) assert.ok(/^ops\/.*README\.md$/.test(f) ? classer(f).length === 0 : classer(f)?.length > 0, f);
});

const A = "a".repeat(40), B = "b".repeat(40), C = "c".repeat(40);
const bon = () => ({
  execution: { id: 1, path: ".github/workflows/ci.yml", event: "pull_request", head_sha: C, head_repository: { full_name: "x/y" }, status: "completed", conclusion: "success" },
  preuve: { arbre: A, essais: SITE, date: "2026-12-22T10:00:00Z" }, arbre: A, commit: C, depot: "x/y", maintenant: "2026-12-22T12:00:00Z",
});
test("preuve admise, puis refusée dès qu'un seul élément change", () => {
  assert.deepEqual(examinerPreuve(bon()).essais, SITE);
  const refus = {
    "arbre différent": (p) => { p.arbre = B; },
    "arbre absent": (p) => { p.arbre = undefined; p.preuve.arbre = undefined; },
    "sans preuve": (p) => { p.preuve = undefined; },
    "sans exécution": (p) => { p.execution = undefined; },
    "exécution en échec": (p) => { p.execution.conclusion = "failure"; },
    "exécution annulée": (p) => { p.execution.conclusion = "cancelled"; },
    "exécution en cours": (p) => { p.execution.status = "in_progress"; p.execution.conclusion = null; },
    "fork": (p) => { p.execution.head_repository.full_name = "z/y"; },
    "autre workflow": (p) => { p.execution.path = ".github/workflows/x.yml"; },
    "autre événement": (p) => { p.execution.event = "workflow_dispatch"; },
    "autre commit": (p) => { p.execution.head_sha = B; },
    "trop ancienne": (p) => { p.maintenant = "2026-12-30T12:00:00Z"; },
    "sans date": (p) => { delete p.preuve.date; },
    "essai inconnu": (p) => { p.preuve.essais = ["tout"]; },
  };
  for (const [nom, changer] of Object.entries(refus)) { const p = bon(); changer(p); const r = examinerPreuve(p); assert.deepEqual(r.essais, [], nom); assert.equal(r.date, undefined, nom); }
});

test("deux passages du même commit (PR 424) : l'annulé est ignoré, la preuve complète gagne, un échec ou un passage en cours refuse tout", () => {
  const { execution, preuve, ...contexte } = bon();
  const passage = (id, conclusion, essais, status = "completed") => ({ ...execution, id, status, conclusion, essais });
  const choix = (...executions) => choisirPreuve({ executions, lire: (r) => r.essais && { ...preuve, essais: r.essais }, ...contexte });
  const rapides = ["qualite", "integration"], pret = passage(1, "success", SITE), brouillon = passage(2, "success", rapides);
  assert.deepEqual(choix(pret, passage(2, "cancelled")).essais, SITE);
  assert.deepEqual(choix(passage(1, "cancelled"), passage(2, "success", SITE)).essais, SITE);
  assert.deepEqual(choix(pret, brouillon).essais, SITE);
  assert.deepEqual(choix(brouillon).essais, rapides);
  assert.deepEqual(choix(pret, passage(2, "success")).essais, SITE);
  for (const autre of [passage(2, "failure"), passage(2, null, undefined, "in_progress"), passage(0, "failure"), passage(2, "timed_out")]) {
    const r = choix(pret, autre); assert.deepEqual(r.essais, []); assert.equal(r.date, undefined);
  }
  for (const rien of [[], [passage(1, "cancelled")], [passage(1, "success")]]) assert.equal(choix(...rien).date, undefined);
});

const workflow = (f) => readFileSync(new URL(`../../workflows/${f}`, import.meta.url), "utf8");
test("un passage de brouillon et un passage « prête » ne s'annulent jamais l'un l'autre", () => {
  for (const f of ["ci.yml", "caddy-image.yml", "postgres-image.yml"]) assert.match(workflow(f), /\n {2}group: .*github\.event\.pull_request\.draft && /, f);
});
test("PRIVE-1 : le paquet privé n'est créé qu'après le verdict, sur les trois images, jamais malgré un échec", () => {
  for (const f of ["web-image.yml", "caddy-image.yml", "postgres-image.yml"]) {
    const etapes = workflow(f).split(/\n {6}- /);
    const verdict = etapes.findIndex((e) => e.includes("attendre-ci.mjs")), paquet = etapes.findIndex((e) => e.includes("ops/images/paquet-prive.sh"));
    assert.ok(verdict > 0 && paquet > verdict, f);
    assert.ok(etapes[verdict].includes("if: ${{ github.event_name == 'push' }}") && !etapes[verdict].includes("continue-on-error"), f);
    assert.ok(etapes.slice(verdict + 1, paquet + 1).every((e) => !/always\(\)|failure\(\)|cancelled\(\)/.test(e)), f);
    assert.ok(etapes.slice(1, verdict).every((e) => !/docker push|push: true/.test(e)), f);
  }
});

const prouve = (e) => () => ({ essais: e, date: "2026-12-22T10:00:00Z", raison: "identique" });
const site = ["apps/web/src/app/layout.tsx"], ops = ["ops/vps/bin/fws-sante"], doc = ["docs/SUIVI.md"];
test("main : arbre prouvé = rien à rejouer ; non prouvé = passage complet ; preuve incomplète = le reste est joué", () => {
  assert.deepEqual(decider({ evenement: "push", fichiers: site, trouverPreuve: prouve(SITE) }).joues, []);
  assert.deepEqual(decider({ evenement: "push", fichiers: site }).joues, ESSAIS);
  assert.deepEqual(decider({ evenement: "push", fichiers: site, trouverPreuve: prouve(["qualite", "image"]) }).joues, ["integration"]);
  assert.deepEqual(decider({ evenement: "push", fichiers: doc }).joues, []);
  assert.deepEqual(decider({ evenement: "push", fichiers: [] }).joues, ESSAIS);
});
test("PR : brouillon = lourds reportés ; prête = tout, sauf ce que le brouillon a déjà prouvé", () => {
  const b = decider({ evenement: "pull_request", brouillon: true, fichiers: [...site, ...ops] });
  assert.deepEqual(b.joues, ["qualite", "integration", "ops"]);
  assert.deepEqual(b.reportes, ["image", "base"]);
  assert.deepEqual(decider({ evenement: "pull_request", fichiers: [...site, ...ops] }).joues, [...SITE, "ops", "base"]);
  assert.deepEqual(decider({ evenement: "pull_request", fichiers: [...site, ...ops], trouverPreuve: prouve(b.joues) }).joues, ["image", "base"]);
  assert.deepEqual(decider({ evenement: "pull_request", brouillon: true, fichiers: doc }).reportes, []);
});
test("nuit, dimanche, à la demande", () => {
  assert.deepEqual(decider({ evenement: "schedule" }).joues, ["integration", "migrations"]);
  assert.deepEqual(decider({ evenement: "schedule", dimanche: true }).joues, ESSAIS);
  assert.deepEqual(decider({ evenement: "workflow_dispatch" }).joues, ESSAIS);
});

const besoins = (d, res = {}) => {
  const outputs = { arbre: A, reportes: d.reportes.join(" "), prouves: d.prouves.join(" "), date_preuve: "" };
  for (const e of ESSAIS) outputs[e] = d.joues.includes(e) ? "oui" : "non";
  const b = { tri: { result: "success", outputs } };
  for (const [j, es] of Object.entries(JOBS)) b[j] = { result: res[j] ?? (es.some((e) => d.joues.includes(e)) ? "success" : "skipped"), outputs: {} };
  return b;
};
test("verdict : un essai prévu mais en échec, annulé ou ignoré empêche la fusion", () => {
  const d = decider({ evenement: "pull_request", fichiers: [...site, ...ops] });
  assert.deepEqual(juger(besoins(d), "2026-12-22T10:00:00Z").erreurs, []);
  for (const job of ["quality", "integration", "docker", "ops", "base"]) for (const r of ["failure", "cancelled", "skipped"]) assert.equal(juger(besoins(d, { [job]: r })).erreurs.length, 1, `${job} ${r}`);
  assert.equal(juger(besoins(d, { caddy: "success" })).erreurs.length, 1);
  assert.ok(juger({ tri: { result: "failure" } }).erreurs.length);
  const b = besoins(d); delete b.tri.outputs.base; assert.ok(juger(b).erreurs.length);
});
test("verdict : preuve cumulée, essai partiel de Dependabot jamais prouvé, date d'origine gardée", () => {
  const d = decider({ evenement: "pull_request", fichiers: [...site, ...ops], trouverPreuve: prouve(["qualite", "integration", "ops"]) });
  const b = besoins(d); b.tri.outputs.date_preuve = "2026-12-20T10:00:00Z";
  assert.deepEqual(juger(b, "2026-12-22T10:00:00Z").preuve, { arbre: A, essais: [...SITE, "ops", "base"], date: "2026-12-20T10:00:00Z" });
  const c = besoins(decider({ evenement: "pull_request", fichiers: site })); c.integration.outputs.complet = "non";
  assert.deepEqual(juger(c, "x").preuve.essais, ["qualite", "image"]);
});
test("publication depuis main : seulement après la réussite du verdict de ce commit", () => {
  const v = (status, conclusion) => [{ name: "openapi-check", status, conclusion }];
  assert.equal(etat(undefined, []), "attente");
  assert.equal(etat({ status: "in_progress" }, []), "attente");
  assert.equal(etat({ status: "in_progress" }, v("completed", "success")), "oui");
  assert.equal(etat({ status: "completed" }, v("completed", "failure")), "non");
  assert.equal(etat({ status: "completed" }, v("completed", "cancelled")), "non");
  assert.equal(etat({ status: "completed" }, []), "non");
});
test("ancien User-Agent dans la documentation", () => {
  const ancien = "FidwastafidBot/1.0 (+https://fidwastafid" + ".com)";
  assert.deepEqual(ancienUserAgent(["docs/x.md", "docs/CONTRAT-V1.md", "x.png"], () => ancien), ["docs/x.md"]);
  assert.deepEqual(ancienUserAgent(["docs/x.md"], () => "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)"), []);
});
test("ci.yml : chaque essai a sa condition prudente, chaque job compte dans le verdict", () => {
  const ci = readFileSync(new URL("../../workflows/ci.yml", import.meta.url), "utf8");
  for (const e of ESSAIS) assert.ok(ci.includes(`needs.tri.outputs.${e} != 'non'`), e);
  const needs = /openapi-check:[\s\S]*?needs: \[([^\]]+)\]/.exec(ci)[1].split(",").map((x) => x.trim()).sort();
  assert.deepEqual(needs, ["tri", ...Object.keys(JOBS)].sort());
  assert.ok(LOURDS.every((e) => ESSAIS.includes(e)));
});
