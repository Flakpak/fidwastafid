// SCW-2 : essais sans réseau extérieur (faux site, faux bucket et fausse API sur le poste). `tsx scripts/audit/scw-2/etude.test.mjs`
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerApi } from "../scw-1/essai.mjs";
import { ouvrirBucket, signerAdresse } from "./bucket.mjs";
import { dechiffrer, ouvrirChiffre } from "./chiffre.mjs";
import { etude, MAX_PAR_SITE, ORIGINES, net, pagesGardees, PROGRAMME } from "./etude.mjs";

const jwk = generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" });
const cleRobot = JSON.stringify(jwk);
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
const SECRET = "11111111-2222-4333-8444-555555555555";
const ACCES = "SCWABCDEFGHJKLMNPQRS";
const PROJET = "99999999-8888-4777-8666-555555555555";
let n = 0;
const ok = (nom) => vraiLog(`ok ${++n} — ${nom}`);
const vraiLog = console.log;
const sorties = [];
for (const m of ["log", "error"]) console[m] = (...a) => sorties.push(a.join(" "));

// Exemple publié par AWS pour une adresse signée.
assert.ok(signerAdresse({ methode: "GET", base: "https://examplebucket.s3.amazonaws.com", chemin: "test.txt", acces: "AKIAIOSFODNN7EXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1", duree: 86400, date: new Date("2013-05-24T00:00:00Z") })
  .endsWith("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404"));
ok("signature des adresses conforme à l'exemple publié par AWS");

const ecouter = (f) => new Promise((r) => { const s = createServer(f); s.listen(0, "127.0.0.1", () => r(s)); });
// ---------- faux site ----------
let recus = [];
let versAccueil = false;
let refuser = null; // « site chemin » refusé en 403
let robots = "User-agent: *\nDisallow: /secret\n";
const site = await ecouter((q, r) => {
  recus.push({ url: q.url, t: Date.now(), e: q.headers });
  if (q.url === "/lent") return;
  if (versAccueil && q.url === "/sitemap.xml") return r.writeHead(302, { location: "/" }).end();
  if (refuser === `${q.headers.host.startsWith("localhost") ? "marjane" : "fidwastafid"} ${q.url}`) return r.writeHead(403).end("Sorry");
  const [s, h, c] = { "/robots.txt": [200, { "set-cookie": "session=abc" }, robots], "/refus": [403, { "cf-ray": "x", "x-propre-au-site": "oui", "set-cookie": "session=abc" }, "Sorry"], "/defi": [200, { "cf-mitigated": "challenge" }, "x"], "/500": [500, {}, ""], "/404": [404, {}, "rien"],
    "/gros": [200, {}, "é".repeat(4000)], "/vers": [302, { location: "/arrivee" }, ""], "/dehors": [302, { location: "http://127.0.0.1:1/x" }, ""], "/vers-secret": [301, { location: "/secret" }, ""], "/boucle": [302, { location: "/boucle2" }, ""], "/boucle2": [302, { location: "/boucle3" }, ""], "/boucle3": [302, { location: "/boucle4" }, ""] }[q.url] ?? [200, { "content-type": "text/html" }, `<p>page ${q.url} été</p>`];
  r.writeHead(s, h).end(c);
});
const ORIGINE = `http://127.0.0.1:${site.address().port}`;
// ---------- faux bucket ----------
const fichiers = new Map();
let bucketRegle = {};
const s3 = await ecouter((q, r) => {
  const u = new URL(q.url, "http://x");
  const cle = decodeURIComponent(u.pathname.slice(1));
  let corps = "";
  q.setEncoding("utf8").on("data", (d) => (corps += d)).on("end", () => {
    if (!u.searchParams.has("X-Amz-Signature")) return r.writeHead(bucketRegle.publique ? 200 : 403).end();
    if (bucketRegle.refus) return r.writeHead(403).end(`<Error><Code>AccessDenied</Code><Key>${SECRET}</Key></Error>`);
    if (bucketRegle.depotRefuse && q.method === "PUT" && !cle.endsWith("controle.txt")) return r.writeHead(403).end();
    if (q.method === "PUT") return fichiers.set(cle, corps), r.writeHead(200).end();
    if (q.method === "DELETE") return fichiers.delete(cle), r.writeHead(204).end();
    if (cle) return fichiers.has(cle) ? r.writeHead(200).end(fichiers.get(cle)) : r.writeHead(404).end();
    r.writeHead(200).end([...fichiers.keys()].filter((k) => k.startsWith(u.searchParams.get("prefix"))).map((k) => `<Contents><Key>${k}</Key></Contents>`).join(""));
  });
});
const bucket = ouvrirBucket({ acces: ACCES, secret: SECRET, base: `http://127.0.0.1:${s3.address().port}` });

