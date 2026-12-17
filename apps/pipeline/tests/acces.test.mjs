// DATA-3b — accès unique aux données (acces.mjs) et client signé robuste (clientRobuste.mjs). Aucun réseau
// externe : un faux émetteur, puis un serveur HTTP sur la machine locale.
import { createServer } from "node:http";
import pg from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { creerAcces, configApi, modeIngestion, imagesActives, rendrePg, ErreurConfiguration } from "../_lib/acces.mjs";
import { ErreurApi, ErreurReseau, delaiRetryAfter } from "../_lib/clientRobuste.mjs";
import { verifierSignature, empreinteJeton } from "@fidwastafid/ingestion/lib/signature.mjs";

let pass = 0;
let fail = 0;
function check(label, condition) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (e) {
    return e;
  }
};

const ENV_API = { INGESTION_MODE: "api", INGESTION_URL: "https://ingestion.exemple.test", INGESTION_JETON: "j".repeat(40), INGESTION_CLE_SIGNATURE: "c".repeat(40) };

console.log("mode");
{
  check("absent → base", modeIngestion({}) === "base");
  check("vide → base", modeIngestion({ INGESTION_MODE: "" }) === "base");
  check("« base » → base", modeIngestion({ INGESTION_MODE: "base" }) === "base");
  check("« api » → api", modeIngestion({ INGESTION_MODE: "api" }) === "api");
  for (const v of ["API", "Base", "auto", "api ", "0"]) {
    const e = await leve(() => modeIngestion({ INGESTION_MODE: v }));
    check(`« ${v} » : erreur immédiate nommée`, e instanceof ErreurConfiguration && /inconnu/.test(e.message));
  }
  check("images : base, stockage absent → inactives", imagesActives({}, "base") === false);
  check("images : base, stockage présent → actives", imagesActives({ SUPABASE_URL: "u", SUPABASE_SECRET_KEY: "k" }, "base") === true);
  check("images : api → actives par défaut", imagesActives({}, "api") === true);
  check("images : api + INGESTION_IMAGES=off → inactives", imagesActives({ INGESTION_IMAGES: "off" }, "api") === false);
  check("images : valeur inconnue → erreur", (await leve(() => imagesActives({ INGESTION_IMAGES: "peut-être" }, "api"))) instanceof ErreurConfiguration);
}

console.log("configuration du mode api");
{
  for (const manquante of ["INGESTION_URL", "INGESTION_JETON", "INGESTION_CLE_SIGNATURE"]) {
    const env = { ...ENV_API };
    delete env[manquante];
    const e = await leve(() => creerAcces(env));
    check(`${manquante} absent : erreur qui le nomme, sans repli sur la base`, e instanceof ErreurConfiguration && e.message.includes(manquante) && /Aucun repli/.test(e.message));
    check(`${manquante} absent : aucune valeur de secret dans le message`, !e.message.includes("jjjj") && !e.message.includes("cccc"));
  }
  check("adresse http hors machine locale refusée", (await leve(() => configApi({ ...ENV_API, INGESTION_URL: "http://exemple.test" }))) instanceof ErreurConfiguration);
  check("adresse http locale admise", configApi({ ...ENV_API, INGESTION_URL: "http://127.0.0.1:8080/" }).base === "http://127.0.0.1:8080");
  for (const [nom, url] of [["un chemin", "https://fidwastafid.com/api/v1/ingestion"], ["un chemin court", "https://fidwastafid.com/api"], ["des paramètres", "https://fidwastafid.com/?a=1"], ["un fragment", "https://fidwastafid.com/#x"]]) {
    const e = await leve(() => configApi({ ...ENV_API, INGESTION_URL: url }));
    check("adresse avec " + nom + " refusée avant toute collecte, origine seule attendue", e instanceof ErreurConfiguration && /origine/.test(e.message), e?.message);
  }
  check("origine seule admise, avec ou sans barre oblique finale", configApi({ ...ENV_API, INGESTION_URL: "https://fidwastafid.com" }).base === "https://fidwastafid.com" && configApi({ ...ENV_API, INGESTION_URL: "https://fidwastafid.com/" }).base === "https://fidwastafid.com");
  check("adresse invalide refusée", (await leve(() => configApi({ ...ENV_API, INGESTION_URL: "pas une adresse" }))) instanceof ErreurConfiguration);
  check("mode inconnu : creerAcces lève avant tout", (await leve(() => creerAcces({ INGESTION_MODE: "x", DATABASE_URL: "postgres://a" }))) instanceof ErreurConfiguration);
}

