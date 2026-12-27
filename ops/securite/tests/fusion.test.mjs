// fusion.test.mjs — SEC-AUTO-2 (C4, C7) : décisions de fusion avec PR, versions et horloges simulées. Aucun réseau.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ESSAIS_BASE, changements, classe, collectePossible, deciderFusion, deciderFusionBase, directes, essaiJoue, refuseesPresentes, seulesVersions, suivre, suivreBase } from "../fusion.mjs";
import { interrupteur } from "../interrupteur.mjs";

const T = "2026-12-29T13:00:00Z"; // 14:00 à Paris
const TETE = "a".repeat(40);
/** Fichier de versions minimal : web et pipeline = dépendances directes ; autres = paquets installés par elles. */
const lock = ({ web = { next: "15.5.31", react: "19.2.8" }, pipeline = { cheerio: "1.2.0" }, autres = { undici: "7.28.0" }, entete = "" } = {}) => {
  const deps = (d) => Object.entries(d).map(([n, v]) => `      ${n}:\n        specifier: ^${v}\n        version: ${v}\n`).join("");
  const tous = Object.entries({ ...autres, ...pipeline, ...web }).map(([n, v]) => `  ${n}@${v}:\n    resolution: {integrity: sha512-x}\n\n`).join("");
  return `lockfileVersion: '9.0'\n${entete}\nimporters:\n\n  apps/pipeline:\n    dependencies:\n${deps(pipeline)}\n  apps/web:\n    dependencies:\n${deps(web)}\npackages:\n\n${tous}snapshots:\n\n`;
};
const paquet = (deps, plus = {}) => JSON.stringify({ name: "web", scripts: { test: "x" }, dependencies: deps, ...plus });
const maj = (web, o = {}) => [
  { nom: "apps/web/package.json", statut: "modified", avant: paquet({ next: "^15.5.31", react: "^19.2.8" }), apres: paquet({ next: `^${web.next ?? "15.5.31"}`, react: `^${web.react ?? "19.2.8"}` }) },
  { nom: "pnpm-lock.yaml", statut: "modified", avant: lock(), apres: lock({ web: { next: "15.5.31", react: "19.2.8", ...web }, ...o }) },
];
const ESSAIS = ["qualite", "integration", "image"];
const cas = (o = {}) => ({
  pr: { numero: 1, etat: "open", brouillon: false, auteur: { login: "dependabot[bot]", id: 49699333, type: "Bot" }, branche: "dependabot/npm_and_yarn/next-15.5.32", base: "main", memeDepot: true, tete: TETE, ...o.pr },
  commits: o.commits ?? [{ sha: TETE, auteur: "dependabot[bot]", committeur: "web-flow", verifie: true }],
  fichiers: o.fichiers ?? maj({ next: "15.5.32" }),
  verdict: o.verdict === undefined ? { commit: TETE, conclusion: "success", requis: ESSAIS, joues: ESSAIS, integration: "simule" } : o.verdict,
  avis: o.avis ?? { next: [], react: [], cheerio: [], undici: [] },
  publications: o.publications ?? { next: { "15.5.32": "2026-12-20T00:00:00Z", "15.6.0": "2026-12-01T00:00:00Z", "16.5.3": "2026-12-01T00:00:00Z" }, react: { "19.2.9": "2026-10-14T00:00:00Z" }, undici: { "7.30.5": "2026-12-01T00:00:00Z" } },
  exposes: new Set(["next", "react"]), inter: interrupteur(o.inter ?? "MARCHE", T), refusees: o.refusees ?? [], enCours: o.enCours ?? null,
  fenetre: o.fenetre ?? "libre", heureParis: o.heureParis ?? "2026-12-29 14:00 2", gel: o.gel ?? "AUCUN", maintenant: T,
});
const d = (o) => deciderFusion(cas(o));
const est = (o, action, motif) => { const r = d(o); assert.equal(r.action, action, r.raison); assert.match(r.raison, motif); };
const faille = (nom, plage, corrigee, severity = "high") => ({ [nom]: [{ severity, vulnerabilities: [{ package: { name: nom }, vulnerable_version_range: plage, patched_versions: corrigee }] }] });

