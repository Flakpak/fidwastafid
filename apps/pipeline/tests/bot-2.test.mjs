// Lot BOT-2 (64ᵉ amendement) : robot strictement signé, arrêt au premier refus, Retry-After entier,
// deux réessais au plus, contrôle de la clé en début de collecte. Aucun réseau.
// Le site (envoi simulé) compte CE QUI PART, jamais ce que le client dit avoir fait.
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { analyserCrawlDelay, BUDGET_SOURCE_MS, creerClient, HoteSuspendu, PLAFOND_ATTENTES_MS, RefusRobots, ROBOTS_VALABLE_MS, SignatureImpossible } from "@fidwastafid/robot";
import { creerSignataire, empreinteJwk } from "@fidwastafid/robot/web-bot-auth";
import { controlerCle } from "../_lib/controleCle.mjs";
import { analyserIncidents, etapesAvalEnEchec, evaluerSources, messageFinRun } from "../_lib/messageFinRun.mjs";
import { SOURCES_SRC5 } from "../_lib/sourcesSrc5.mjs";
import { creerOuvreur, evaluer, expire, JOURS_NON_REVU, verifierDeal } from "../_lib/verifierDisparus.mjs";
import { arretCollecte, fichierControleCle, lireIncidents } from "../robots.mjs";
import { obtenirImage, telechargerImage } from "../images.mjs";
import { creerBudgetTemps } from "@fidwastafid/robot";
import { collecter } from "../scraper-src5.mjs";

let echecs = 0;
function check(nom, condition, detail) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!condition) echecs++;
}
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (err) {
    return err;
  }
};
const T0 = Date.UTC(2026, 11, 23, 5, 0, 0);
const H = "https://exemple.ma";
const OUVERT = "User-agent: *\nAllow: /";

/** Monde simulé : `pages(url, n)` rend [statut, corps, en-têtes] ; n = numéro de l'envoi vers cette URL. */
function monde(pages = () => null, { robots = OUVERT, dossier = null, debut = T0, ...options } = {}) {
  let t = debut;
  const envois = [];
  const client = creerClient({
    essaiSansSignature: true,
    dossier,
    horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
    envoyer: async (url) => {
      const n = envois.filter((e) => e.url === url).length + 1;
      envois.push({ url, t });
      const [status, corps = "", headers = {}] = pages(url, n) ?? (url.endsWith("/robots.txt") ? [200, robots] : [200, "corps"]);
      return new Response(corps, { status, headers });
    },
    ...options,
  });
  const vers = (hote = "exemple.ma") => envois.filter((e) => new URL(e.url).host === hote && !e.url.endsWith("/robots.txt"));
  return { client, envois, vers, temps: () => t, avancer: (ms) => void (t += ms) };
}
const dossierNeuf = () => mkdtempSync(join(tmpdir(), "bot2-"));

console.log("BOT-2 — signature impossible");
{
  const m = monde(undefined, { essaiSansSignature: false });
  const e = await leve(() => m.client.requeter(`${H}/a`));
  const e2 = await leve(() => m.client.regles(H));
  check("clé absente : SignatureImpossible, 0 envoi, robots.txt compris", e instanceof SignatureImpossible && e2 instanceof SignatureImpossible && m.envois.length === 0);
  check("mode sans signature refusé sans envoi simulé", (await leve(async () => creerClient({ essaiSansSignature: true }))) !== null);
  const deal = { source: "kiabi", lien: "https://kiabi.ma/products/x", age: 60, prix: 100 };
  const dispo = await leve(() => evaluer({ candidats: [deal], actifs: new Map(), temoins: new Map() }, { ouvrirUrl: creerOuvreur({ envoyer: m.client.requeter, pause: async () => {} }) }));
  check("vérification des disparus : elle s'arrête, aucune décision donc aucune expiration", dispo instanceof SignatureImpossible && m.envois.length === 0);
  // Erreur au moment de signer (clé valide, horloge illisible) : toujours rien.
  const { privateKey } = generateKeyPairSync("ed25519");
  const jwk = JSON.stringify(privateKey.export({ format: "jwk" }));
  const m2 = monde(undefined, { essaiSansSignature: false, cleSignature: jwk, maintenant: () => { throw new Error("horloge illisible"); } });
  check("erreur pendant la signature : 0 envoi", (await leve(() => m2.client.requeter(`${H}/a`))) instanceof SignatureImpossible && m2.envois.length === 0);
}