console.log("mode api : aucune connexion pg");
{
  const acces = creerAcces(ENV_API);
  const e1 = await leve(() => acces.ouvrirBase());
  check("ouvrirBase échoue", e1 instanceof ErreurConfiguration);
  const e2 = await leve(() => new pg.Client({ connectionString: "postgres://u:p@127.0.0.1:1/x" }).connect());
  check("new pg.Client(...).connect() échoue", e2 && /interdite/.test(e2.message));
  const e3 = await leve(() => new pg.Pool({ connectionString: "postgres://u:p@127.0.0.1:1/x" }).query("select 1"));
  check("pg.Pool.query échoue", e3 && /interdite/.test(e3.message));
  rendrePg();
  const e4 = await leve(() => new pg.Client({ connectionString: "postgres://u:p@127.0.0.1:1/x" }).connect());
  check("après rendrePg (essais), la vraie connexion est tentée", e4 && !/interdite/.test(e4.message));
}

console.log("mode base : comportement d'avant");
{
  const acces = creerAcces({ INGESTION_MODE: "base" });
  check("mode base", acces.mode === "base");
  check("l'API est refusée en mode base", (await leve(() => acces.api())) instanceof ErreurConfiguration);
  // DATABASE_URL absent : même message et même sortie 1 qu'avant DATA-3b.
  const sortie = process.exit;
  const erreur = console.error;
  let code = null;
  let texte = "";
  process.exit = (c) => {
    code = c;
    throw new Error("sortie");
  };
  console.error = (m) => void (texte += m);
  try {
    acces.exigerBase();
  } catch {
    /* sortie simulée */
  } finally {
    process.exit = sortie;
    console.error = erreur;
  }
  check("DATABASE_URL absent : « Erreur : variable d'environnement DATABASE_URL manquante. » et sortie 1", code === 1 && texte === "Erreur : variable d'environnement DATABASE_URL manquante.");
}

/** Faux émetteur : suite de réponses ou d'erreurs ; garde les requêtes. */
function faux(suite) {
  const appels = [];
  const envoyer = async (url, init) => {
    appels.push({ url, init });
    const prochain = suite[Math.min(appels.length - 1, suite.length - 1)];
    if (prochain instanceof Error) throw prochain;
    const { status = 200, corps = { ok: true }, entetes = {} } = prochain;
    return new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json", ...entetes } });
  };
  return { envoyer, appels };
}
const client = (suite, extra = {}) => {
  const f = faux(suite);
  const pauses = [];
  const acces = creerAcces(ENV_API, { envoyer: f.envoyer, pause: async (ms) => void pauses.push(ms), ...extra });
  return { api: acces.api(), appels: f.appels, pauses };
};
const reseau = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });

