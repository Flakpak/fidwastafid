// Signature Web Bot Auth du robot (lot BOT-1, 45e amendement). Aucun réseau.
// La vérification passe par la bibliothèque de référence de Cloudflare
// (npm web-bot-auth, citée par developers.cloudflare.com), indépendante du code signé.
import { generateKeyPairSync } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { jwkToKeyID, verify } from "web-bot-auth";
import { verifierFromJWK } from "web-bot-auth/crypto";
import { creerSignataire, DUREE_MAX_S, empreinteJwk, REPERTOIRE_CLES } from "../_lib/webBotAuth.mjs";
import { creerClient, messageIncidents, USER_AGENT } from "../robots.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
/** Empreinte calculée par la bibliothèque de référence (RFC 7638 / RFC 8037 A.3). */
const empreinteRef = (jwk) => jwkToKeyID(jwk, (b) => crypto.subtle.digest("SHA-256", b), (h) => Buffer.from(h).toString("base64url"));
let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const prive = JSON.stringify(privateKey.export({ format: "jwk" }));
const publique = publicKey.export({ format: "jwk" });
const T0 = Date.UTC(2026, 11, 6, 12, 0, 0);

/** Vérification indépendante d'une requête signée, à l'instant `now`. */
async function verifier(url, headers, now = new Date(T0 + 1000)) {
  const requete = new Request(url, { headers });
  return verify(requete, { resolver: () => verifierFromJWK(publique), now });
}
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (err) {
    return err;
  }
};

console.log("web-bot-auth — signature");
{
  const s = creerSignataire(prive, { maintenant: () => T0 });
  const h = s.entetes("https://www.exemple.ma/promotions?page=2");
  const v = await leve(() => verifier("https://www.exemple.ma/promotions?page=2", h));
  check("vérifiée par la bibliothèque de référence (web-bot-auth)", v === null);
  const ok = await verifier("https://www.exemple.ma/promotions?page=2", h);
  check("tag web-bot-auth", ok.tag === "web-bot-auth");
  check("keyid = empreinte JWK (calcul indépendant)", s.keyid === (await empreinteRef(publique)) && s.keyid === empreinteJwk(publique));
  check("expiration ≤ 5 min (60 s)", ok.expires - ok.created <= DUREE_MAX_S * 1000 && ok.expires - ok.created === 60_000);
  check("Signature-Agent : chaîne structurée https entre guillemets", h["Signature-Agent"] === `"${REPERTOIRE_CLES}"`);
  check("composants @authority et signature-agent, alg ed25519", /^sig1=\("@authority" "signature-agent"\);.*alg="ed25519"/.test(h["Signature-Input"]));
  check("signature refusée pour un autre hôte", (await leve(() => verifier("https://autre.ma/promotions", h))) !== null);
  check("signature refusée après expiration", (await leve(() => verifier("https://www.exemple.ma/promotions", h, new Date(T0 + 61_000)))) !== null);
  check("durée > 5 min refusée", (await leve(async () => creerSignataire(prive, { duree: 301 }))) !== null);
  check("clé publique seule refusée", (await leve(async () => creerSignataire(JSON.stringify(publique)))) !== null);
}