console.log("BOT-2 — arrêt au premier refus");
for (const [nom, reponse] of [
  ["401", [401]],
  ["403", [403]],
  ["défi en 200", [200, "<html>", { "cf-mitigated": "challenge" }]],
  ["défi en 503", [503, "", { "cf-mitigated": "challenge", "retry-after": "1" }]],
  ["défi en 302", [302, "", { "cf-mitigated": "challenge", location: "/autre" }]],
]) {
  const m = monde((url) => (url === `${H}/x` ? reponse : null));
  await m.client.requeter(`${H}/avant`);
  const e = await leve(() => m.client.requeter(`${H}/x`));
  for (let i = 0; i < 20; i++) await leve(() => m.client.requeter(`${H}/suite-${i}`));
  const e3 = await leve(() => m.client.requeter("https://www.exemple.ma/z"));
  check(`${nom} : 1 envoi puis 0, avec et sans www`, e instanceof HoteSuspendu && e.abandon && e3 instanceof HoteSuspendu && m.envois.length === 3 && m.vers().at(-1).url === `${H}/x`, m.envois);
  check(`${nom} : un seul incident « blocage » ; les autres sites continuent`, m.client.incidents.length === 1 && m.client.incidents[0].type === "blocage" && (await m.client.requeter("https://autre.ma/a")).status === 200);
}
{
  const m = monde((url) => (url.endsWith("/robots.txt") ? null : [403]));
  const r = await Promise.all(Array.from({ length: 6 }, (_, i) => leve(() => m.client.requeter(`${H}/p${i}`))));
  check("6 demandes en parallèle, premier 403 : 1 envoi, puis 0", m.vers().length === 1 && r.every((e) => e instanceof HoteSuspendu));
}
{
  const m = monde((url) => (url === `${H}/a` ? [302, "", { location: "https://cdn.ma/i" }] : url === "https://cdn.ma/i" ? [403] : null));
  await leve(() => m.client.requeter(`${H}/a`));
  check("403 après redirection : le site d'arrivée est laissé, pas celui de départ", (await leve(() => m.client.requeter("https://cdn.ma/j"))) instanceof HoteSuspendu && (await m.client.requeter(`${H}/b`)).status === 200);
}
{
  const m = monde((url) => (url.includes("/cache/") || url.includes("/media/") ? [403] : null));
  await leve(() => obtenirImage("https://img.ma/media/cache/petit/a.jpg", { telecharger: (u) => telechargerImage(u, { envoyer: m.client.requeter }) }));
  check("image refusée : la vignette n'est pas demandée ensuite", m.vers("img.ma").length === 1, m.envois);
}

console.log("BOT-2 — arrêt vu par un second processus");
{
  const dossier = dossierNeuf();
  const m = monde((url) => (url === `${H}/x` ? [403] : null), { dossier });
  await leve(() => m.client.requeter(`${H}/x`));
  // Vrai processus Node distinct, même dossier, horloge réelle.
  const script = `
    import { creerClient } from ${JSON.stringify(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "../../../packages/robot/client.mjs")).href)};
    let n = 0;
    const c = creerClient({ essaiSansSignature: true, dossier: process.argv[1], envoyer: async () => { n++; return new Response("User-agent: *", { status: 200 }); } });
    let nom = null;
    try { await c.requeter("${H}/y"); } catch (e) { nom = e.name; }
    await c.requeter("https://autre.ma/y");
    console.log(JSON.stringify({ n, nom }));`;
  const p = spawnSync(process.execPath, ["--input-type=module", "-e", script, dossier], { encoding: "utf8" });
  const r = JSON.parse(p.stdout.trim().split("\n").at(-1) || "{}");
  check("second processus : HoteSuspendu, 0 envoi vers ce site ; les autres sites restent lus", r.nom === "HoteSuspendu" && r.n === 2, { r, err: p.stderr.slice(0, 300) });
  // Étape à dossier d'incidents séparé (sources retirées) : suspensions communes, incidents à part.
  const autre = dossierNeuf();
  const m3 = monde(undefined, { dossier: autre, dossierHotes: dossier });
  check("étape à dossier d'incidents séparé : arrêt vu aussi", (await leve(() => m3.client.requeter(`${H}/y`))) instanceof HoteSuspendu && m3.envois.length === 0 && lireIncidents(autre).length === 0);
  rmSync(dossier, { recursive: true });
  rmSync(autre, { recursive: true });
}
{
  const dossier = dossierNeuf();
  const a = monde(undefined, { dossier, robots: "User-agent: *\nCrawl-delay: 7" });
  await a.client.requeter(`${H}/1`);
  const b = monde(undefined, { dossier, debut: a.temps() + 100 });
  await b.client.requeter(`${H}/2`);
  check("rythme tenu d'une étape à l'autre : Crawl-delay de 7 s entre les deux processus", b.vers()[0].t - a.vers()[0].t === 7000);
  rmSync(dossier, { recursive: true });
}