console.log("reprises");
{
  const a = client([reseau(), reseau(), { status: 200 }]);
  const r = await a.api.get("/api/v1/ingestion/runs/jour");
  check("coupure ×2 puis réponse : 3 tentatives, succès", r.status === 200 && a.appels.length === 3);
  check("attente croissante entre les tentatives", a.pauses.length === 2 && a.pauses[0] < a.pauses[1]);
  const nonces = a.appels.map((c) => c.init.headers["X-FWS-Nonce"]);
  check("nouveau nonce à chaque tentative", new Set(nonces).size === 3);
  const sigs = a.appels.map((c) => c.init.headers["X-FWS-Signature"]);
  check("nouvelle signature à chaque tentative", new Set(sigs).size === 3);

  const b = client([reseau()]);
  const eb = await leve(() => b.api.get("/api/v1/ingestion/runs/jour"));
  check("coupure persistante : 3 tentatives puis erreur réseau nommée", eb instanceof ErreurReseau && b.appels.length === 3);

  for (const code of [502, 503, 504]) {
    const c = client([{ status: code, corps: { error: { code: "X", message: "m" } } }, { status: 200 }]);
    const r2 = await c.api.get("/api/v1/ingestion/runs/jour");
    check(`${code} puis 200 : une reprise`, r2.status === 200 && c.appels.length === 2);
    const d = client([{ status: code, corps: {} }]);
    const ed = await leve(() => d.api.get("/api/v1/ingestion/runs/jour"));
    check(`${code} répété : 3 tentatives puis erreur`, ed instanceof ErreurReseau && d.appels.length === 3);
  }

  const t = client([Object.assign(new Error("délai"), { name: "TimeoutError" }), { status: 200 }]);
  check("délai dépassé : repris", (await t.api.get("/api/v1/ingestion/runs/jour")).status === 200 && t.appels.length === 2);

  const sans = client([{ status: 200 }]);
  await sans.api.get("/api/v1/ingestion/runs/jour");
  check("aucune attente quand tout va bien", sans.pauses.length === 0);
}

console.log("429");
{
  const a = client([{ status: 429, corps: { error: { code: "RATE_LIMITED", message: "Trop de requêtes." } }, entetes: { "Retry-After": "30" } }, { status: 200 }]);
  const r = await a.api.get("/api/v1/ingestion/runs/jour");
  check("Retry-After respecté (30 s)", r.status === 200 && a.pauses.length === 1 && a.pauses[0] === 30_000);
  const b = client([{ status: 429, corps: { error: { code: "RATE_LIMITED", message: "Trop de requêtes." } }, entetes: { "Retry-After": "400" } }]);
  const e = await leve(() => b.api.get("/api/v1/ingestion/runs/jour"));
  check("10 minutes cumulées dépassées : erreur 429 nommée", e instanceof ErreurApi && e.status === 429 && /10 minutes/.test(e.message));
  check("une seule attente de 400 s avant l'abandon", b.pauses.length === 1 && b.pauses[0] === 400_000);
  const c = client([{ status: 429, entetes: { "Retry-After": "100" }, corps: {} }, { status: 429, entetes: { "Retry-After": "100" }, corps: {} }, { status: 200 }]);
  check("429 répétés dans la limite : repris", (await c.api.get("/api/v1/ingestion/runs/jour")).status === 200 && c.appels.length === 3);
  const d = client([{ status: 429, corps: {}, entetes: { "Retry-After": "60" } }, { status: 200 }], { attente429Max: 30_000 });
  const ed = await leve(() => d.api.get("/api/v1/ingestion/runs/jour"));
  check("plafond d'attente propre à l'appelant (verrou)", ed instanceof ErreurApi && ed.status === 429);
  check("Retry-After : secondes, date, absent", delaiRetryAfter("5") === 5000 && delaiRetryAfter(null) === 60_000 && delaiRetryAfter(new Date(Date.now() + 20_000).toUTCString(), Date.now()) >= 1000);
}