// ---------- fausse API : exécute vraiment le programme ----------
const executer = (env) => new Promise((r) => {
  let sortie = "";
  const p = spawn(process.execPath, ["-e", PROGRAMME], { env: { SystemRoot: process.env.SystemRoot, ...env } });
  p.stdout.on("data", (d) => (sortie += d));
  p.stderr.on("data", (d) => (sortie += d));
  p.on("close", (code) => (assert.equal(sortie, "", "programme muet"), r(code)));
});
function fausseApi({ code } = {}) {
  const j = { taches: [], runs: {}, envoyes: [] };
  const rep = (s, c) => new Response(c === null ? null : JSON.stringify(c), { status: s });
  const envoi = async (url, o) => {
    const chemin = new URL(url).pathname.replace(/^.*fr-par/, "");
    if (o.body) j.envoyes.push(o.body);
    if (o.method === "GET" && chemin === "/job-definitions") return rep(200, { job_definitions: j.taches });
    if (chemin === "/job-definitions") return j.taches.push({ id: crypto.randomUUID(), ...JSON.parse(o.body) }), rep(200, j.taches.at(-1));
    if (chemin.endsWith("/start")) {
      const id = crypto.randomUUID();
      const exit_code = code !== undefined ? code : await executer(JSON.parse(o.body).environment_variables);
      j.runs[id] = { id, state: exit_code === 0 ? "succeeded" : exit_code === null ? "interrupted" : "failed", exit_code: exit_code === 0 ? null : exit_code }; // 0 non écrit, comme la vraie API
      return rep(200, { job_runs: [{ id, state: "queued" }] });
    }
    if (chemin.startsWith("/job-runs/")) return rep(200, j.runs[chemin.split("/")[2]]);
    if (o.method === "DELETE") return (j.taches = j.taches.filter((t) => !chemin.endsWith(t.id))), rep(204, null);
    throw new Error("appel non prévu");
  };
  return { j, api: creerApi({ cle: SECRET, envoi }) };
}
const lancer = async (chemins, { avant = "aucun", apiOptions, regle = {}, ...plus } = {}) => {
  recus = [];
  bucketRegle = regle;
  const f = fausseApi(apiOptions);
  const dossier = mkdtempSync(join(tmpdir(), "scw2-"));
  const b = await etude({ etape: { sites: { local: chemins } }, api: f.api, bucket, projet: PROJET, cleRobot, dossier, avant, origines: { local: ORIGINE }, clePublique: rsa.publicKey, arret: () => null, dormir: async () => {}, horaire: () => false, reglages: { DELAI_MS: "20", LIMITE_MS: "400", TAILLE_MAX: "5000" }, ...plus });
  bucketRegle = {};
  assert.ok(b.tacheSupprimee && !f.j.taches.length, "tâche supprimée");
  assert.equal(fichiers.size, 0, "bucket vide");
  // Le dossier enregistré par GitHub : rien de lisible hors robots.txt, quelle que soit la fin.
  for (const f of readdirSync(dossier)) {
    const t = readFileSync(join(dossier, f), "utf8");
    for (const x of ["<p>page", "été", "éééé", "Sorry"]) assert.ok(!t.includes(x) && !t.includes(Buffer.from(x).toString("base64").slice(0, 6)), `${f} : corps en clair`);
    if (/^corps-.*\.txt$/.test(f)) assert.equal(t, robots);
  }
  return { b, j: f.j, dossier, urls: recus.map((x) => x.url), s: b.sites.local, pages: pagesGardees(dossier) };
};

