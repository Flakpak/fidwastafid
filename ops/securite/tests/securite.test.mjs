// Essais simulés de SEC-AUTO-1 : horloge, catalogue KEV, Trivy et Discord simulés. Aucun message ne part vers le vrai salon :
// l'envoi est détourné vers un fichier (SECURITE_DISCORD_SORTIE) et toute tentative réseau fait échouer l'essai.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { normaliser, decider, muette, envoyerMessages, memeSerie } from "../securite.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const FENETRES = join(ICI, "..", "fenetres.sh");
const T0 = "2026-12-21T09:17:00Z"; // un lundi
const jour = (n, h = "09:17:00") => new Date(Date.parse(`2026-12-20T${h}Z`) + n * 24 * 3600 * 1000).toISOString();

const vuln = (id, pkg, sev, inst, fix, classe = "os-pkgs", cible = "alpine") => ({ classe, cible, v: { VulnerabilityID: id, PkgName: pkg, Severity: sev, InstalledVersion: inst, FixedVersion: fix } });
function rapport(liste) {
  const par = {};
  for (const { classe, cible, v } of liste) (par[`${classe}|${cible}`] ||= { Class: classe, Target: cible, Vulnerabilities: [] }).Vulnerabilities.push(v);
  return { Results: Object.values(par) };
}
const propre = rapport([]);
const kevAvec = (...ids) => ({ vulnerabilities: ids.map((cveID) => ({ cveID })) });
function analyser({ site = propre, caddy = propre, postgres = propre, kev = kevAvec(), kevInjoignable = false, serie, maintenant = jour(0) }) {
  return normaliser({ rapports: { site, caddy, postgres }, kev: kevInjoignable ? null : kev, kevInjoignable, serieSuivante: serie, maintenant });
}
const types = (d) => d.messages.map((m) => m.type).filter((t) => t !== "resume"); // le résumé du lundi est testé à part
const tous = (d) => d.messages.map((m) => m.type);

test("faille corrigeable : le site est reconstruit, sans alerte", () => {
  const a = analyser({ site: rapport([vuln("CVE-2026-1", "busybox", "HIGH", "1.37.0-r20", "1.37.0-r24")]) });
  const d = decider({ analyse: a, etat: {}, maintenant: jour(0) });
  assert.equal(d.reconstruire.site, true);
  assert.equal(d.reconstruire.caddy, false);
  assert.deepEqual(types(d), []);
  assert.ok(d.etat.tentatives["site|CVE-2026-1|busybox"]);
});