console.log("web-bot-auth — client unique");
{
  const H = "https://exemple.ma";
  const reseau = (cleSignature) => {
    const envois = [];
    const client = creerClient({
      delaiMinMs: 0, // délai par hôte éprouvé à part (web-bot-auth.test.mjs)
      cleSignature,
      maintenant: () => T0,
      envoyer: async (url, options) => {
        envois.push({ url, headers: new Headers(options.headers) });
        if (url === `${H}/robots.txt`) return new Response("User-agent: *\nAllow: /", { status: 200 });
        if (url === `${H}/a`) return new Response("", { status: 301, headers: { location: "https://cdn.exemple.ma/b" } });
        return new Response("ok", { status: 200 });
      },
    });
    return { ...client, envois };
  };

  const c = reseau(prive);
  await c.requeter(`${H}/a`, { headers: { "User-Agent": "Mozilla/5.0" } });
  check("robots.txt, page et redirection envoyés (4 envois)", c.envois.length === 4);
  let toutes = true;
  for (const e of c.envois) {
    const h = Object.fromEntries(e.headers);
    if ((await leve(() => verifier(e.url, h))) !== null || e.headers.get("user-agent") !== USER_AGENT) toutes = false;
  }
  check("chaque envoi signé (vérifié) et sous le User-Agent du robot", toutes);
  check("aucun incident quand la signature fonctionne", c.incidents.length === 0 && c.signe());
  const nav = await c.entetes(`${H}/x`, { accept: "text/html" });
  check("en-têtes pour le navigateur (discover-site) signés", (await leve(() => verifier(`${H}/x`, nav))) === null && nav.accept === "text/html");

  const sans = reseau("");
  await sans.requeter(`${H}/a`);
  check("secret absent : requêtes envoyées non signées, même User-Agent", sans.envois.every((e) => !e.headers.has("signature") && e.headers.get("user-agent") === USER_AGENT));
  check("secret absent : un seul incident « signature »", sans.incidents.filter((i) => i.type === "signature").length === 1 && !sans.signe());
  check("secret absent : alerte Discord explicite", /NON signées/.test(messageIncidents(sans.incidents, "https://run") ?? ""));

  const invalide = reseau("{pas du json");
  await invalide.requeter(`${H}/z`);
  check("clé illisible : incident et envoi non signé", invalide.incidents.some((i) => i.type === "signature") && invalide.envois.every((e) => !e.headers.has("signature")));

  const test = reseau(undefined);
  await test.requeter(`${H}/z`);
  check("client de test sans clé : aucun incident", test.incidents.length === 0);
}

console.log("web-bot-auth — délai minimal d'une seconde par hôte (45e amendement)");
{
  /** Horloge virtuelle : `dormir` avance le temps, aucun vrai délai. */
  const virtuel = () => {
    let t = 0;
    const envois = [];
    const client = creerClient({
      horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
      envoyer: async (url) => {
        envois.push({ hote: new URL(url).host, t });
        if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /", { status: 200 });
        return new Response("ok", { status: 200 });
      },
    });
    return { client, envois, avancer: (ms) => void (t += ms) };
  };
  const ecarts = (envois, hote) => {
    const ts = envois.filter((e) => e.hote === hote).map((e) => e.t);
    return ts.slice(1).map((v, i) => v - ts[i]);
  };

  {
    const { client, envois } = virtuel();
    for (const p of ["a", "b", "c"]) await client.requeter(`https://exemple.ma/${p}`);
    const e = ecarts(envois, "exemple.ma");
    check(`même hôte, à la suite : robots.txt puis 3 pages à 1 s d'intervalle (${e.join(", ")} ms)`, envois.length === 4 && e.every((d) => d === 1000));
  }
  /**
   * Envois concurrents : horloge virtuelle ordonnancée. Les attentes sont des
   * minuteries réveillées une à une, dans l'ordre de leur échéance, une fois
   * toutes les tâches en cours arrêtées : temps exact, aucune gigue.
   */
  const ordonnance = () => {
    let t = 0;
    const minuteries = [];
    const envois = [];
    const client = creerClient({
      horloge: { maintenant: () => t, dormir: (ms) => new Promise((r) => minuteries.push({ c: t + ms, r })) },
      envoyer: async (url) => {
        envois.push({ hote: new URL(url).host, t });
        if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /", { status: 200 });
        return new Response("ok", { status: 200 });
      },
    });
    const executer = async (promesse) => {
      let fini = false;
      promesse.finally(() => (fini = true)).catch(() => {});
      while (!fini) {
        await new Promise((r) => setImmediate(r));
        if (!minuteries.length) continue;
        minuteries.sort((a, b) => a.c - b.c);
        const m = minuteries.shift();
        t = Math.max(t, m.c);
        m.r();
      }
      return promesse;
    };
    return { client, envois, executer };
  };
  {
    const { client, envois, executer } = ordonnance();
    await executer(Promise.all(["a", "b", "c", "d"].map((p) => client.requeter(`https://exemple.ma/${p}`))));
    const e = ecarts(envois, "exemple.ma");
    check(`même hôte, en parallèle : jamais deux envois à moins d'1 s (${e.join(", ")} ms)`, envois.length === 5 && e.every((d) => d >= 1000));
  }
  {
    const { client, envois, avancer } = virtuel();
    await client.requeter("https://lent.ma/0");
    for (const p of [1, 2, 3]) {
      avancer(2000); // délai propre à la source (THROTTLE_MS des extracteurs), plus long
      await client.requeter(`https://lent.ma/${p}`);
    }
    const e = ecarts(envois, "lent.ma");
    check(`délai plus long d'une source conservé, sans attente ajoutée (${e.join(", ")} ms)`, e.slice(1).every((d) => d === 2000));
  }
  {
    const { client, envois, executer } = ordonnance();
    await executer(Promise.all([
      client.requeter("https://un.ma/a"), client.requeter("https://deux.ma/a"),
      client.requeter("https://un.ma/b"), client.requeter("https://deux.ma/b"),
    ]));
    // Par hôte : robots.txt à 0, page a à 1 s, page b à 2 s — les deux hôtes en même temps.
    const temps = (h) => envois.filter((e) => e.hote === h).map((e) => e.t).join(",");
    check(`deux hôtes différents : aucun ne fait attendre l'autre (un.ma ${temps("un.ma")} ; deux.ma ${temps("deux.ma")} ms)`, envois.length === 6 && temps("un.ma") === "0,1000,2000" && temps("deux.ma") === "0,1000,2000");
  }
  {
    const { client, envois } = virtuel();
    await client.entetes("https://nav.ma/a");
    await client.entetes("https://nav.ma/b");
    await client.requeter("https://nav.ma/c");
    check("navigateur (discover-site) soumis au même délai", envois.length === 2 && envois[1].t - 0 >= 2000 && ecarts(envois, "nav.ma").every((d) => d >= 1000));
  }
}