test("corrective de plus de trois jours, tout est bon : fusionnée", () => {
  est({}, "fusionner", /dernière corrective/);
  assert.equal(d({}).nom, "next 15.5.31 → 15.5.32");
  assert.deepEqual(d({}).elements, ["next@15.5.32"]);
});
test("mineure : refusée, sauf si elle corrige une faille ; majeure : toujours refusée", () => {
  est({ fichiers: maj({ next: "15.6.0" }) }, "refuser", /mineure sans faille/);
  est({ fichiers: maj({ next: "15.6.0" }), avis: faille("next", "< 15.6.0", "15.6.0") }, "fusionner", /corrige une faille/);
  est({ fichiers: maj({ next: "16.5.3" }) }, "refuser", /version majeure/);
  est({ fichiers: maj({ next: "16.5.3" }), avis: faille("next", "< 16.5.3", "16.5.3", "critical") }, "refuser", /version majeure/);
  est({ fichiers: maj({ next: "15.5.30" }) }, "refuser", /version retour/);
  est({ fichiers: maj({ next: "15.5.33-canary.1" }) }, "refuser", /préversion|autre chose/);
  assert.deepEqual([classe("0.35.3", "0.36.0"), classe("0.35.3", "0.35.6"), classe("1.2.0", "1.3.0"), classe(null, "1.0.0")], ["majeure", "corrective", "mineure", "nouveau"]);
});
test("version de moins de trois jours : attend, sauf correctif de sécurité ; date inconnue : attend", () => {
  const recente = { next: { "15.5.32": "2026-12-27T00:00:00Z" } };
  est({ publications: recente }, "attendre", /moins de trois jours/);
  est({ publications: recente, avis: faille("next", ">= 15.5.0, <= 15.5.31", "15.5.32") }, "fusionner", /corrige une faille/);
  est({ publications: {} }, "attendre", /date de publication inconnue/);
});
test("un faux correctif de sécurité ne passe pas : l'avis doit toucher l'ancienne version et plus la nouvelle", () => {
  const recente = { next: { "15.5.32": "2026-12-28T00:00:00Z" } };
  for (const a of [faille("next", "<= 15.5.32", "15.5.33"), faille("next", "< 15.5.31", "15.5.31"), faille("react", "< 99", "99.0.0"), faille("next", "toutes", "")]) est({ publications: recente, avis: { next: [], ...a } }, "attendre", /trois jours/);
});
test("avis illisibles : attend, jamais « rien à signaler »", () => est({ avis: { next: null } }, "attendre", /avis de sécurité illisibles/));

test("essais rouges, en cours, absents, d'un autre commit : pas de fusion", () => {
  const v = (o) => ({ commit: TETE, conclusion: "success", requis: ESSAIS, joues: ESSAIS, integration: "complet", ...o });
  est({ verdict: v({ conclusion: "failure" }) }, "refuser", /essais en échec/);
  est({ verdict: v({ conclusion: null }) }, "attendre", /en cours/);
  est({ verdict: null }, "attendre", /absents/);
  est({ verdict: v({ commit: "b".repeat(40) }) }, "attendre", /absents/);
});
test("essai sauté : ne vaut pas réussi", () => {
  const v = (o) => ({ commit: TETE, conclusion: "success", requis: ESSAIS, joues: ESSAIS, integration: "complet", ...o });
  est({ verdict: v({ integration: "saute" }) }, "refuser", /sauté/);
  est({ verdict: v({ integration: undefined }) }, "refuser", /sauté/);
  est({ verdict: v({ joues: ["qualite", "integration"] }) }, "refuser", /non joué : image/);
  est({ verdict: v({ requis: [], joues: [] }) }, "refuser", /non joué/);
});

