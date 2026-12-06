// ============================================================
// FIDWASTAFID — Audit P-GEN-0, phase 1 : sonde des sources de catalogues.
// Lecture seule, non branchée au pipeline.
//
// Pour chaque enseigne : robots.txt lu avant toute requête sur chaque hôte
// (chemin interdit jamais lu ; 401/403/429/5xx sur robots.txt = rien n'est lu
// sur cet hôte), robot déclaré, 2 s au moins entre deux requêtes, plafond de
// requêtes par enseigne. Un blocage est seulement décrit (statut, en-têtes,
// marqueurs de défi), jamais franchi : ni autre User-Agent, ni nouvel essai.
//
// Usage : node scripts/audit/pgen/sonder.mjs <enseignes.json> <sortie.json> [poste|runner]
// ============================================================

import { readFileSync, writeFileSync } from "node:fs";
import robotsParser from "../../../apps/pipeline/node_modules/robots-parser/index.js";

const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com)";
const DELAI_MS = 2000;
const MAX_PAR_ENSEIGNE = 18;
const MAX_LIENS = 4;

const [, , fichierEnseignes, sortie, lieu = "poste"] = process.argv;
const enseignes = JSON.parse(readFileSync(fichierEnseignes, "utf8"));

const MOTIF_CATALOGUE = /catalog|depliant|d%C3%A9pliant|dépliant|brochure|prospectus|flyer|promo|offres?-|bons-plans|\.pdf(\?|$)|issuu\.com|calameo\.com|publitas\.com|flipsnack\.com|yumpu\.com|heyzine\.com|flipbook|fliphtml5\.com|anyflip\.com/i;
const IMAGE = /\.(png|jpe?g|gif|svg|webp|ico|css|js)(\?|$)|\/media\/catalog\//i;
const VISIONNEUSES = /issuu\.com|calameo\.com|publitas\.com|flipsnack\.com|yumpu\.com|heyzine\.com|fliphtml5\.com|anyflip\.com|flipbook/i;
const DEFIS = [
  [/just a moment|cf-chl|challenge-platform|cf_chl_opt/i, "défi Cloudflare"],
  [/_Incapsula_Resource|incident id/i, "défi Imperva"],
  [/captcha-delivery|datadome/i, "défi DataDome"],
  [/sucuri website firewall/i, "pare-feu Sucuri"],
  [/access denied.*reference #|errors\.edgesuite\.net/is, "refus Akamai"],
  [/g-recaptcha|hcaptcha|captcha/i, "captcha"],
];

let dernier = 0;
const robots = new Map();

function pareFeu(h) {
  const server = (h.get("server") ?? "").toLowerCase();
  const cookies = h.get("set-cookie") ?? "";
  if (h.get("cf-ray") || server.includes("cloudflare") || /__cf_bm|cf_clearance/.test(cookies)) return "Cloudflare";
  if (h.get("x-akamai-transformed") || server.includes("akamai") || /ak_bmsc|bm_sz|_abck/.test(cookies)) return "Akamai";
  if (h.get("x-iinfo") || /incap_ses|visid_incap/.test(cookies)) return "Imperva";
  if (h.get("x-sucuri-id") || server.includes("sucuri")) return "Sucuri";
  if (/datadome/.test(cookies) || h.get("x-datadome")) return "DataDome";
  if (h.get("x-amz-cf-id")) return "CloudFront";
  if (server.includes("bunny")) return "BunnyCDN";
  if (h.get("x-vercel-id")) return "Vercel";
  if (h.get("x-served-by")?.includes("cache-")) return "Fastly";
  return server || null;
}

async function envoyer(compteur, url, methode = "GET") {
  if (compteur.n >= MAX_PAR_ENSEIGNE) throw new Error("plafond");
  const attente = dernier + DELAI_MS - Date.now();
  if (attente > 0) await new Promise((r) => setTimeout(r, attente));
  compteur.n++;
  dernier = Date.now();
  try {
    const res = await fetch(url, {
      method: methode,
      redirect: "manual",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/pdf,*/*" },
      signal: AbortSignal.timeout(30_000),
    });
    return res;
  } catch (err) {
    return { erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message ?? "erreur réseau") };
  }
}

async function refus(compteur, url) {
  const { origin } = new URL(url);
  if (!robots.has(origin)) {
    const res = await envoyer(compteur, `${origin}/robots.txt`);
    if (res.erreur) robots.set(origin, { statut: res.erreur, contenu: "" });
    else {
      const corps = await res.text();
      robots.set(origin, {
        statut: res.status, contenu: res.status === 200 ? corps : "", pareFeu: pareFeu(res.headers),
        cfMitigated: res.headers.get("cf-mitigated"), location: res.headers.get("location"),
        defi: res.status >= 400 ? (DEFIS.find(([m]) => m.test(corps.slice(0, 100_000)))?.[1] ?? null) : null,
        extrait: res.status >= 400 ? corps.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160) : null,
        sitemaps: res.status === 200 ? [...corps.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]) : [],
      });
    }
  }
  const r = robots.get(origin);
  if (typeof r.statut !== "number") return `robots.txt injoignable (${r.statut})`;
  if ([401, 403, 429].includes(r.statut) || r.statut >= 500) return `robots.txt HTTP ${r.statut}`;
  if (r.statut !== 200) return null;
  const p = robotsParser(`${origin}/robots.txt`, r.contenu);
  return p.isAllowed(url, USER_AGENT) ? null : "interdit par robots.txt";
}

function resumeRobots(origin) {
  const r = robots.get(origin);
  if (!r) return null;
  const nomme = /fidwastafid/i.test(r.contenu);
  const toutInterdit = r.statut === 200 && robotsParser(`${origin}/robots.txt`, r.contenu).isAllowed(`${origin}/`, USER_AGENT) === false;
  return { statut: r.statut, pareFeu: r.pareFeu ?? null, cfMitigated: r.cfMitigated ?? null, defi: r.defi ?? null, extrait: r.extrait ?? null, location: r.location ?? null, robotNomme: nomme, racineInterdite: toutInterdit, sitemaps: r.sitemaps ?? [] };
}

async function sonder(compteur, url) {
  const raison = await refus(compteur, url);
  if (raison) return { url, refus: raison };
  const res = await envoyer(compteur, url);
  if (res.erreur) return { url, erreur: res.erreur };
  const h = res.headers;
  const type = h.get("content-type") ?? "";
  const r = { url, statut: res.status, type, taille: Number(h.get("content-length")) || null, pareFeu: pareFeu(h), location: h.get("location") };
  if (type.includes("xml")) {
    const corps = await res.text();
    const locs = [...corps.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    r.nbLocs = locs.length;
    r.sousSitemaps = locs.filter((l) => /\.xml(\?|$)/i.test(l)).slice(0, 30);
    r.liens = locs.filter((l) => MOTIF_CATALOGUE.test(l) && !IMAGE.test(l)).slice(0, 40);
    return r;
  }
  if (type.includes("html") || res.status >= 400) {
    const corps = await res.text();
    r.defi = res.status >= 400 ? (DEFIS.find(([m]) => m.test(corps.slice(0, 200_000)))?.[1] ?? null) : null;
    r.cfMitigated = h.get("cf-mitigated");
    r.titre = corps.match(/<title[^>]*>([^<]{0,120})/i)?.[1]?.trim() ?? null;
    r.liens = [...new Set([...corps.matchAll(/(?:href|src|data-src|data-url)=["']([^"'#]+)["']/gi)].map((m) => {
      try { return new URL(m[1].replace(/&amp;/g, "&"), url).href; } catch { return null; }
    }).filter((l) => l && MOTIF_CATALOGUE.test(l) && !IMAGE.test(l)))].slice(0, 40);
    r.pdfDansPage = [...new Set([...corps.matchAll(/https?:\\?\/\\?\/[^"'\s<>]+?\.pdf/gi)].map((m) => m[0].replace(/\\\//g, "/")))].slice(0, 10);
    r.dates = [...new Set(corps.match(/\b(?:du|au|jusqu'au|valable)[^<]{0,40}?\d{1,2}[\/\-. ](?:\d{1,2}|janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)[^<]{0,12}/gi) ?? [])].slice(0, 6);
  } else {
    await res.body?.cancel();
  }
  return r;
}

const resultats = [];
for (const e of enseignes) {
  const compteur = { n: 0 };
  const sondes = [];
  const vus = new Set();
  const file = [...e.urls];
  const nUrls = e.urls.length;
  try {
    while (file.length) {
      const url = file.shift();
      if (vus.has(url)) continue;
      vus.add(url);
      const s = await sonder(compteur, url);
      sondes.push(s);
      if (s.location) file.unshift(new URL(s.location, url).href);
      if (s.sousSitemaps) for (const x of s.sousSitemaps.filter((x) => MOTIF_CATALOGUE.test(x) || /page|post/i.test(x)).slice(0, 2)) file.push(x);
      // Liens de catalogue d'une page de l'enseigne : suivis (dans la limite).
      const suivre = [...(s.pdfDansPage ?? []), ...(s.liens ?? [])].filter((l) => !vus.has(l));
      for (const l of suivre) if (sondes.length + file.length < MAX_LIENS + nUrls) file.push(l);
    }
  } catch (err) {
    if (err.message !== "plafond") throw err;
    sondes.push({ plafond: MAX_PAR_ENSEIGNE });
  }
  const origines = [...new Set(sondes.filter((s) => s.url).map((s) => new URL(s.url).origin))];
  resultats.push({
    enseigne: e.enseigne, lieu, requetes: compteur.n,
    robots: Object.fromEntries(origines.map((o) => [o, resumeRobots(o)])),
    visionneuses: [...new Set(sondes.flatMap((s) => s.liens ?? []).filter((l) => VISIONNEUSES.test(l)))],
    sondes,
  });
  console.log(`${e.enseigne} : ${compteur.n} requêtes, ${sondes.map((s) => s.statut ?? s.refus ?? s.erreur ?? "plafond").join(" ")}`);
}
writeFileSync(sortie, JSON.stringify(resultats, null, 1));