test("reconstruction inutile : alerte, pas de nouvelle tentative avant 24 h", () => {
  const faille = rapport([vuln("CVE-2026-1", "busybox", "HIGH", "1.37.0-r20", "1.37.0-r24")]);
  const j0 = decider({ analyse: analyser({ site: faille, maintenant: jour(0) }), etat: {}, maintenant: jour(0) });
  // 10 h plus tard (relance manuelle) : la faille est toujours là, la tentative date de moins de 24 h
  const m10 = jour(0, "19:17:00");
  const d10 = decider({ analyse: analyser({ site: faille, maintenant: m10 }), etat: j0.etat, maintenant: m10 });
  assert.equal(d10.reconstruire.site, false, "pas de nouvelle tentative avant 24 h");
  assert.deepEqual(types(d10), ["alerte"]);
  assert.match(d10.messages[0].texte, /reconstruction automatique n'a pas corrigé/);
  // le lendemain à la même heure : 24 h écoulées, nouvelle tentative autorisée ; l'alerte devient un simple rappel du jour
  const j1 = decider({ analyse: analyser({ site: faille, maintenant: jour(1) }), etat: d10.etat, maintenant: jour(1) });
  assert.equal(j1.reconstruire.site, true);
  assert.deepEqual(types(j1), ["rappel"]);
});

test("trois tentatives sans effet : plus de reconstruction, l'alerte reste rappelée", () => {
  const faille = rapport([vuln("CVE-2026-1", "busybox", "HIGH", "1.37.0-r20", "1.37.0-r24")]);
  let etat = {};
  let dernier;
  for (let n = 0; n < 5; n++) {
    dernier = decider({ analyse: analyser({ site: faille, maintenant: jour(n) }), etat, maintenant: jour(n) });
    etat = dernier.etat;
    if (n < 3) assert.equal(dernier.reconstruire.site, true, `tentative ${n + 1}`);
  }
  assert.equal(dernier.reconstruire.site, false);
  assert.deepEqual(types(dernier), ["rappel"]);
});

test("faille critique sans correctif : alerte avec composant, exposition, correctif, action", () => {
  const a = analyser({ caddy: rapport([vuln("CVE-2026-9", "libfoo", "CRITICAL", "1.0", "")]) });
  const d = decider({ analyse: a, etat: {}, maintenant: jour(0) });
  assert.deepEqual(types(d), ["alerte"]);
  const t = d.messages[0].texte;
  assert.match(t, /serveur web Caddy/);
  assert.match(t, /CVE-2026-9/);
  assert.match(t, /exposé à Internet : oui/);
  assert.match(t, /correctif : non/);
  assert.match(t, /action : aucun correctif publié/);
  assert.equal(d.reconstruire.caddy, false);
});

test("faille grave sans correctif et hors catalogue : pas d'alerte, rien que le résumé du lundi", () => {
  const a = analyser({ postgres: rapport([vuln("CVE-2026-5", "libbar", "HIGH", "1.0", "")]), maintenant: T0 });
  const d = decider({ analyse: a, etat: {}, maintenant: T0 });
  assert.deepEqual(tous(d), ["resume"]);
  assert.match(d.messages[0].texte, /base PostgreSQL : 1 faille/);
  assert.match(d.messages[0].texte, /Aucune de celles-ci n'est au catalogue/);
  // un jour qui n'est pas un lundi : aucun message
  const mardi = jour(2); // 22/12/2026 est un mardi
  assert.deepEqual(tous(decider({ analyse: analyser({ postgres: rapport([vuln("CVE-2026-5", "libbar", "HIGH", "1.0", "")]), maintenant: mardi }), etat: {}, maintenant: mardi })), []);
});

test("faille grave présente au catalogue KEV : alerte immédiate, même sans correctif", () => {
  const a = analyser({ site: rapport([vuln("CVE-2026-7", "libx", "HIGH", "2.0", "")]), kev: kevAvec("CVE-2026-7") });
  const d = decider({ analyse: a, etat: {}, maintenant: jour(0) });
  assert.deepEqual(types(d), ["alerte"]);
  assert.match(d.messages[0].texte, /déjà exploitée \(catalogue CISA\) : oui/);
  assert.match(d.messages[0].texte, /faille déjà exploitée/);
});

test("catalogue KEV injoignable : dit dans le résultat, jamais « aucune faille exploitée »", () => {
  const a = analyser({ site: rapport([vuln("CVE-2026-7", "libx", "HIGH", "2.0", "")]), kevInjoignable: true, maintenant: T0 });
  assert.equal(a.kev.ok, false);
  const d = decider({ analyse: a, etat: {}, maintenant: T0 });
  assert.equal(d.kev_ok, false);
  assert.match(d.resume, /INJOIGNABLE : exploitation non vérifiée/);
  const resume = d.messages.find((m) => m.type === "resume");
  assert.match(resume.texte, /injoignable : on ne peut PAS dire qu'aucune n'est exploitée/);
  assert.doesNotMatch(d.messages.map((m) => m.texte).join("\n"), /Aucune de celles-ci/);
  // une alerte du même jour porte aussi la mention
  const b = analyser({ caddy: rapport([vuln("CVE-2026-9", "libfoo", "CRITICAL", "1.0", "")]), kevInjoignable: true });
  assert.match(decider({ analyse: b, etat: {}, maintenant: jour(0) }).messages[0].texte, /n'a PAS pu être vérifiée/);
  // et la faille est « inconnue », pas « non »
  assert.match(decider({ analyse: b, etat: {}, maintenant: jour(0) }).messages[0].texte, /catalogue CISA\) : inconnue/);
});

test("rappel : un par jour au plus ; message de fin à la résolution", () => {
  const faille = rapport([vuln("CVE-2026-9", "libfoo", "CRITICAL", "1.0", "")]);
  const d0 = decider({ analyse: analyser({ caddy: faille, maintenant: jour(0) }), etat: {}, maintenant: jour(0) });
  assert.deepEqual(types(d0), ["alerte"]);
  const memeJour = jour(0, "17:00:00");
  const d0b = decider({ analyse: analyser({ caddy: faille, maintenant: memeJour }), etat: d0.etat, maintenant: memeJour });
  assert.deepEqual(types(d0b), [], "pas de second message le même jour");
  const d1 = decider({ analyse: analyser({ caddy: faille, maintenant: jour(1) }), etat: d0b.etat, maintenant: jour(1) });
  assert.deepEqual(types(d1), ["rappel"], "rappel à 24 h");
  const d2 = decider({ analyse: analyser({ caddy: propre, maintenant: jour(2) }), etat: d1.etat, maintenant: jour(2) });
  assert.deepEqual(types(d2), ["fin"]);
  assert.match(d2.messages[0].texte, /CVE-2026-9/);
  assert.deepEqual(d2.etat.alertes, {});
});

test("analyse impossible pour un composant : jamais une fausse résolution", () => {
  const faille = rapport([vuln("CVE-2026-9", "libfoo", "CRITICAL", "1.0", "")]);
  const d0 = decider({ analyse: analyser({ caddy: faille }), etat: {}, maintenant: jour(0) });
  const a1 = analyser({ caddy: null, maintenant: jour(1) });
  const d1 = decider({ analyse: a1, etat: d0.etat, maintenant: jour(1) });
  assert.ok(types(d1).includes("analyse"));
  assert.ok(!types(d1).includes("fin"), "pas de message de fin sans analyse");
  assert.ok(d1.etat.alertes["caddy|CVE-2026-9|libfoo"]);
});

test("PostgreSQL : jamais de reconstruction ; un correctif critique est signalé comme intervention", () => {
  const a = analyser({ postgres: rapport([vuln("CVE-2026-3", "postgresql17", "CRITICAL", "17.1", "17.2")]) });
  const d = decider({ analyse: a, etat: {}, maintenant: jour(0) });
  assert.deepEqual(d.reconstruire, { site: false, caddy: false });
  assert.deepEqual(types(d), ["alerte"]);
  assert.match(d.messages[0].texte, /décision requise/);
});

test("autre série : un correctif d'une autre série n'est pas installé seul", () => {
  assert.equal(memeSerie("lang-pkgs", "stdlib", "v1.27.3", "1.26.12, 1.27.5"), true);
  assert.equal(memeSerie("lang-pkgs", "stdlib", "v1.27.3", "1.28.0"), false);
  assert.equal(memeSerie("lang-pkgs", "github.com/caddyserver/caddy/v2", "v2.11.9", "2.12.0"), false);
  assert.equal(memeSerie("os-pkgs", "libcap", "2.76-r0", "2.78-r0"), true);
  const a = analyser({ caddy: rapport([vuln("CVE-2026-4", "github.com/caddyserver/caddy/v2", "CRITICAL", "v2.11.9", "2.12.0", "lang-pkgs", "usr/bin/caddy")]) });
  const d = decider({ analyse: a, etat: {}, maintenant: jour(0) });
  assert.equal(d.reconstruire.caddy, false);
  assert.deepEqual(types(d), ["alerte"]);
});

test("nouvelle série de Caddy : un seul message", () => {
  const d0 = decider({ analyse: analyser({ serie: "2.12.0" }), etat: {}, maintenant: jour(0) });
  assert.deepEqual(types(d0), ["serie"]);
  const d1 = decider({ analyse: analyser({ serie: "2.12.1", maintenant: jour(1) }), etat: d0.etat, maintenant: jour(1) });
  assert.deepEqual(types(d1), []);
});

test("analyse muette depuis 47 h puis 49 h, puis reprise", () => {
  const maintenant = "2026-12-20T12:00:00Z";
  const il_y_a = (h) => new Date(Date.parse(maintenant) - h * 3600 * 1000).toISOString();
  assert.equal(muette({ derniereReussite: il_y_a(47), maintenant, alerteOuverte: false }).action, "aucune");
  assert.equal(muette({ derniereReussite: il_y_a(49), maintenant, alerteOuverte: false }).action, "alerte");
  assert.equal(muette({ derniereReussite: il_y_a(50), maintenant, alerteOuverte: true }).action, "aucune", "pas de répétition toutes les 15 minutes");
  assert.equal(muette({ derniereReussite: il_y_a(1), maintenant, alerteOuverte: true }).action, "fin");
  assert.equal(muette({ derniereReussite: null, maintenant, alerteOuverte: false }).action, "alerte", "aucune analyse réussie : jamais un silence");
});

test("démarrage dans une fenêtre interdite : attendre la fin de la fenêtre", () => {
  const e = (iso) => String(Date.parse(iso) / 1000);
  const attente = (iso) => Number(execFileSync("bash", [FENETRES, "attente", e(iso)], { encoding: "utf8" }).trim());
  const interdit = (iso) => { try { execFileSync("bash", [FENETRES, "interdit", e(iso)], { stdio: "pipe" }); return true; } catch { return false; } };
  assert.equal(interdit("2026-12-21T09:17:00Z"), false, "09:17 : autorisé");
  assert.equal(attente("2026-12-21T09:17:00Z"), 0);
  assert.equal(interdit("2026-12-21T05:30:00Z"), true, "05:30 : pipeline");
  assert.equal(attente("2026-12-21T05:30:00Z"), 4501, "jusqu'à 06:45 passées (la sauvegarde de 06:35 à Paris est à 05:35 UTC l'hiver)");
  assert.equal(interdit("2026-12-21T08:10:00Z"), true, "08:10 : à moins de 25 min de la vague de 8 h");
  assert.equal(attente("2026-12-21T08:10:00Z"), 900);
  assert.equal(interdit("2026-12-21T08:25:00Z"), false, "à 25 min pile : autorisé");
  assert.equal(interdit("2026-12-21T11:40:00Z"), true, "11:40 : vague de 12 h et sauvegarde de 12:35 à Paris");
  assert.equal(attente("2026-12-21T11:40:00Z"), 2700, "jusqu'à 12:25");
  assert.equal(interdit("2026-12-21T17:20:00Z"), true);
  assert.equal(interdit("2026-12-21T20:40:00Z"), true, "21 h - 25 min = 20:35 : 20:40 est interdit");
  assert.equal(interdit("2026-12-21T20:34:00Z"), false, "20:34 : encore autorisé");
});

test("Discord simulé : rien ne part vers le réseau, les messages sont écrits dans un fichier", async () => {
  const dossier = mkdtempSync(join(tmpdir(), "sec-"));
  const sortie = join(dossier, "messages.jsonl");
  const d = decider({ analyse: analyser({ caddy: rapport([vuln("CVE-2026-9", "libfoo", "CRITICAL", "1.0", "")]) }), etat: {}, maintenant: jour(0) });
  const reseau = () => { throw new Error("tentative d'envoi réel"); };
  await envoyerMessages(d.messages, { SECURITE_DISCORD_SORTIE: sortie }, reseau);
  assert.ok(existsSync(sortie));
  assert.match(readFileSync(sortie, "utf8"), /CVE-2026-9/);
  // sans détournement ni webhook : échec explicite, jamais silencieux
  await assert.rejects(() => envoyerMessages(d.messages, {}, reseau), /DISCORD_ALERTE_WEBHOOK absent/);
});

test("SEC-AUTO-2 : interrupteur sur ARRET : aucune reconstruction, aucune tentative comptée, reprise ensuite ; état des versions gardé", () => {
  const faille = rapport([vuln("CVE-2026-1", "busybox", "HIGH", "1.37.0-r20", "1.37.0-r24")]);
  const a = decider({ analyse: analyser({ site: faille }), etat: { versions: { semaine: "x" } }, maintenant: jour(0), suspendu: true });
  assert.equal(a.reconstruire.site, false);
  assert.deepEqual(a.etat.tentatives, {});
  assert.deepEqual(a.etat.versions, { semaine: "x" });
  assert.match(a.resume, /SUSPENDUE/);
  assert.equal(decider({ analyse: analyser({ site: faille, maintenant: jour(1) }), etat: a.etat, maintenant: jour(1) }).reconstruire.site, true);
});