test("fichier de code, workflow, réglage ou script ajouté : pas de fusion", () => {
  const plus = (nom, statut = "modified") => ({ fichiers: [...maj({ next: "15.5.32" }), { nom, statut, avant: "", apres: "" }] });
  for (const f of ["apps/web/src/app/page.tsx", ".github/workflows/ci.yml", "pnpm-workspace.yaml", ".npmrc", "apps/web/Dockerfile", "packages/db/src/package.json"]) est(plus(f), "refuser", /hors versions/);
  est(plus("packages/x/package.json", "added"), "refuser", /hors versions/);
  const m = (apres) => { const f = maj({ next: "15.5.32" }); f[0].apres = apres; return { fichiers: f }; };
  est(m(paquet({ next: "^15.5.32", react: "^19.2.8" }, { scripts: { test: "x", postinstall: "curl x" } })), "refuser", /autre chose que des versions/);
  est(m(paquet({ next: "^15.5.32", react: "^19.2.8", nouveau: "^1.0.0" })), "refuser", /autre chose/);
  est(m(paquet({ next: "npm:autre@15.5.32", react: "^19.2.8" })), "refuser", /autre chose/);
  assert.equal(seulesVersions("{", "{"), false);
});
test("pnpm-lock.yaml : réglages changés, archive hors du registre, paquet nouveau, fichier absent", () => {
  const f = (apres) => { const x = maj({ next: "15.5.32" }); x[1].apres = apres; return { fichiers: x }; };
  est(f(lock({ web: { next: "15.5.32", react: "19.2.8" }, entete: "overrides:\n  x: 1\n" })), "refuser", /réglages changés/);
  est(f(lock({ web: { next: "15.5.32", react: "19.2.8" } }).replace("{integrity: sha512-x}", "{tarball: https://x.test/a.tgz}")), "refuser", /hors du registre/);
  est({ fichiers: maj({ next: "15.5.32" }, { autres: { undici: "7.28.0", inconnu: "1.0.0" } }) }, "refuser", /paquet nouveau/);
  est({ fichiers: [maj({ next: "15.5.32" })[0]] }, "refuser", /absent/);
  est({ fichiers: maj({}) }, "refuser", /aucune version changée/);
});
test("Next.js doit être seul ; React peut venir sans lui", () => {
  est({ fichiers: maj({ next: "15.5.32", react: "19.2.9" }) }, "refuser", /seul/);
  est({ fichiers: maj({ react: "19.2.9" }) }, "fusionner", /corrective/);
});

test("auteur inconnu, usurpé, commit ajouté, fork, branche ou état inattendu", () => {
  const auteur = (o) => ({ pr: { auteur: { login: "dependabot[bot]", id: 49699333, type: "Bot", ...o } } });
  for (const o of [{ login: "Flakpak" }, { id: 1 }, { type: "User" }, { login: "dependabot" }]) est(auteur(o), "refuser", /auteur inconnu/);
  const bon = { sha: TETE, auteur: "dependabot[bot]", committeur: "web-flow", verifie: true };
  const premier = { ...bon, sha: "b".repeat(40) };
  est({ commits: [{ ...premier, auteur: "autre" }, bon] }, "refuser", /quelqu'un d'autre/);
  est({ commits: [{ ...bon, verifie: false }] }, "refuser", /non signé/);
  est({ commits: [{ ...bon, committeur: "autre" }] }, "refuser", /quelqu'un d'autre/);
  est({ commits: [premier] }, "refuser", /incomplète/);
  est({ commits: [] }, "refuser", /incomplète/);
  est({ pr: { memeDepot: false } }, "refuser", /branche ou dépôt/);
  est({ pr: { branche: "ma-branche" } }, "refuser", /branche ou dépôt/);
  est({ pr: { brouillon: true } }, "refuser", /brouillon/);
});

test("interrupteur : absent, arrêté, date dépassée ou illisible : rien ne passe", () => {
  for (const v of ["", "ARRET 2027-01-05", "ARRET 2026-12-01", "oui"]) est({ inter: v || " " }, "attendre", /interrupteur/);
});
test("fenêtre interdite, deux mises à jour à la fois, version déjà refusée", () => {
  est({ fenetre: "vague de 17:00" }, "attendre", /fenêtre interdite/);
  est({ enCours: { nom: "react 19.2.9" } }, "attendre", /déjà en cours/);
  est({ refusees: ["next@15.5.32"] }, "refuser", /déjà été refusée/);
});

test("collecte : correctif de sécurité seulement, de 13:30 à 17:00, jamais la veille d'un contrôle", () => {
  const o = { fichiers: maj({}, { autres: { undici: "7.30.5" } }), avis: faille("undici", "< 7.30.5", "7.30.5") };
  est(o, "fusionner", /faille/);
  est({ ...o, avis: { undici: [] } }, "refuser", /sans faille corrigée/);
  est({ ...o, heureParis: "2026-12-29 13:29 2" }, "attendre", /entre 13:30 et 17:00/);
  est({ ...o, heureParis: "2026-12-29 17:00 2" }, "attendre", /entre 13:30 et 17:00/);
  est({ ...o, gel: "2026-12-30" }, "attendre", /veille/);
  est({ ...o, gel: "2026-12-25 2026-12-30" }, "attendre", /veille/);
  est({ ...o, gel: "2026-12-31" }, "fusionner", /faille/);
  for (const gel of ["", "demain"]) est({ ...o, gel: gel || " " }, "attendre", /MAJ_GEL_COLLECTE/);
  assert.match(collectePossible({ heureParis: "2026-12-29 10:00 2", gel: "2026-12-29" }), /matin/);
  // le site seul n'attend pas l'après-midi
  est({ heureParis: "2026-12-29 11:00 2", gel: " " }, "fusionner", /corrective/);
});