{
  const r = await lancer(["/", "/a", "/404", "/secret", "/panier", "http://127.0.0.1:1/autre", "/vers"]);
  assert.deepEqual(r.urls, ["/robots.txt", "/", "/a", "/404", "/vers", "/arrivee"]);
  assert.deepEqual(r.s.ecartees.map((x) => x.motif), ["interdite par robots.txt", "page privée", "autre hôte"]);
  assert.ok(!r.b.arret && r.b.bucketVide && r.s.faites === 6);
  const enveloppe = readFileSync(join(r.dossier, "cle-du-run.txt"), "utf8");
  const corps = readdirSync(r.dossier).filter((f) => f.endsWith(".enc")).map((f) => dechiffrer(rsa.privateKey, enveloppe, readFileSync(join(r.dossier, f))).toString("utf8"));
  assert.ok(corps.includes("<p>page /a été</p>"));
  assert.ok(!r.pages.some((p) => "set-cookie" in (p.entetes ?? {})), "cookie jamais gardé");
  const nonces = recus.map((x) => /nonce="([^"]+)"/.exec(x.e["signature-input"])[1]);
  assert.equal(new Set(nonces).size, recus.length);
  assert.ok(recus.every((x) => x.e["user-agent"].startsWith("FidwastafidBot/1.0") && !x.e.cookie));
  assert.ok(!r.j.envoyes.join("").includes(jwk.d) && !r.j.envoyes.join("").includes(SECRET), "aucune clé envoyée à Paris");
  ok("robots.txt appliqué, pages privées et autres hôtes écartés, redirection contrôlée, un jeu signé neuf par demande, aucune clé à Paris");
}
for (const [chemin, statut] of [["/refus", 403], ["/defi", 200], ["/500", 500], ["/lent", undefined]]) {
  const r = await lancer(["/a", chemin, "/b", "/c", "/d"]);
  assert.deepEqual(r.urls, ["/robots.txt", "/a", chemin]);
  assert.ok(r.s.arret && r.pages.at(-1).statut === statut);
  assert.ok(existsSync(r.pages.at(-1).fichier));
  const suite = await lancer(["/e"], { avant: r.dossier });
  assert.deepEqual(suite.urls, [], "site arrêté : plus rien à l'étape suivante");
}
ok("403, défi, 5xx et délai dépassé : arrêt du site, réponse gardée, étape suivante sans envoi");
{
  const e = (await lancer(["/refus"])).pages.at(-1).entetes;
  assert.ok(e["cf-ray"] === "x" && e["x-propre-au-site"] === "oui" && e.date && !("set-cookie" in e));
  ok("SCW-4 : tous les en-têtes gardés, sauf set-cookie");
}
{
  // Étape réelle, deux faux sites sur le même serveur : l'hôte distingue le témoin de Marjane.
  const etape = JSON.parse(readFileSync(new URL("./etapes/temps-4.json", import.meta.url), "utf8"));
  assert.deepEqual(etape, { avant: [], sites: { fidwastafid: ["/robot"], marjane: ["/sitemap.xml"] } });
  assert.deepEqual([ORIGINES.fidwastafid, ORIGINES.marjane], ["https://fidwastafid.com", "https://www.marjane.ma"]);
  const origines = { fidwastafid: ORIGINE, marjane: ORIGINE.replace("127.0.0.1", "localhost") };
  const vus = () => recus.map((x) => `${x.e.host.startsWith("localhost") ? "marjane" : "fidwastafid"} ${x.url}`);
  const tout = ["fidwastafid /robots.txt", "fidwastafid /robot", "marjane /robots.txt", "marjane /sitemap.xml"];
  const r = await lancer([], { etape, origines });
  assert.deepEqual(vus(), tout);
  assert.ok(!r.b.refus && !r.b.arret);
  for (let i = 0; i < tout.length; i++) {
    refuser = tout[i];
    const x = await lancer([], { etape, origines });
    assert.deepEqual(vus(), tout.slice(0, i + 1), `rien après le refus de ${tout[i]}`);
    assert.ok(x.b.refus.startsWith("403 sur "));
  }
  refuser = null;
  versAccueil = true;
  const v = await lancer([], { etape, origines });
  assert.deepEqual(vus(), tout, "redirection de Marjane vers l'accueil : non suivie");
  assert.equal(v.b.sites.marjane.ecartees[0].motif, "SCW-4 : ni accueil ni rayon");
  versAccueil = false;
  ok("SCW-4 : fidwastafid puis marjane (robots.txt, /sitemap.xml) ; rien ne part après un refus, vers aucun site");
}
{
  const etape = JSON.parse(readFileSync(new URL("./etapes/mall-1.json", import.meta.url), "utf8"));
  assert.deepEqual([etape.avant, ORIGINES.marjanemall], [[], "https://www.marjanemall.ma"]);
  const origines = { fidwastafid: ORIGINE, marjanemall: ORIGINE.replace("127.0.0.1", "localhost") };
  const vus = () => recus.map((x) => (x.e.host.startsWith("localhost") ? "mall " : "témoin ") + x.url);
  const tout = ["témoin /robots.txt", "témoin /robot", "mall /robots.txt", "mall /", "mall /telephone-objets-connectes", "mall /tv-son-photo"];
  await lancer([], { etape, origines });
  assert.deepEqual(vus(), tout);
  refuser = "marjane /";
  await lancer([], { etape, origines });
  assert.deepEqual(vus(), tout.slice(0, 4), "refus de l'accueil : aucun rayon demandé");
  refuser = null;
  await lancer([], { etape: { sites: { marjanemall: [...Array.from({ length: 30 }, (_, i) => `/p${i}`)] } }, origines });
  assert.equal(recus.length, 15);
  ok("MALL-1 : témoin puis Marjane Mall dans l'ordre, arrêt au refus, 15 demandes au plus");
}
{
  const page = Buffer.from("<html>été 1 299,00 DH\u0000</html>".repeat(500));
  const [a, b] = [ouvrirChiffre(rsa.publicKey), ouvrirChiffre(rsa.publicKey)];
  const paquet = a.chiffrer(page);
  assert.ok(dechiffrer(rsa.privateKey, a.enveloppe, paquet).equals(page));
  assert.ok(!paquet.includes("299,00 DH") && a.enveloppe !== b.enveloppe && !a.chiffrer(page).equals(paquet));
  assert.throws(() => dechiffrer(rsa.privateKey, b.enveloppe, paquet), "une clé neuve par run");
  paquet[40] ^= 1;
  assert.throws(() => dechiffrer(rsa.privateKey, a.enveloppe, paquet), "page modifiée détectée");
  const publique = readFileSync(new URL("./cle-publique.pem", import.meta.url), "utf8");
  assert.ok(publique.startsWith("-----BEGIN PUBLIC KEY-----") && ouvrirChiffre(publique).enveloppe.length > 600);
  ok("page chiffrée relue à l'identique avec la clé privée seulement, une clé neuve par run");
}
{
  const vrai = robots;
  robots = "<html><p>page de blocage</p></html>";
  const r = await lancer(["/a"]).catch((e) => e);
  assert.deepEqual(r.urls, ["/robots.txt"]);
  assert.ok(/non lisible/.test(r.s.arret) && !readdirSync(r.dossier).some((f) => /^corps-.*txt$/.test(f)));
  robots = vrai;
  ok("faux robots.txt (page HTML) : chiffré, site non lu");
}
{
  const r = await lancer(["/gros"]);
  const p = r.pages.at(-1);
  assert.deepEqual([p.octets, p.coupe, p.statut], [5000, true, 200]);
  ok("corps trop gros : coupé et signalé");
}
{
  const r = await lancer(["/a"], { maintenant: () => Date.now() - 400_000 });
  assert.equal(r.urls.length, 0);
  assert.match(r.b.arret, /code 70/);
  ok("signature expirée : rien envoyé, arrêt");
}
{
  const r = await lancer(["/dehors", "/vers-secret", "/boucle"]);
  assert.deepEqual(r.urls, ["/robots.txt", "/dehors", "/vers-secret", "/boucle", "/boucle2", "/boucle3"]);
  assert.deepEqual(r.s.ecartees.map((x) => x.motif), ["interdite par robots.txt", "autre hôte"].sort((a) => (r.s.ecartees[0].motif === a ? -1 : 1)));
  ok("redirections : jamais hors du site, ni vers une page interdite, deux au plus");
}
{
  const r = await lancer(Array.from({ length: 30 }, (_, i) => `/p${i}`));
  assert.equal(r.urls.length, MAX_PAR_SITE);
  const avant = mkdtempSync(join(tmpdir(), "scw2-avant-"));
  mkdirSync(join(avant, "1"));
  for (let i = 0; i < 18; i++) {
    writeFileSync(join(avant, "1", `meta-${100 + i}-x.json`), JSON.stringify({ site: "local", url: i ? `${ORIGINE}/v${i}` : `${ORIGINE}/robots.txt`, statut: 200, entetes: {} }));
    writeFileSync(join(avant, "1", `corps-${100 + i}-x.txt`), robots);
  }
  const suite = await lancer(["/v3", "/n1", "/n2", "/n3"], { avant });
  assert.deepEqual(suite.urls, ["/n1", "/n2"]);
  ok("20 demandes au plus par site, étapes précédentes comprises, aucune page relue");
}
{
  robots = "User-agent: *\nCrawl-delay: 12\n";
  const attentes = [];
  const r = await lancer(["/a", "/b", "/c"], { dormir: async (ms) => attentes.push(ms), reglages: { DELAI_MS: "150", LIMITE_MS: "400" } });
  assert.equal(r.s.delaiS, 12);
  assert.ok(attentes.includes(12000) && !attentes.includes(5000));
  assert.ok(recus[2].t - recus[1].t >= 145);
  robots = "User-agent: *\nDisallow: /\n";
  assert.deepEqual((await lancer(["/a"])).urls, ["/robots.txt"]);
  robots = "User-agent: *\nDisallow: /secret\n";
  ok("délai de robots.txt respecté, site fermé : rien d'autre lu");
}
{
  const refuse = await lancer(["/a"], { regle: { refus: true } }).catch((e) => e);
  assert.ok(/écriture d'essai : HTTP 403 AccessDenied/.test(refuse.b.arret) && refuse.urls.length === 0 && refuse.b.bucketVide === false);
  const publique = await lancer(["/a"], { regle: { publique: true } });
  assert.ok(/lecture publique non refusée/.test(publique.b.arret) && publique.urls.length === 0);
  ok("bucket refusé ou public : arrêt avant toute lecture");
}
{
  const depot = await lancer(["/a", "/b"], { regle: { depotRefuse: true } });
  assert.ok(/code 61/.test(depot.b.arret) && depot.urls.length === 1);
  const panne = await lancer(["/a"], { apiOptions: { code: null } });
  assert.ok(/état interrupted/.test(panne.b.arret) && panne.urls.length === 0 && panne.b.bucketVide);
  const sansCode = await lancer(["/a"]);
  assert.ok(!sansCode.b.arret && sansCode.b.lancements.every((l) => l.etat === "succeeded" && l.code === 0));
  ok("code absent : réussite avec l'état « succeeded », échec avec tout autre état");
  ok("dépôt refusé ou tâche interrompue : arrêt, tâche et bucket nettoyés");
}
{
  const tout = sorties.join("\n") + net(`${ACCES} ${SECRET} ${bucket.depot("a/b.json", 60)}`);
  for (const x of [SECRET, ACCES, PROJET, jwk.d, "X-Amz", "nonce", "sig1", "session=abc"]) assert.ok(!tout.includes(x), `affiché : ${x.slice(0, 5)}`);
  assert.ok(!PROGRAMME.includes("$"));
  ok("aucun secret, signature, adresse signée ni cookie dans les sorties");
}
for (const s of [site, s3]) (s.closeAllConnections(), s.close());