console.log("BOT-2 — Retry-After et réessais");
const ecart = (m) => m.vers()[1].t - m.vers()[0].t;
for (const code of [429, 503]) {
  const m = monde((url, n) => (url === `${H}/a` && n === 1 ? [code, "", { "retry-after": "30" }] : null));
  check(`${code}, Retry-After 30 s : attendu en entier, puis lu`, (await m.client.requeter(`${H}/a`)).status === 200 && m.vers().length === 2 && ecart(m) === 30_000);
  const d = monde((url, n) => (url === `${H}/a` && n === 1 ? [code, "", { "retry-after": new Date(T0 + 95_000).toUTCString() }] : null));
  await d.client.requeter(`${H}/a`);
  check(`${code}, Retry-After en date : pas un envoi avant la date`, d.vers().length === 2 && d.vers()[1].t === T0 + 95_000);
  const s = monde((url, n) => (url === `${H}/a` && n === 1 ? [code] : null));
  await s.client.requeter(`${H}/a`);
  check(`${code} sans Retry-After : attente existante de 10 s`, ecart(s) === 10_000);
  const l = monde((url) => (url === `${H}/a` ? [code, "", { "retry-after": "7200" }] : null));
  const e = await leve(() => l.client.requeter(`${H}/a`));
  await leve(() => l.client.requeter(`${H}/b`));
  check(`${code}, Retry-After 2 h : site laissé sans attendre, aucune nouvelle requête`, e instanceof HoteSuspendu && l.vers().length === 1 && l.temps() - T0 < 5000);
  const r = monde((url) => (url === `${H}/a` ? [code] : null));
  const e3 = await leve(() => r.client.requeter(`${H}/a`));
  await leve(() => r.client.requeter(`${H}/b`));
  check(`${code} répété : 3 envois (deux réessais), puis site laissé`, e3 instanceof HoteSuspendu && r.vers().length === 3);
}
{
  const m = monde((url, n) => (url === `${H}/a` ? (n <= 2 ? [503] : [302, "", { location: "/b" }]) : url === `${H}/b` ? [503] : null));
  await leve(() => m.client.requeter(`${H}/a`));
  check("deux réessais par requête, redirections comprises", m.vers().length === 4 && m.vers().filter((e) => e.url === `${H}/b`).length === 1, m.vers());
}
{
  // 14 min puis 14 min : la seconde attente dépasse le budget de 15 min de la source.
  const m = monde((url) => (url === `${H}/a` ? [429, "", { "retry-after": "840" }] : null), { plafondAttentesMs: Infinity });
  await leve(() => m.client.requeter(`${H}/a`));
  check("attentes cumulées au-delà du budget de la source : site laissé", m.vers().length === 2 && m.temps() - T0 <= BUDGET_SOURCE_MS);
}
{
  const m = monde((url, n) => (url === `${H}/a` && n === 1 ? [429, "", { "retry-after": "60" }] : null));
  const [, b] = await Promise.all([m.client.requeter(`${H}/a`), m.client.requeter(`${H}/b`)]);
  check("Retry-After : aucune AUTRE requête vers le site pendant l'attente", b.status === 200 && m.vers().every((e, i) => i === 0 || e.t - m.vers()[0].t >= 60_000));
}
{
  const m = monde((url) => (url === `${H}/a` ? [500] : null));
  check("500 : réponse rendue, aucun réessai", (await m.client.requeter(`${H}/a`)).status === 500 && m.vers().length === 1);
  let n = 0;
  const p = monde(undefined, { envoyer: async (url) => { if (url.endsWith("/robots.txt")) return new Response(OUVERT); n++; throw new TypeError("fetch failed"); } });
  await leve(() => p.client.requeter(`${H}/a`));
  check("panne réseau : aucun réessai", n === 1);
}
{
  const vus = [];
  const m = monde(undefined, { envoyer: async (url, o) => { vus.push(o); return new Response(OUVERT); } });
  await m.client.requeter(`${H}/a`, { delaiMs: 5000 });
  check("delaiMs : un signal neuf à chaque tentative, jamais transmis tel quel", vus.every((o) => o.signal instanceof AbortSignal && o.delaiMs === undefined));
}

console.log("BOT-2 — plafond commun des attentes Retry-After (8 minutes pour toute la collecte)");
const CLIENT = JSON.stringify(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "../../../packages/robot/client.mjs")).href);
/** Chaque site demande `s` secondes à la première lecture de /a, puis répond. */
const demande = (s) => (url, n) => (url.endsWith("/a") && n === 1 ? [429, "", { "retry-after": String(s) }] : null);
{
  const m = monde((url, n) => demande(new URL(url).host === "quatre.ma" ? 180 : 300)(url, n));
  const un = await m.client.requeter("https://un.ma/a");
  const avant = m.temps();
  const e = await leve(() => m.client.requeter("https://deux.ma/a"));
  await leve(() => m.client.requeter("https://deux.ma/b"));
  check("plafond de 8 minutes", PLAFOND_ATTENTES_MS === 480_000);
  check("deux sites à 5 min : le premier attendu en entier, puis lu", un.status === 200 && m.vers("un.ma")[1].t - m.vers("un.ma")[0].t === 300_000);
  check("deux sites à 5 min : le second laissé, sans attendre ni nouvelle requête", e instanceof HoteSuspendu && m.vers("deux.ma").length === 1 && m.temps() - avant < 5000, m.vers("deux.ma"));
  check("un site sans attente reste lu ; une attente qui tient dans le reste (3 min) est respectée", (await m.client.requeter("https://trois.ma/b")).status === 200 && (await m.client.requeter("https://quatre.ma/a")).status === 200 && m.vers("quatre.ma")[1].t - m.vers("quatre.ma")[0].t === 180_000);
}
{
  const m = monde(demande(300));
  const r = await Promise.all([leve(() => m.client.requeter("https://un.ma/a")), leve(() => m.client.requeter("https://deux.ma/a"))]);
  check("en même temps : une seule des deux attentes de 5 min est accordée", r.filter((e) => e instanceof HoteSuspendu).length === 1 && r.filter((e) => e === null).length === 1);
}
{
  // Les sites à attente courte épuisent le reste au plus juste : 3 × 160 s = 8 min, puis plus rien.
  const m = monde(demande(160 + 1)); // la première seconde est l'attente normale
  const r = [];
  for (const h of ["un", "deux", "trois", "quatre"]) r.push(await leve(() => m.client.requeter(`https://${h}.ma/a`)));
  check("total exact de 8 min accordé, l'attente suivante refusée", r.slice(0, 3).every((e) => e === null) && r[3] instanceof HoteSuspendu, r.map((e) => e?.message));
}
{
  const m = monde(demande(120), { robots: "User-agent: *\nCrawl-delay: 60" });
  for (let i = 0; i < 12; i++) await m.client.requeter(`https://lent.ma/p${i}`);
  check("Crawl-delay (plus de 8 min cumulées) : non compté, un Retry-After de 2 min reste accordé", m.temps() - T0 > PLAFOND_ATTENTES_MS && (await m.client.requeter("https://lent.ma/a")).status === 200);
}
{
  const dossier = dossierNeuf();
  const m = monde(demande(300), { dossier });
  await m.client.requeter("https://un.ma/a");
  // Vrai processus Node distinct, même dossier, horloge réelle : 5 min demandées, 3 min restantes.
  const script = `
    import { creerClient } from ${CLIENT};
    let n = 0; const debut = Date.now();
    const c = creerClient({ essaiSansSignature: true, dossier: process.argv[1], envoyer: async (u) => u.endsWith("/robots.txt") ? new Response("User-agent: *") : (n++, new Response("", { status: 503, headers: { "retry-after": "300" } })) });
    let nom = null, motif = null;
    try { await c.requeter("https://deux.ma/a"); } catch (e) { nom = e.name; motif = e.motif; }
    try { await c.requeter("https://deux.ma/b"); } catch {}
    console.log(JSON.stringify({ n, nom, motif, ms: Date.now() - debut }));`;
  const p = spawnSync(process.execPath, ["--input-type=module", "-e", script, dossier], { encoding: "utf8", timeout: 30_000 });
  const r = JSON.parse(p.stdout?.trim().split("\n").at(-1) || "{}");
  check("plafond vu par un second processus : site laissé, 1 envoi", r.nom === "HoteSuspendu" && r.n === 1 && /plafond commun/.test(r.motif) && r.ms < 10_000, { r, err: p.stderr?.slice(0, 300) });
  rmSync(dossier, { recursive: true });
}