test("après la fusion : installée, en cours, essais rouges, image rouge, retour arrière, site muet", () => {
  const e = { nom: "next 15.5.32", commit: TETE, date: T, elements: ["next@15.5.32"] };
  const apres = (h) => new Date(new Date(T).getTime() + h * 3_600_000).toISOString();
  const s = (o, h = 1) => suivre({ enCours: e, site: { ok: true, commit: "b".repeat(40) }, ci: null, image: null, maintenant: apres(h), ...o });
  assert.equal(suivre({}).etat, "rien");
  assert.equal(s({}).etat, "en cours");
  assert.equal(s({ site: { ok: true, commit: TETE } }).etat, "installée");
  assert.equal(s({ contient: true }).etat, "installée"); // un commit plus récent est en ligne
  assert.equal(s({ site: { ok: false, commit: TETE } }).etat, "en cours");
  assert.match(s({ ci: "failure" }).message, /REFUSÉE.*Essais de main/);
  assert.equal(s({ image: "failure" }).etat, "refusée");
  assert.equal(s({ image: "failure", mainAvance: true }).etat, "en cours");
  assert.match(s({ image: "success" }, 4).message, /ancien commit/); // le serveur est revenu à l'image précédente
  assert.equal(s({ mainAvance: true }, 4).etat, "en cours");
  assert.match(s({ site: null }, 4).message, /non vérifiée/);
});
test("version refusée encore dans main : publication bloquée", () => {
  assert.deepEqual(refuseesPresentes(lock(), ["next@15.5.31", "next@15.5.30", "@a/b@1.0.0"]), ["next@15.5.31"]);
  assert.deepEqual(refuseesPresentes(lock(), []), []);
});
test("lecture du fichier de versions : portée, plusieurs versions", () => {
  const avant = "importers:\n\n  .:\n    devDependencies:\n      '@a/b':\n        specifier: ^1.0.0\n        version: 1.0.0(react@19.2.8)\n\npackages:\n\n  '@a/b@1.0.0':\n    resolution: {}\n\n  c@1.0.0:\n    resolution: {}\n\n  c@2.0.0:\n    resolution: {}\n\nsnapshots:\n";
  assert.deepEqual(directes(avant), { ".": { "@a/b": "1.0.0" } });
  assert.deepEqual(changements(avant, avant.replaceAll("@a/b@1.0.0", "@a/b@1.0.1").replaceAll("c@1.0.0", "c@1.0.4")), [{ nom: "@a/b", de: "1.0.0", vers: "1.0.1" }, { nom: "c", de: "1.0.0", vers: "1.0.4" }]);
  assert.deepEqual(changements(avant, avant.replace("  c@2.0.0:", "  c@2.0.0:\n    resolution: {}\n\n  c@2.0.1:")), [{ nom: "c", de: "2.0.0", vers: "2.0.1" }]);
});
test("passage à l'heure d'été : la fenêtre de la collecte suit l'heure de Paris", () => {
  const paris = (iso) => execFileSync("bash", ["ops/securite/fenetres.sh", "paris", String(Date.parse(iso) / 1000)], { cwd: fileURLToPath(new URL("../../..", import.meta.url)), encoding: "utf8" }).trim();
  const libre = (iso) => collectePossible({ heureParis: paris(iso), gel: "AUCUN" }) === null;
  assert.deepEqual([libre("2027-03-27T12:15:00Z"), libre("2027-03-27T12:30:00Z")], [false, true]); // hiver : 13:15, 13:30
  assert.deepEqual([libre("2027-03-28T11:15:00Z"), libre("2027-03-28T11:30:00Z"), libre("2027-03-28T15:00:00Z")], [false, true, false]); // été : 13:15, 13:30, 17:00
});

