// Route d'admin image-depuis-lien (lot BOT-1b) : client du robot, robots.txt,
// délai par site, arrêt au premier blocage. Aucun réseau : envois simulés, et
// hôtes en littéraux IP publics (la garde SSRF ne fait alors aucune requête DNS).
import { generateKeyPairSync } from "node:crypto";
import { BUDGET_CLIENT_MS, clientRobot } from "../src/app/api/v1/_lib/robot.js";
import { creerClient, USER_AGENT } from "@fidwastafid/robot";
import { MESSAGES, recupererImageDepuisLien } from "../src/app/api/v1/_lib/imageDepuisLien.js";
import { envoiPublic } from "../src/app/api/v1/_lib/ssrf.js";

let echecs = 0;
function check(nom: string, condition: boolean) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const SITE = "http://93.184.216.34";
const CDN = "http://93.184.216.35";
const LIEN = `${SITE}/produit/42`;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type Envoi = { url: string; ua: string | null; t: number };

/** Client du robot sur un réseau simulé ; `page` décide de la réponse à la page du lien. */
function reseau({ robots = "User-agent: *\nAllow: /", page }: { robots?: string; page: () => Response }) {
  let t = 0;
  const envois: Envoi[] = [];
  const client = creerClient({
    essaiSansSignature: true,
    budgetMs: BUDGET_CLIENT_MS,
    horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
    envoyer: async (url, init) => {
      envois.push({ url, ua: new Headers(init.headers).get("user-agent"), t });
      if (url.endsWith("/robots.txt")) return new Response(robots, { status: 200 });
      if (url === LIEN) return page();
      if (url === `${CDN}/i.png`) return new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });
      return new Response("", { status: 404 });
    },
  });
  const versSite = () => envois.filter((e) => e.url.startsWith(SITE) && !e.url.endsWith("/robots.txt"));
  return { client, envois, versSite };
}

const pageOg = () =>
  new Response(`<html><head><meta property="og:image" content="${CDN}/i.png"></head></html>`, {
    status: 200,
    headers: { "content-type": "text/html" },
  });

console.log("image-depuis-lien — robots.txt interdit");
{
  const r = reseau({ robots: "User-agent: *\nDisallow: /produit/", page: pageOg });
  const res = await recupererImageDepuisLien(LIEN, r.client);
  check("aucune requête vers la page", r.versSite().length === 0);
  check("erreur existante renvoyée", !res.ok && res.message === MESSAGES.page);
}

console.log("image-depuis-lien — blocage (403, 429, page de défi)");
for (const [nom, page] of [
  ["403", () => new Response("refusé", { status: 403 })],
  ["429", () => new Response("trop", { status: 429 })],
  ["503 avec Retry-After", () => new Response("", { status: 503, headers: { "retry-after": "30" } })],
  ["défi en 200 (en-tête cf-mitigated)", () => new Response("<html></html>", { status: 200, headers: { "cf-mitigated": "challenge" } })],
  ["défi en 200 (script de défi)", () => new Response('<script src="/cdn-cgi/challenge-platform/h/b/orchestrate"></script>', { status: 200 })],
] as const) {
  const r = reseau({ page });
  const res = await recupererImageDepuisLien(LIEN, r.client);
  check(`${nom} : erreur existante`, !res.ok && res.message === MESSAGES.page);
  check(`${nom} : une seule requête vers la page, aucune autre tentative`, r.versSite().length === 1 && !r.envois.some((e) => e.url.startsWith(CDN)));
}

console.log("image-depuis-lien — cas nominal");
{
  const r = reseau({ page: pageOg });
  const res = await recupererImageDepuisLien(LIEN, r.client);
  check("image récupérée", res.ok && res.image.equals(PNG));
  check(`chaque envoi sous le User-Agent du robot (${r.envois.length} envois)`, r.envois.length === 4 && r.envois.every((e) => e.ua === USER_AGENT));
  check("robots.txt du site et du CDN lus avant leurs requêtes", r.envois.map((e) => e.url).join() === [`${SITE}/robots.txt`, LIEN, `${CDN}/robots.txt`, `${CDN}/i.png`].join());
  const site = r.envois.filter((e) => e.url.startsWith(SITE));
  check("1 s au moins entre deux requêtes vers un même site", site[1]!.t - site[0]!.t >= 1000);
}

console.log("image-depuis-lien — signature avec la clé du site (64ᵉ amendement)");
{
  const envois: Headers[] = [];
  const fetchReel = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    envois.push(new Headers(init?.headers));
    return String(url).endsWith("/robots.txt") ? new Response("", { status: 404 }) : pageOg();
  }) as typeof fetch;
  try {
    const jour = 25 * 3_600_000; // instance neuve à chaque cas
    for (const [nom, cle] of [["absente", undefined], ["invalide", "{"]] as const) {
      if (cle === undefined) delete process.env.WEB_BOT_AUTH_PRIVATE_KEY;
      else process.env.WEB_BOT_AUTH_PRIVATE_KEY = cle;
      const res = await recupererImageDepuisLien(LIEN, clientRobot(Date.now() + (cle === undefined ? 1 : 2) * jour));
      check(`clé ${nom} : message existant, aucun envoi, robots.txt compris`, !res.ok && res.message === MESSAGES.page && envois.length === 0);
    }
    process.env.WEB_BOT_AUTH_PRIVATE_KEY = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
    await recupererImageDepuisLien(LIEN, clientRobot(Date.now() + 4 * jour));
    check(`clé présente : chaque envoi est signé (${envois.length} envois)`, envois.length >= 2 && envois.every((h) => h.has("signature") && h.has("signature-input") && h.get("user-agent") === USER_AGENT));
  } finally {
    globalThis.fetch = fetchReel;
    delete process.env.WEB_BOT_AUTH_PRIVATE_KEY;
  }
}

console.log("image-depuis-lien — envoi protégé (ssrf.ts)");
{
  const vus: { ua: string | null; redirect: RequestRedirect | undefined }[] = [];
  const fetchReel = globalThis.fetch;
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    vus.push({ ua: new Headers(init?.headers).get("user-agent"), redirect: init?.redirect });
    return new Response("", { status: 301, headers: { location: "http://127.0.0.1/" } });
  }) as typeof fetch;
  try {
    const res = await envoiPublic(`${SITE}/x`, { headers: { "User-Agent": "Mozilla/5.0" } });
    check("User-Agent du robot imposé, même si l'appelant en fournit un autre", vus[0]?.ua === USER_AGENT);
    check("redirection jamais suivie par l'envoi (le client relit robots.txt et la garde SSRF)", vus.length === 1 && vus[0]?.redirect === "manual" && res.status === 301);
  } finally {
    globalThis.fetch = fetchReel;
  }
  const rp = reseau({ page: pageOg });
  const prive = await recupererImageDepuisLien("http://127.0.0.1/p", rp.client);
  check("lien vers une IP privée : erreur existante, rien envoyé", !prive.ok && prive.message === MESSAGES.lienNonAutorise && rp.envois.length === 0);
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