console.log("BOT-2 — aucune expiration à cause d'un arrêt");
{
  // Plafond commun déjà entamé par un autre site : le site laissé ne perd aucun deal, même très ancien.
  const m = monde((url) => (url.endsWith("/robots.txt") ? null : new URL(url).host === "un.ma" ? demande(300)(url, m.vers("un.ma").length) : [429, "", { "retry-after": "300" }]));
  await m.client.requeter("https://un.ma/a");
  const candidats = Array.from({ length: 5 }, (_, i) => ({ id: `k${i}`, source: "kiabi", lien: `https://kiabi.ma/products/p${i}`, age: JOURS_NON_REVU + 30, prix: 100, prix_normal: 200, categorie: "x" }));
  const { verifications } = await evaluer({ candidats, actifs: new Map([["kiabi", 100]]), temoins: new Map() }, { ouvrirUrl: creerOuvreur({ envoyer: m.client.requeter, pause: async () => {} }) });
  check("plafond commun atteint : 5 deals non revus depuis plus de 21 j, aucun expiré, 1 envoi", verifications.length === 5 && verifications.every((v) => v.decision === "inconclusif" && !expire(v.decision)) && m.vers("kiabi.ma").length === 1, [verifications.map((v) => v.decision), m.vers("kiabi.ma")]);
}
{
  const vieux = JOURS_NON_REVU + 30;
  const deals = (source, base) => Array.from({ length: 5 }, (_, i) => ({ id: `${source}${i}`, source, lien: `${base}${i}`, age: vieux, prix: 100, prix_normal: 200, categorie: "x" }));
  const lot = { candidats: deals("kiabi", "https://kiabi.ma/products/p"), actifs: new Map([["kiabi", 100]]), temoins: new Map() };
  for (const [nom, reponse] of [["403", [403]], ["401", [401]], ["défi en 200", [200, "", { "cf-mitigated": "challenge" }]], ["429 répété", [429]], ["Retry-After 2 h", [503, "", { "retry-after": "7200" }]]]) {
    const m = monde((url) => (url.endsWith("/robots.txt") ? null : reponse));
    const { verifications } = await evaluer(lot, { ouvrirUrl: creerOuvreur({ envoyer: m.client.requeter, pause: async () => {} }) });
    check(`${nom} : 5 deals non revus depuis ${vieux} j, aucun expiré`, verifications.length === 5 && verifications.every((v) => v.decision === "inconclusif" && !expire(v.decision)), verifications.map((v) => v.decision));
  }
  // robots.txt refusé, et arrêt décidé par une étape précédente : mêmes garanties.
  const r = monde((url) => (url.endsWith("/robots.txt") ? [403] : null));
  const vr = await evaluer(lot, { ouvrirUrl: creerOuvreur({ envoyer: r.client.requeter, pause: async () => {} }) });
  check("robots.txt en 403 : aucun expiré, 1 envoi", vr.verifications.every((v) => !expire(v.decision)) && r.envois.length === 1, vr.verifications.map((v) => v.decision));
  // Arrêt pendant la lecture de l'API du produit (page lue, API refusée).
  const a = monde((url) => (url.endsWith(".js") ? [403] : null));
  const va = await verifierDeal(lot.candidats[0], creerOuvreur({ envoyer: a.client.requeter, pause: async () => {} }));
  check("page lue puis API refusée : inconclusif, pas d'expiration", va.decision === "inconclusif", va);
  // Témoin que la règle des 21 jours vaut toujours pour une panne ordinaire (elle n'est pas désactivée).
  const p = monde((url) => (url.endsWith("/robots.txt") ? null : [500]));
  const vp = await evaluer(lot, { ouvrirUrl: creerOuvreur({ envoyer: p.client.requeter, pause: async () => {} }) });
  check("témoin : panne ordinaire (500), règle des 21 jours inchangée", vp.verifications.every((v) => v.decision === "non_revu_21j"));
  // Carrefour : absents de l'API, puis site laissé pendant la lecture des témoins.
  let appels = 0;
  const cf = { candidats: deals("carrefour", "https://carrefour.ma/produit/?produit=p"), actifs: new Map([["carrefour", 100]]), temoins: new Map([["carrefour", deals("carrefour", "https://carrefour.ma/produit/?produit=t")]]) };
  const vc = await evaluer(cf, { ouvrirUrl: async (url) => (url.startsWith("https://backend.") ? (++appels <= 5 ? { code: 200, urlFinale: url, texte: "{}" } : { erreur: "site laissé", laisse: true }) : { code: 200, urlFinale: url, texte: "<html></html>" }) });
  check("absents de l'API, témoins illisibles à cause de l'arrêt : aucun expiré", vc.verifications.every((v) => !expire(v.decision)), vc.verifications.map((v) => [v.decision, v.reponse.erreur]));
}
{
  // Collecte : la page 1 est gardée, la source est partielle, une seule requête refusée.
  const page1 = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures/src5/mobilia-products.json"), "utf8");
  const m = monde((url) => (url.endsWith("/robots.txt") ? null : new URL(url).searchParams.get("page") === "1" ? [200, page1] : [403]));
  const etat = await collecter("mobilia", SOURCES_SRC5.mobilia, { budget: creerBudgetTemps({ maintenant: m.temps }), journaliser: () => {}, lire: async (url) => (await m.client.requeter(url)).text() });
  check("collecte : 403 en page 2, page 1 gardée, source partielle, plus aucune requête", etat.interrompu && etat.lus > 0 && m.vers(new URL(m.envois[0].url).host).length === 2, m.envois.map((e) => e.url));
  const incidents = analyserIncidents(m.client.incidents);
  const s = evaluerSources({ attendues: ["mobilia"], lignes: [{ source: "mobilia", cause: "ok", inseres: 3, interrompu: etat.interrompu }], incidents });
  check("message de fin de run : source dégradée, domaine suspendu compté", s[0].statut === "degrade" && messageFinRun({ sources: s, incidents }).includes("domaines suspendus : 1"));
}