console.log("web-bot-auth — tous les envois vers les enseignes passent par le client unique");
{
  // fetch direct admis : services internes uniquement (Supabase Storage, API Anthropic), jamais une enseigne.
  const ADMIS = new Set(["robots.mjs", "purger-images.mjs", "verifier-purge-storage.mjs", "extract-catalogue.mjs"]);
  const racine = join(ICI, "..");
  const fichiers = [
    ...readdirSync(racine).filter((f) => f.endsWith(".mjs")),
    ...readdirSync(join(racine, "_lib")).filter((f) => f.endsWith(".mjs")).map((f) => `_lib/${f}`),
  ];
  const fautifs = [];
  for (const f of fichiers) {
    const src = readFileSync(join(racine, f), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const nom = f.split("/").pop();
    if (/\bfetch\(|from "(undici|axios|got|node-fetch)"|require\("https?"\)|from "node:https?"/.test(src) && !ADMIS.has(nom)) fautifs.push(f);
    if (/from "playwright"/.test(src) && !/route\.continue\(\{ headers: await entetes\(/.test(src)) fautifs.push(`${f} (navigateur non signé)`);
  }
  check(`aucun autre émetteur HTTP (${fichiers.length} fichiers lus)${fautifs.length ? " : " + fautifs.join(", ") : ""}`, fautifs.length === 0);
  for (const f of ["extract-catalogue.mjs", "purger-images.mjs", "verifier-purge-storage.mjs"]) {
    const src = readFileSync(join(racine, f), "utf8");
    const cibles = [...src.matchAll(/fetch\(\s*([^,)]+)/g)].map((m) => m[1]);
    check(`${f} : fetch direct vers un service interne seulement`, cibles.every((c) => /anthropic|SUPABASE_URL|url\b/.test(c)));
  }
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
