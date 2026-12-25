// SCW-1 : essais sans réseau extérieur (petit serveur local, API Scaleway simulée). `tsx scripts/audit/scw-1/essai.test.mjs`
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { createServer } from "node:http";
import { creerSignataire, DUREE_MAX_S } from "../../../packages/robot/webBotAuth.mjs";
import { creerApi, essai, horsHoraire, IMAGE, LECTURES, masquer, neutres, NEUTRES, NOM, PROGRAMME, releve, supprimer } from "./essai.mjs";

const jwk = generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" });
const cleRobot = JSON.stringify(jwk);
const SECRET = "11111111-2222-4333-8444-555555555555";
const PROJET = "99999999-8888-4777-8666-555555555555";
let n = 0;
const ok = (nom) => console.log(`ok ${++n} — ${nom}`);

// ---------- serveur local ----------
const recus = [];
const ROBOTS = "User-agent: *\nDisallow: /panier\n";
let port;
const routes = {
  "/vrai": [200, {}, ROBOTS], "/autre": [200, {}, "<html>User-agent dans une phrase</html>"],
  "/region": [403, {}, "<title>Access Restricted</title>Accès non disponible dans votre région."],
  "/defi": [403, { "cf-mitigated": "challenge" }, "<title>Just a moment...</title>"], "/bloque": [403, {}, "Sorry, you have been blocked"],
  "/429": [429, {}, ""], "/401": [401, {}, ""], "/503": [503, {}, ""], "/fr": [200, {}, "fl=1\nip=x\nloc=FR\ntls=1\n"], "/us": [200, {}, "loc=US\n"], "/sans": [200, {}, "rien"],
};
const serveur = createServer((q, r) => {
  recus.push({ hote: q.headers.host, url: q.url, entetes: q.headers });
  if (q.url === "/lent") return; // jamais de réponse
  const vers = { "/prevue": q.headers.host.startsWith("127") ? `http://localhost:${port}/prevue` : null, "/ailleurs": `http://[::1]:${port}/ailleurs`, "/page": "/une-page", "/boucle": "/boucle", "/https": `https://localhost:${port}/https`, "/illisible": "http://" }[q.url];
  if (vers) return r.writeHead(302, { location: vers }).end();
  const [s, h, c] = q.url === "/prevue" ? routes["/vrai"] : (routes[q.url] ?? [404, {}, ""]);
  r.writeHead(s, h).end(c);
});
await new Promise((r) => serveur.listen(0, r));
port = serveur.address().port;
const hotes = [`127.0.0.1:${port}`, `localhost:${port}`];

/** Exactement la commande passée à Scaleway : node -e PROGRAMME. */
const executer = (env) =>
  new Promise((r) => {
    let sortie = "";
    const p = spawn(process.execPath, ["-e", PROGRAMME], { env: { SystemRoot: process.env.SystemRoot, ...env } });
    p.stdout.on("data", (d) => (sortie += d));
    p.stderr.on("data", (d) => (sortie += d));
    p.on("close", (code) => r({ code, sortie }));
  });
const signer = () => Object.fromEntries(hotes.map((h) => [h, { "User-Agent": "essai", ...creerSignataire(cleRobot, { duree: DUREE_MAX_S }).entetes(`http://${h}/`) }]));
const jouer = async (chemin, { lecture = "robots", expire = Date.now() / 1000 + 300, delai = "3000", depart } = {}) => {
  const avant = recus.length;
  const r = await executer({ LECTURE: lecture, DEPART: depart ?? `http://127.0.0.1:${port}${chemin}`, SIGNES: JSON.stringify(signer()), EXPIRE: String(Math.floor(expire)), DELAI_MS: delai, PAUSE_MS: "10" });
  assert.equal(r.sortie, "", `${chemin} : aucune sortie écrite`);
  return { code: r.code, vus: recus.slice(avant) };
};

const attendus = [
  ["/fr", 10, 1, { lecture: "pays" }], ["/us", 11, 1, { lecture: "pays" }], ["/sans", 12, 1, { lecture: "pays" }],
  ["/vrai", 20, 1], ["/autre", 21, 1], ["/ailleurs", 30, 1], ["/https", 30, 1], ["/page", 30, 1], ["/illisible", 30, 1], ["/boucle", 30, 3], ["/prevue", 20, 2],
  ["/region", 40, 1], ["/defi", 41, 1], ["/bloque", 42, 1], ["/429", 43, 1], ["/401", 44, 1], ["/404", 44, 1], ["/503", 50, 1],
  ["/lent", 60, 1, { delai: "300" }], ["/ferme", 60, 0, { depart: "http://127.0.0.1:1/ferme" }], ["/vrai", 70, 0, { expire: Date.now() / 1000 - 1 }],
];
for (const [chemin, code, envois, options] of attendus) {
  const r = await jouer(chemin, options);
  assert.equal(r.code, code, `${chemin} : ${r.code} au lieu de ${code}`);
  assert.equal(r.vus.length, envois, `${chemin} : ${r.vus.length} envoi(s)`);
}
ok(`${attendus.length} cas de codes de sortie, nombre d'envois exact, aucune sortie écrite`);