const sha = (c) => `sha256:${c.repeat(64)}`;
const dockerfile = (pg = "1", go = "2", o = {}) => `FROM golang:1.27-trixie@${sha(go)} AS gosu\nRUN x\n\nFROM postgres:${o.etiquette ?? "17-trixie"}@${sha(pg)}\n${o.plus ?? ""}CMD ["postgres"]\n`;
const casBase = (o = {}) => deciderFusionBase({
  ...cas({ pr: { branche: "dependabot/docker/ops/postgres/postgres-3333333", ...o.pr }, inter: o.inter, enCours: o.enCours, fenetre: o.fenetre, refusees: o.refusees }),
  interBase: o.interBase === undefined ? "MARCHE" : o.interBase, fichiers: o.fichiers ?? [{ nom: "ops/postgres/Dockerfile", statut: "modified", avant: dockerfile(), apres: o.apres ?? dockerfile("3") }],
  dates: o.dates ?? { [`postgres:17-trixie@${sha("3")}`]: "2026-12-19T07:00:00Z" }, essais: o.essais ?? Object.fromEntries(ESSAIS_BASE.map((e) => [e, "success"])),
});
const estBase = (o, action, motif) => { const r = casBase(o); assert.equal(r.action, action, r.raison); assert.match(r.raison, motif); };
test("PostgreSQL : interrupteur propre, livré arrêté ; en marche, seul un condensat plus récent de la même étiquette passe", () => {
  for (const interBase of [undefined, "", "marche", "ARRET 2027-01-01"]) assert.equal(deciderFusionBase({ ...cas(), interBase }).action, "attendre");
  estBase({ inter: " " }, "attendre", /interrupteur : jamais activé/);
  estBase({}, "fusionner", /même série/);
  assert.equal(casBase().nom, "image PostgreSQL (postgres:17-trixie 333333333333)");
  estBase({ apres: dockerfile("3", "2", { etiquette: "18-trixie" }) }, "refuser", /étiquette ou contenu/);
  estBase({ apres: dockerfile("3", "2", { plus: "RUN curl x\n" }) }, "refuser", /étiquette ou contenu/);
  estBase({ apres: dockerfile() }, "refuser", /aucune version/);
  estBase({ fichiers: [{ nom: "ops/postgres/Dockerfile", statut: "modified", avant: dockerfile(), apres: dockerfile("3") }, { nom: "a.sh", statut: "added" }] }, "refuser", /autre fichier/);
});
test("PostgreSQL : provenance, trois jours, essais, moment, version refusée", () => {
  const x = `postgres:17-trixie@${sha("3")}`;
  estBase({ pr: { branche: "dependabot/npm_and_yarn/x" } }, "refuser", /branche/);
  estBase({ pr: { auteur: { login: "x", id: 1, type: "User" } } }, "refuser", /auteur/);
  estBase({ dates: {} }, "attendre", /date de publication inconnue/);
  estBase({ dates: { [x]: "2026-12-28T00:00:00Z" } }, "attendre", /trois jours/);
  estBase({ dates: { [x]: "illisible" } }, "attendre", /trois jours/);
  for (const e of ESSAIS_BASE) {
    const essais = Object.fromEntries(ESSAIS_BASE.map((n) => [n, "success"]));
    estBase({ essais: { ...essais, [e]: "failure" } }, "refuser", /en échec/);
    estBase({ essais: { ...essais, [e]: null } }, "attendre", /absents ou en cours/);
  }
  const v = (o) => essaiJoue({ conclusion: "success", joues: ["base"], ...o }, "base");
  assert.deepEqual([v({}), v({ joues: ["ops"] }), v({ conclusion: "failure" }), v({ conclusion: null }), essaiJoue(null, "base")], ["success", "failure", "failure", null, null]);
  estBase({ refusees: [x] }, "refuser", /déjà été refusée/);
  estBase({ enCours: { nom: "next" } }, "attendre", /déjà en cours/);
  estBase({ fenetre: "vague(17h)" }, "attendre", /interdite/);
  const s = (o, date = T) => suivreBase({ enCours: { nom: "pg", date }, ci: null, image: null, maintenant: T, ...o });
  assert.deepEqual([s({}).etat, s({ ci: "failure" }).etat, s({ image: "failure" }).etat, s({ image: "success" }).etat], ["en cours", "refusée", "refusée", "publiée"]);
  assert.match(s({}, "2026-12-29T09:00:00Z").message, /non vérifiée/);
});