console.log("erreurs sans reprise");
{
  for (const [status, code, message] of [
    [400, "VALIDATION_ERROR", "Corps invalide."],
    [401, "UNAUTHENTICATED", "Authentification requise."],
    [403, "FORBIDDEN", "Image non attendue pour ce deal dans ce run."],
    [409, "CONFLICT", "Un dépôt différent existe déjà pour ce run et cette source."],
    [413, "VALIDATION_ERROR", "Corps trop volumineux."],
    [404, "NOT_FOUND", "Introuvable."],
    [500, "INTERNAL", "Erreur interne."],
  ]) {
    const a = client([{ status, corps: { error: { code, message } } }, { status: 200 }]);
    const e = await leve(() => a.api.post("/api/v1/ingestion/runs/12/depots", { x: 1 }));
    check(`${status} : une seule tentative, erreur avec code et message`, e instanceof ErreurApi && e.status === status && e.code === code && e.message.includes(message) && a.appels.length === 1 && a.pauses.length === 0);
  }
  const a = client([{ status: 403, corps: { error: { code: "FORBIDDEN", message: "m" } } }]);
  const e = await leve(() => a.api.put("/api/v1/ingestion/deals/abc/image?run=12", Buffer.from("x"), { contentType: "image/webp" }));
  check("l'erreur ne contient ni le jeton ni la clé", !e.message.includes(ENV_API.INGESTION_JETON) && !e.message.includes(ENV_API.INGESTION_CLE_SIGNATURE));
}

console.log("serveur local : signature vérifiable, un seul hôte");
{
  const recus = [];
  const serveur = createServer((req, res) => {
    const morceaux = [];
    req.on("data", (m) => morceaux.push(m));
    req.on("end", () => {
      recus.push({ url: req.url, methode: req.method, entetes: req.headers, corps: Buffer.concat(morceaux) });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => serveur.listen(0, "127.0.0.1", r));
  const port = serveur.address().port;
  const acces = creerAcces({ ...ENV_API, INGESTION_URL: `http://127.0.0.1:${port}` });
  await acces.api().post("/api/v1/ingestion/runs/7/echecs", { source: "inwi", cause: "injoignable" });
  const r = recus[0];
  check("requête reçue sur le chemin d'ingestion", r?.url === "/api/v1/ingestion/runs/7/echecs" && r.methode === "POST");
  const ok = verifierSignature(ENV_API.INGESTION_CLE_SIGNATURE, { methode: "POST", chemin: r.url, horodatage: r.entetes["x-fws-horodatage"], nonce: r.entetes["x-fws-nonce"], corps: r.corps }, r.entetes["x-fws-signature"]);
  check("signature valide côté serveur", ok);
  check("jeton en en-tête Authorization", r.entetes.authorization === `Bearer ${ENV_API.INGESTION_JETON}`);
  check("empreinte du jeton calculable (jamais le jeton stocké)", /^[0-9a-f]{64}$/.test(empreinteJeton(ENV_API.INGESTION_JETON)));
  rendrePg();
  serveur.close();
}

console.log("garde : INGESTION_MODE lu à un seul endroit");
{
  const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const lire = [];
  const parcourir = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (["node_modules", ".git", ".next", "dist", "coverage"].includes(e.name)) continue;
      const f = join(d, e.name);
      if (e.isDirectory()) parcourir(f);
      else if (/\.(m?js|ts|tsx)$/.test(e.name)) lire.push(f);
    }
  };
  for (const d of ["apps/pipeline", "packages", ".github/scripts", "scripts"]) parcourir(join(racine, d));
  const lecteurs = lire
    .filter((f) => !f.includes(`${join("apps", "pipeline", "tests")}`))
    .filter((f) => /process\.env\.INGESTION_MODE|env\.INGESTION_MODE|env\[["']INGESTION_MODE/.test(readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "")))
    .map((f) => f.slice(racine.length + 1).replaceAll("\\", "/"));
  check(`seul acces.mjs lit INGESTION_MODE (${lecteurs.join(", ") || "aucun"})`, lecteurs.length === 1 && lecteurs[0] === "apps/pipeline/_lib/acces.mjs");
}

console.log(`\n${pass} ok, ${fail} échec(s)`);
process.exit(fail ? 1 : 0);