{
  const { vus } = await jouer("/prevue");
  const publique = createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x }, format: "jwk" });
  for (const v of vus) {
    const params = v.entetes["signature-input"].replace(/^sig1=/, "");
    const base = `"@authority": ${v.hote}\n"signature-agent": ${v.entetes["signature-agent"]}\n"@signature-params": ${params}`;
    assert.ok(verify(null, Buffer.from(base), publique, Buffer.from(v.entetes.signature.replace(/^sig1=:|:$/g, ""), "base64")));
    const [c, e] = ["created", "expires"].map((k) => Number(new RegExp(`${k}=(\\d+)`).exec(params)[1]));
    assert.equal(e - c, 300);
  }
  assert.deepEqual(vus.map((v) => v.hote), hotes);
  ok("redirection prévue : chaque hôte reçoit sa propre signature valable, 300 s");
}
assert.ok(!PROGRAMME.includes("$"));
ok("programme sans caractère remplacé par Scaleway");

// ---------- API simulée ----------
const code0 = (l) => l?.[0];
function fausseApi({ refus = {}, codes, etats, message, executerVraiment = false } = {}) {
  const j = { appels: [], taches: [], runs: {}, corps: [] };
  const rep = (s, c) => new Response(c === null ? null : JSON.stringify(c), { status: s });
  const envoi = async (url, o) => {
    const u = new URL(url);
    const chemin = u.pathname.replace(/^.*fr-par/, "");
    const cle = `${o.method} ${chemin.replace(/[0-9a-f-]{36}/, ":id")}`;
    j.appels.push(cle);
    assert.equal(o.headers["X-Auth-Token"], SECRET);
    if (o.body) j.corps.push([cle, JSON.parse(o.body)]);
    if (refus[cle]) return refus[cle]();
    if (cle === "GET /job-definitions") return rep(200, { job_definitions: j.taches });
    if (cle === "POST /job-definitions") {
      const t = { id: crypto.randomUUID(), ...JSON.parse(o.body) };
      j.taches.push(t);
      return rep(200, t);
    }
    if (cle === "POST /job-definitions/:id/start") {
      const id = crypto.randomUUID();
      const env = JSON.parse(o.body).environment_variables;
      if (code0(codes) instanceof Response) return codes.shift();
      const code = executerVraiment ? (await executer(env)).code : codes.shift();
      const t = new Date().toISOString();
      j.runs[id] = { id, state: etats ?? "failed", reason: "exited_with_error", error_message: message ?? null, exit_code: code, attempts: 1, created_at: t, started_at: t, terminated_at: t, environment_variables: env };
      return rep(200, { job_runs: [{ id, state: "queued", environment_variables: env }] });
    }
    if (cle === "GET /job-runs/:id") return rep(200, j.runs[chemin.split("/")[2]]);
    if (cle === "POST /job-runs/:id/stop") return rep(200, {});
    if (cle === "DELETE /job-definitions/:id") {
      j.taches = j.taches.filter((t) => !chemin.endsWith(t.id));
      return rep(204, null);
    }
    throw new Error(`appel non prévu : ${cle}`);
  };
  return { j, api: creerApi({ cle: SECRET, envoi }) };
}
const NUIT = Date.parse("2026-12-26T01:00:00Z");
const sorties = [];
for (const m of ["log", "error"]) {
  const vrai = console[m];
  console[m] = (...a) => (sorties.push(a.join(" ")), vrai(...a));
}
const lancer = async (options, plus = {}) => {
  const f = fausseApi(options);
  const b = await essai({ api: f.api, projet: PROJET, cleRobot, arret: () => null, dormir: async () => {}, maintenant: () => NUIT, ...plus });
  sorties.push(JSON.stringify(b));
  return { b, j: f.j };
};
const lancements = (j) => j.appels.filter((a) => a.endsWith("/start")).length;