console.log("BOT-2 — pages publiques : textes validés par Kamel, mot pour mot");
{
  const source = (page) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../web/src/app", page, "page.tsx"), "utf8");
  // comme JSX : un saut de ligne contre une balise ne vaut pas un espace
  const texte = (jsx) => jsx.replace(/<Courriel \/>/g, "contact@fidwastafid.com").replace(/>\s*\n\s*/g, ">").replace(/\s*\n\s*</g, "<").replace(/<[^>]*>/g, "").replace(/\{" "\}/g, " ").replace(/&apos;/g, "'").replace(/\s+/g, " ").trim();
  const ROBOT = [
    ["h1", "", "FidwastafidBot"],
    ["p", "", "FidwastafidBot est le robot de Fidwastafid. Il consulte les pages de promotions et les catalogues publiés par les enseignes marocaines pour référencer leurs offres sur fidwastafid.com."],
    ["h2", "", "Qui l'exploite"],
    ["p", "", "FidwastafidBot est exploité par Kamal Lazrek, à titre particulier, en France. Contact : contact@fidwastafid.com."],
    ["h2", "", "À quoi il sert"],
    ["p", "", "Fidwastafid est une plateforme communautaire gratuite qui aide les Marocains à trouver les bonnes affaires. Le robot réunit au même endroit les promotions publiées par les enseignes. Les visiteurs peuvent les rechercher, les parcourir et suivre l'évolution des prix."],
    ["p", "", "FidwastafidBot est d'abord un robot de recherche : il indexe les offres publiques des enseignes pour que les visiteurs de fidwastafid.com puissent les trouver avec le moteur de recherche du site, puis se rendre chez l'enseigne. Il relève aussi les prix, pour afficher leur historique."],
    ["h2", "", "Ce qu'il lit"],
    ["p", "", "Il lit uniquement des pages et des catalogues publics, pour y relever les informations des produits, notamment : nom, marque, description, prix, ancien prix, disponibilité, rayon, date de fin de promotion, photo et adresse de la page. Il ne se connecte à aucun compte, ne passe aucune commande et ne collecte aucune donnée personnelle."],
    ["h2", "", "Ce que nous en faisons"],
    ["p", "", "Chaque offre publiée affiche le nom de l'enseigne et, quand il est disponible, un lien vers la page de l'offre. L'achat se fait chez l'enseigne. Les prix relevés servent aussi à afficher l'historique des prix. Nous n'utilisons pas ces données pour entraîner des modèles d'intelligence artificielle."],
    ["h2", "", "Identification"],
    ["p", "", "Il s'identifie toujours sous le nom « FidwastafidBot/1.0 ». Toutes ses requêtes sont signées selon le protocole Web Bot Auth. Une requête qui ne peut pas être signée n'est pas envoyée. Sa clé publique est publiée à l'adresse https://fidwastafid.com/.well-known/http-message-signatures-directory. Ce répertoire est signé de nouveau à chaque demande et n'est jamais mis en cache."],
    ["h2", "", "Rythme"],
    ["p", "", "La collecte a lieu une fois par jour. Le dimanche, une lecture supplémentaire met à jour la liste des rayons d'une enseigne. Il ne dépasse pas une requête par seconde sur un même site. Si votre fichier robots.txt indique un délai Crawl-delay plus long, il l'applique."],
    ["h2", "", "Fichier robots.txt"],
    ["p", "", "Il lit le fichier robots.txt avant toute autre requête, puis le garde en mémoire pour la durée de la collecte, un jour au plus. S'il existe des règles pour « FidwastafidBot », il suit uniquement celles-ci ; sinon, il suit les règles « User-agent: * ». Entre une règle Allow et une règle Disallow, la plus précise l'emporte ; à égalité, Allow l'emporte. Les caractères * et $ sont pris en compte."],
    ["p", "", "Si le fichier n'existe pas, ou si le serveur répond que la demande n'est pas valide (code 400), le site est considéré comme ouvert. S'il est refusé ou en erreur, rien n'est lu sur le site lors de cette lecture. S'il ne répond pas dans le délai prévu, une seule nouvelle tentative a lieu au moins deux minutes plus tard ; si elle échoue aussi, rien n'est lu lors de cette lecture. Une seconde lecture peut alors avoir lieu le même jour, depuis une autre machine. En cas de redirection, il suit dix redirections au plus et vérifie les règles robots.txt de chaque adresse avant de la lire."],
    ["h2", "", "Refus et pannes"],
    ["p", "", "Au premier refus (401, 403 ou vérification anti-robot), il arrête ses requêtes sur le site jusqu'à la prochaine lecture programmée. Il ne contourne aucun blocage."],
    ["p", "", "En cas d'erreur temporaire (429 ou 503), il attend en entier le délai Retry-After demandé, ou 10 secondes si aucun délai n'est indiqué, puis réessaie. Une requête est réessayée deux fois au plus. Si l'erreur persiste, ou si l'attente demandée dépasse le temps disponible, il laisse le site jusqu'à la prochaine lecture programmée. Les autres erreurs ne sont pas réessayées, sauf un fichier robots.txt sans réponse, comme indiqué plus haut."],
    ["h2", "", "Limiter ou bloquer le robot"],
    ["p", "", "Ajoutez une règle « User-agent: FidwastafidBot » à votre fichier robots.txt. Pour signaler un problème ou demander le retrait de vos offres, écrivez à contact@fidwastafid.com."],
    ["h2", "en", "In English"],
    ["p", "en", "FidwastafidBot is operated by Kamal Lazrek, a private individual based in France. It reads public promotion pages and catalogues of Moroccan retailers once a day, with one extra category update for one retailer on Sundays. Offers are listed and searchable on fidwastafid.com, with the retailer's name and a link to the offer page when available. FidwastafidBot is primarily a search crawler: it indexes retailers' public offers so that visitors can find them through the search engine on fidwastafid.com and then go to the retailer's website. It also collects prices to display price history. All requests are signed with Web Bot Auth; a request that cannot be signed is not sent. The bot obeys robots.txt, including Crawl-delay, and sends at most one request per second per site. It stops at the first 401, 403 or bot challenge until the next scheduled run. On 429 or 503 it honors the full Retry-After value and retries at most twice; if the wait exceeds the time available, it leaves the site until the next scheduled run. It collects no personal data, and the data is not used to train AI models. Contact: contact@fidwastafid.com."],
  ];
  const robot = source("robot");
  const lus = [...robot.slice(robot.indexOf("export default")).matchAll(/<(h1|h2|p)( lang="en")? className="[^"]*">([\s\S]*?)<\/\1>/g)].map((m) => [m[1], m[2] ? "en" : "", texte(m[3])]);
  const ecart = ROBOT.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(lus[i]));
  check(`/robot : ${ROBOT.length} titres et paragraphes, dans l'ordre, rien de plus`, ecart === -1 && lus.length === ROBOT.length, { attendu: ROBOT[ecart], lu: lus[ecart], nombre: lus.length });
  check("/robot : adresse e-mail toujours en lien mailto", /<a href="mailto:contact@fidwastafid\.com" [^>]*>contact@fidwastafid\.com<\/a>/.test(robot) && robot.match(/<Courriel \/>/g).length === 3 && robot.match(/contact@fidwastafid\.com/g).length === 2);
  check("/robot : noindex, absente du plan du site", /robots: \{ index: false, follow: false \}/.test(robot) && !/["'`/]robot["'`]/.test(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../web/src/lib/sitemap.ts"), "utf8")));
  const confidentialite = texte(source("confidentialite"));
  for (const [nom, phrase] of [
    ["hébergement", "Le site, sa base de données et ses images sont hébergés chez OVHcloud en Allemagne, dans l'Union européenne. Une copie de l'ancienne base, arrêtée au 22 décembre 2026, est conservée temporairement chez Supabase en Irlande, dans l'Union européenne. Cloudflare assure la protection et la diffusion du site."],
    ["contact", "Une question sur tes données ? Fidwastafid est édité par Kamal Lazrek, à titre particulier, en France. Il est responsable du traitement et joignable à contact@fidwastafid.com."],
  ]) check(`/confidentialite : ${nom}`, confidentialite.includes(phrase));
}

console.log("BOT-2 — robots.txt : chaque phrase de la page /robot");
const permis = async (robots, chemin) => monde(undefined, { robots }).client.autorise(`${H}${chemin}`);
{
  const m = monde();
  await m.client.requeter(`${H}/a`);
  await m.client.requeter(`${H}/b`);
  check("lu avant toute autre requête, puis gardé en mémoire", m.envois.map((e) => e.url).join() === [`${H}/robots.txt`, `${H}/a`, `${H}/b`].join());
  check("une requête par seconde au plus", m.envois.every((e, i, l) => i === 0 || e.t - l[i - 1].t >= 1000));
  m.avancer(ROBOTS_VALABLE_MS);
  await m.client.requeter(`${H}/c`);
  check("un jour au plus : relu ensuite, avant la page", m.envois.slice(-2).map((e) => e.url).join() === [`${H}/robots.txt`, `${H}/c`].join() && ROBOTS_VALABLE_MS === 86_400_000);
  const dossier = dossierNeuf();
  await monde(undefined, { dossier }).client.requeter(`${H}/a`);
  const demain = monde(undefined, { dossier, debut: T0 + ROBOTS_VALABLE_MS });
  await demain.client.requeter(`${H}/a`);
  check("un jour au plus, y compris entre deux processus", demain.envois[0].url === `${H}/robots.txt`);
  rmSync(dossier, { recursive: true });
}
check("règles « FidwastafidBot » : elles seules sont suivies", (await permis("User-agent: *\nDisallow: /a\n\nUser-agent: FidwastafidBot\nDisallow: /b", "/a")) && !(await permis("User-agent: *\nDisallow: /a\n\nUser-agent: FidwastafidBot\nDisallow: /b", "/b")));
check("nom du robot : casse et version ignorées", !(await permis("User-agent: fidwastafidbot\nDisallow: /b", "/b")) && !(await permis("User-agent: FIDWASTAFIDBOT\nDisallow: /b", "/b")));
check("sinon : règles « User-agent: * » ; groupes des autres robots ignorés", !(await permis("User-agent: GPTBot\nAllow: /\n\nUser-agent: *\nDisallow: /a", "/a")) && (await permis("User-agent: GPTBot\nDisallow: /", "/a")));
check("la règle la plus précise l'emporte, dans les deux sens", (await permis("User-agent: *\nDisallow: /p\nAllow: /p/ok", "/p/ok/1")) && !(await permis("User-agent: *\nAllow: /p\nDisallow: /p/non", "/p/non/1")));
check("à égalité, Allow l'emporte, quel que soit l'ordre", (await permis("User-agent: *\nDisallow: /p\nAllow: /p", "/p")) && (await permis("User-agent: *\nAllow: /p\nDisallow: /p", "/p")));
check("* et $ pris en compte", !(await permis("User-agent: *\nDisallow: /*.pdf$", "/a/b.pdf")) && (await permis("User-agent: *\nDisallow: /*.pdf$", "/a/b.pdf?x")) && !(await permis("User-agent: *\nDisallow: /*?tri=", "/r?tri=1")));
{
  // Le Crawl-delay suivi vient du même groupe que les règles, quelles que soient les fins de ligne.
  for (const [nom, fin] of [["\\n", "\n"], ["\\r\\n", "\r\n"], ["\\r", "\r"]]) {
    check(`Crawl-delay lu avec des fins de ligne ${nom}`, analyserCrawlDelay(["User-agent: *", "Crawl-delay: 4"].join(fin)) === 4);
  }
  const m = monde(undefined, { robots: "User-agent: *\nCrawl-delay: 20" });
  await m.client.requeter(`${H}/a`);
  await m.client.requeter(`${H}/b`);
  check("Crawl-delay plus long : appliqué", m.vers()[1].t - m.vers()[0].t === 20_000);
}
for (const code of [400, 404, 410]) {
  const m = monde((url) => (url.endsWith("/robots.txt") ? [code] : null));
  check(`fichier inexistant ou demande non valide (${code}) : site ouvert`, (await m.client.requeter(`${H}/a`)).status === 200);
}
{
  // BIOU-2 : réponse exacte du stockage des photos de Biougnach (run 51765909138), sans en-tête x-ms-error-code.
  const AZURE = "https://websitephotosa.blob.core.windows.net";
  const photo = `${AZURE}/photos/CataloguePhotos/51039/cba417a6-78c4-423b-97d2-feefad7cd4c0.WEBP`;
  const refusAzure = [
    400,
    '<?xml version="1.0" encoding="utf-8"?><Error><Code>OutOfRangeInput</Code><Message>One of the request inputs is out of range.\nRequestId:05146d31-101e-005c-6255-94fdf9000000\nTime:2026-12-25T09:51:37.1988224Z</Message></Error>',
    { server: "Blob Service Version 1.0 Microsoft-HTTPAPI/2.0", "content-type": "application/xml" },
  ];
  const m = monde((url) => (url === `${AZURE}/robots.txt` ? refusAzure : null));
  const octets = await telechargerImage(photo, { envoyer: m.client.requeter });
  check("Biougnach (400 OutOfRangeInput) : la photo est lue", octets.toString() === "corps" && m.envois.map((e) => e.url).join() === [`${AZURE}/robots.txt`, photo].join(), m.envois);
  check("Biougnach (400 OutOfRangeInput) : aucun incident signalé", m.client.incidents.length === 0, m.client.incidents);
}
{
  // Liste figée de TOUS les codes : si cette règle change un jour, cet essai échoue et le changement est visible.
  const ouverts = [];
  const malSignales = [];
  const erreurs = console.error;
  console.error = () => {}; // près de 400 refus attendus : pas d'annotation GitHub pour chacun
  try {
    for (let code = 200; code <= 599; code++) {
      const m = monde((url) => (url.endsWith("/robots.txt") ? [code, [204, 205, 304].includes(code) ? null : ""] : null));
      const e = await leve(() => m.client.requeter(`${H}/a`));
      const lu = m.vers().length === 1;
      if (lu) ouverts.push(code);
      const incidents = m.client.incidents.map((i) => i.type).join();
      if (lu ? e !== null || incidents !== "" : !(e instanceof RefusRobots) || incidents !== "injoignable") malSignales.push(code);
    }
  } finally {
    console.error = erreurs;
  }
  check("codes de robots.txt qui laissent lire le site, de 200 à 599 : 200 (règles suivies), 400, 404 et 410, aucun autre", ouverts.join() === "200,400,404,410", ouverts);
  check("tout autre code : rien n'est lu, un seul incident « injoignable »", malSignales.length === 0, malSignales);
  const defi = monde((url) => (url.endsWith("/robots.txt") ? [400, "", { "cf-mitigated": "challenge" }] : null));
  await leve(() => defi.client.requeter(`${H}/a`));
  check("défi anti-robot en 400 : toujours un refus, rien n'est lu", defi.vers().length === 0 && defi.client.incidents.length === 1);
}
for (const code of [401, 403, 429, 451, 500, 502, 503, 204]) {
  const m = monde((url) => (url.endsWith("/robots.txt") ? [code, code === 204 ? null : ""] : null));
  await leve(() => m.client.requeter(`${H}/a`));
  await leve(() => m.client.requeter(`${H}/b`));
  check(`refusé ou en erreur (${code}) : rien n'est lu sur le site`, m.vers().length === 0);
}
for (const [nom, cause] of [["TLS", "CERT_HAS_EXPIRED"], ["DNS", "ENOTFOUND"]]) {
  const envois = [];
  const m = monde(undefined, { envoyer: async (url) => { envois.push(url); throw Object.assign(new TypeError("fetch failed"), { cause: { code: cause } }); } });
  await leve(() => m.client.requeter(`${H}/a`));
  await leve(() => m.client.requeter(`${H}/b`));
  check(`injoignable (${nom}) : rien n'est lu sur le site`, envois.join() === `${H}/robots.txt`);
}
{
  const m = monde((url) => (url === `${H}/a` ? [302, "", { location: "https://arrivee.ma/prive" }] : url === "https://arrivee.ma/robots.txt" ? [200, "User-agent: *\nDisallow: /prive"] : null));
  const e = await leve(() => m.client.requeter(`${H}/a`));
  check("redirection : règles de la page d'arrivée lues, page interdite non lue", e instanceof RefusRobots && m.envois.at(-1).url === "https://arrivee.ma/robots.txt");
}

console.log("BOT-2 — contrôle de la clé en début de collecte");
{
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const cle = JSON.stringify(privateKey.export({ format: "jwk" }));
  const pub = publicKey.export({ format: "jwk" });
  const autre = generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" });
  const essai = async (cleRecue, reponses) => {
    let n = 0;
    const pauses = [];
    const r = await controlerCle({ cle: cleRecue, pause: async (ms) => void pauses.push(ms), envoyer: async () => { const x = reponses[Math.min(n++, reponses.length - 1)]; if (x instanceof Error) throw x; return new Response(x[1], { status: x[0] }); } });
    return { r, n, pauses };
  };
  const rep = (...keys) => [200, JSON.stringify({ keys })];
  const ok = await essai(cle, [rep(autre, pub)]);
  check("clé publiée : accepté", ok.r.ok === true && ok.r.keyid === empreinteJwk(pub) && ok.r.keyid === creerSignataire(cle).keyid && ok.n === 1);
  const non = await essai(cle, [rep(autre)]);
  check("clé non publiée : refus immédiat", non.r.ok === false && non.n === 1);
  const panne = await essai(cle, [new TypeError("fetch failed")]);
  check("répertoire injoignable : deux réessais, puis refus", panne.r.ok === false && panne.n === 3 && panne.pauses.length === 2);
  const retour = await essai(cle, [[503, ""], [200, "pas du json"], rep(pub)]);
  check("répertoire revenu au second réessai : accepté", retour.r.ok === true && retour.n === 3);
  for (const c of [undefined, "", "{pas du json", JSON.stringify(pub)]) {
    const x = await essai(c, [rep(pub)]);
    check(`clé ${c === undefined ? "absente" : c === "" ? "vide" : "invalide"} : refus sans aucune requête, clé jamais citée`, x.r.ok === false && x.n === 0 && !x.r.motif.includes("pas du json") && !x.r.motif.includes(pub.x));
  }

  const dossier = dossierNeuf();
  const env = { CONTROLE_CLE_EXIGE: "oui", RUNNER_TEMP: dossier };
  const ecrire = (r) => { mkdirSync(dirname(fichierControleCle(dossier)), { recursive: true }); writeFileSync(fichierControleCle(dossier), JSON.stringify(r)); };
  check("contrôle jamais lancé : tout envoi interdit", arretCollecte(env) !== null);
  ecrire(non.r);
  const m = monde(undefined, { arret: () => arretCollecte(env) });
  const e = await leve(() => m.client.requeter(`${H}/a`));
  check("contrôle en échec : SignatureImpossible, 0 envoi, même pour une étape « !cancelled() »", e instanceof SignatureImpossible && m.envois.length === 0 && m.client.incidents[0].type === "signature");
  ecrire(ok.r);
  check("contrôle réussi : envois permis", arretCollecte(env) === null);
  check("hors des workflows de collecte : non exigé", arretCollecte({}) === null);
  rmSync(dossier, { recursive: true });
  check("contrôle en échec cité dans le message de fin de run", etapesAvalEnEchec({ cle_robot: { outcome: "failure" } }).includes("contrôle de la clé du robot"));

  const RACINE = join(dirname(fileURLToPath(import.meta.url)), "../../..");
  for (const f of ["pipeline-quotidien.yml", "bringo-inventaire.yml", "src-ht-essai.yml"]) {
    const w = readFileSync(join(RACINE, ".github/workflows", f), "utf8");
    const i = w.indexOf("run controler-cle-robot");
    const premiers = ["run scraper-", "run inventaire-bringo", "scripts/audit/src-ht-0.ts", "run controler-sources-retirees", "run verifier-disparus"].map((x) => w.indexOf(`${x}`, w.indexOf("\njobs:"))).filter((n) => n >= 0);
    check(`${f} : contrôle exigé, placé avant toute étape de collecte`, /CONTROLE_CLE_EXIGE: "oui"/.test(w) && i > 0 && premiers.length > 0 && premiers.every((n) => n > i));
  }
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