{
  const { b, j } = await lancer({ codes: [10, 40, 41, 42, 20] });
  assert.deepEqual(b.lectures.map((l) => [l.nom, l.code]), [["pays", 10], ["marjane", 40], ["marjanemall", 41], ["duga", 42], ["acima", 20]]);
  assert.ok(b.supprimee && !b.arret && !j.taches.length);
  const d = j.corps.find(([c]) => c === "POST /job-definitions")[1];
  assert.deepEqual([d.name, d.image_uri, d.job_timeout, d.retry_policy.max_retries, d.cron_schedule], [NOM, IMAGE, "120s", 0, undefined]);
  assert.ok(!JSON.stringify(j.corps).includes(jwk.d), "clé privée jamais envoyée");
  const signes = j.corps.filter(([c]) => c.endsWith("/start")).map(([, c]) => Object.keys(JSON.parse(c.environment_variables.SIGNES)));
  assert.deepEqual(signes, LECTURES.map((l) => l.hotes));
  ok("cinq lectures dans l'ordre, tâche sans nouvelle tentative ni planification, clé privée jamais envoyée");
}
{
  const { b, j } = await lancer({ codes: [11] });
  assert.equal(lancements(j), 1);
  assert.ok(b.supprimee && /aucune enseigne/.test(b.arret));
  ok("pays autre que la France : aucune enseigne lue");
}
{
  const { b, j } = await lancer({ codes: [10, 70, 40, 70, 70, 42, 42] });
  assert.deepEqual(b.lectures.map((l) => l.code), [10, 70, 40, 70, 70, 42, 42]);
  assert.equal(lancements(j), 7);
  ok("code 70 : un seul nouveau lancement, jamais pour un autre code");
}
{
  const refus403 = () => new Response(JSON.stringify({ type: "permissions_denied", message: "insufficient permissions", details: [{ resource: "job_definition", action: "write" }] }), { status: 403 });
  const { b, j } = await lancer({ refus: { "POST /job-definitions": refus403 } });
  assert.match(b.arret, /création de la tâche : HTTP 403 .*write job_definition/);
  assert.equal(lancements(j), 0);
  const l = await lancer({ refus: { "POST /job-definitions/:id/start": refus403 } });
  assert.match(l.b.arret, /lancement de la tâche : HTTP 403/);
  assert.equal(lancements(l.j), 1);
  assert.ok(l.b.supprimee && !l.j.taches.length);
  ok("refus de Scaleway : arrêt, action et droit nommés, tâche supprimée après l'échec du lancement");
}
{
  const { b, j } = await lancer({ codes: [null] });
  assert.ok(/code null/.test(b.arret) && b.supprimee && !j.taches.length);
  const c = await lancer({ codes: [10, 1] });
  assert.ok(/marjane.*code 1/.test(c.b.arret) && c.b.supprimee && lancements(c.j) === 2);
  let t = NUIT;
  const bloquee = await lancer({ codes: [10], etats: "running" }, { maintenant: () => (t += 20_000) });
  assert.ok(/non terminée/.test(bloquee.b.arret) && bloquee.b.supprimee && bloquee.j.appels.includes("POST /job-runs/:id/stop"));
  ok("exécution sans code, code inconnu ou bloquée : arrêt et tâche supprimée");
}
{
  const f = fausseApi({ refus: { "DELETE /job-definitions/:id": () => new Response("{}", { status: 500 }) } });
  f.j.taches.push({ id: crypto.randomUUID(), name: NOM });
  assert.equal(await supprimer({ api: f.api, projet: PROJET, dormir: async () => {} }), false);
  f.j.taches = [{ id: crypto.randomUUID(), name: "autre-tache" }];
  assert.equal(await supprimer({ api: f.api, projet: PROJET, dormir: async () => {} }), true);
  assert.equal(f.j.taches.length, 1);
  ok("suppression impossible signalée ; une autre tâche n'est jamais touchée");
}
{
  const { b, j } = await lancer({}, { arret: () => "contrôle de la clé du robot en échec" });
  assert.ok(/contrôle de la clé/.test(b.arret) && lancements(j) === 0 && !j.appels.includes("POST /job-definitions"));
  const tard = await lancer({ codes: [] }, { maintenant: () => Date.parse("2026-12-26T04:40:00Z") });
  assert.ok(/heures/.test(tard.b.arret) && lancements(tard.j) === 0);
  assert.deepEqual(["04:19", "04:20", "12:24", "12:25"].map((h) => horsHoraire(new Date(`2026-12-26T${h}:00Z`))), [false, true, true, false]);
  ok("contrôle de la clé et heures permises respectés");
}
const essayerNeutres = async (options, plus = {}) => {
  const f = fausseApi(options);
  const b = await neutres({ api: f.api, projet: PROJET, arret: () => null, dormir: async () => {}, maintenant: () => NUIT, ...plus });
  sorties.push(JSON.stringify(b));
  return { b, j: f.j };
};
{
  const { b, j } = await essayerNeutres({ codes: [10] });
  assert.equal(b.retenu.nom, "A");
  assert.equal(lancements(j), 1);
  const d = j.corps.find(([c]) => c === "POST /job-definitions")[1];
  assert.deepEqual([d.image_uri, d.startup_command, d.args, d.cpu_limit, d.memory_limit, d.retry_policy.max_retries], [IMAGE, ["node"], ["-e", "process.exit(10)"], 140, 256, 0]);
  assert.ok(j.corps.every(([, c]) => !("environment_variables" in c)), "aucune variable");
  assert.ok(!/https?:|sig1|Signature/.test(JSON.stringify(j.corps)), "ni adresse ni signature");
  ok("tâche neutre A : commande seule, sans variable, adresse ni signature ; arrêt au premier code 10");
}
{
  const { b, j } = await essayerNeutres({ codes: [null, 1, 10] });
  assert.deepEqual([b.neutres.map((x) => x.nom).join(""), b.retenu.nom, b.arret], ["ABC", "C", null]);
  const corps = j.corps.filter(([c]) => c === "POST /job-definitions").map(([, c]) => [c.image_uri.includes("@"), c.cpu_limit, c.memory_limit]);
  assert.deepEqual(corps, [[true, 140, 256], [false, 140, 256], [false, 1000, 2048]]);
  const suite = j.appels.filter((a) => /^(POST|DELETE)/.test(a)).map((a) => a.split(" ")[0] + (a.endsWith("start") ? "s" : ""));
  assert.deepEqual(suite, ["POST", "POSTs", "DELETE", "POST", "POSTs", "DELETE", "POST", "POSTs", "DELETE"]);
  ok("réglages B et C : un lancement chacun, tâche supprimée avant la suivante");
}
{
  const seuleD = await essayerNeutres({ codes: [null, null, null, 0] });
  assert.ok(!seuleD.b.retenu && /seule la tâche D/.test(seuleD.b.arret) && seuleD.b.neutres[3].reussi);
  assert.deepEqual(seuleD.j.corps.filter(([c]) => c === "POST /job-definitions").at(-1)[1].startup_command, ["ls"]);
  const aucune = await essayerNeutres({ codes: [null, null, null, null] });
  assert.ok(!aucune.b.retenu && /aucune tâche neutre/.test(aucune.b.arret) && lancements(aucune.j) === NEUTRES.length && !aucune.j.taches.length);
  let t = NUIT;
  const bloquees = await essayerNeutres({ codes: [10, 10, 10, 0], etats: "queued" }, { maintenant: () => (t += 60_000) });
  assert.ok(!bloquees.b.retenu && bloquees.b.neutres.every((x) => x.bloquee && x.etat === "queued") && !bloquees.j.taches.length);
  ok("seule D, aucune, ou exécutions bloquées : pas de réglage retenu, quatre lancements au plus");
}
{
  const refus = (s) => new Response(JSON.stringify({ type: "x", message: "réglage" }), { status: s });
  const invalide = await essayerNeutres({ codes: [refus(400), 10] });
  assert.equal(invalide.b.retenu.nom, "B");
  const droits = await essayerNeutres({ codes: [refus(403), 10] });
  assert.ok(!droits.b.retenu && /HTTP 403/.test(droits.b.arret) && lancements(droits.j) === 1 && !droits.j.taches.length);
  ok("réglage refusé (400) : suivant ; droit refusé (403) : arrêt, tâche supprimée");
}
{
  const message = `échec du run ${SECRET} : Signature sig1=:${"Ab1+".repeat(22)}: image introuvable`;
  const { b } = await lancer({ codes: [null], message });
  assert.match(b.lectures[0].message, /échec du run \[id\].*\[…\].*image introuvable/);
  assert.deepEqual([b.lectures[0].etat, b.lectures[0].raison, b.lectures[0].code], ["failed", "exited_with_error", null]);
  assert.match(b.arret, /image introuvable/);
  assert.ok(!("environment_variables" in releve({ state: "failed", environment_variables: { SIGNES: "x" }, id: PROJET }, NUIT)));
  ok("état, raison, message et code affichés, identifiants et signatures masqués");
}
{
  const lectures = [{ nom: "pays", lecture: "pays", depart: `http://127.0.0.1:${port}/fr`, hotes }, { nom: "local", lecture: "robots", depart: `http://127.0.0.1:${port}/prevue`, hotes }];
  const { b } = await lancer({ executerVraiment: true }, { lectures, maintenant: () => Date.now(), horaire: () => false, reglages: { PAUSE_MS: "10" } });
  assert.deepEqual(b.lectures.map((l) => l.code), [10, 20]);
  ok("chaîne complète avec le vrai programme et le serveur local");
}
{
  const tout = sorties.join("\n");
  for (const interdit of [SECRET, PROJET, jwk.d, "Ab1+Ab1+", "signature-input", "keyid", "nonce"]) assert.ok(!tout.includes(interdit), "secret ou signature affiché");
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/.test(tout), "aucun identifiant affiché");
  assert.equal(masquer(`x ${PROJET} y`), "x [id] y");
  ok("aucun secret, signature ni identifiant dans les sorties");
}
serveur.closeAllConnections();
serveur.close();
