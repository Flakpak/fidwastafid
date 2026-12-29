// REPRISE-1 (76ᵉ amendement) : seconde tentative d'un robots.txt sans réponse, cause de chaque refus, King Jouet par
// tranches, source arrêtée sans fiche. Aucun réseau : réponses simulées, horloge simulée (sauf la lecture lente).
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { getDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ATTENTE_ROBOTS_MS, creerBudgetTemps, creerClient, DELAI_PAR_ADRESSE_MS } from "@fidwastafid/robot";
import { classerCause, lireCorps, masquerIp, OCTETS_MAX, texteVisible } from "@fidwastafid/robot/refus";
import { dernierePageAnnoncee, pagesDuJour, SOURCES_SRC8 } from "@fidwastafid/ingestion/lib/sourcesSrc8.mjs";
import { analyserIncidents, evaluerSources, messageFinRun } from "../_lib/messageFinRun.mjs";
import { creerOuvreur, evaluer, lignesNonLues, ouvrir, verifierDeal } from "../_lib/verifierDisparus.mjs";
import { lireIncidents, plafondAttentesRobots } from "../robots.mjs";
import { arreteeSansFiche, collecter, motifSansFiche, suitesDuJour } from "../scraper-src5.mjs";
import { collecterDecathlon } from "../scraper-decathlon.mjs";
import { SOURCES_SRC5 } from "@fidwastafid/ingestion/lib/sourcesSrc5.mjs";

let echecs = 0;
function check(nom, condition, detail = "") {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition ? "" : ` ${detail}`}`);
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
const H = "https://exemple.ma";
const MINUTE = 60_000;
const timeout = () => Object.assign(new Error("délai"), { name: "TimeoutError" });
const panne = (code) => Object.assign(new TypeError("fetch failed"), { cause: { code } });

/** Faux réseau : `suite[url]` = réponses successives (la dernière se répète) : Error, [statut, corps, en-têtes] ou fonction. */
function reseau(suite, options = {}) {
  const envois = [];
  const h = options.temps ?? { t: 1_000_000 };
  const client = creerClient({
    essaiSansSignature: true,
    delaiMinMs: 0,
    horloge: { maintenant: () => h.t, dormir: async (ms) => void (h.t += ms) },
    ...options,
    envoyer: async (url) => {
      envois.push({ url, t: h.t });
      const s = suite[url];
      const p = Array.isArray(s?.[0]) || s?.[0] instanceof Error || typeof s?.[0] === "function" ? (s.length > 1 ? s.shift() : s[0]) : s;
      if (p instanceof Error) throw p;
      if (typeof p === "function") return p();
      const [status, corps = "", headers = {}] = p ?? [200, "corps"];
      return new Response(corps, { status, headers });
    },
  });
  return { client, envois, h };
}
const R = `${H}/robots.txt`;

console.log("Délai par adresse");
// Effet réel sur fetch, adresses lentes ou muettes : apps/pipeline/tests/adresses-lentes.essai.mjs (conteneur, aucun site).
check("2 500 ms par adresse, posés au chargement du client du robot", DELAI_PAR_ADRESSE_MS === 2500 && getDefaultAutoSelectFamilyAttemptTimeout() === 2500);

console.log("C — seconde tentative");
for (const [nom, erreur, cause] of [["délai dépassé", timeout, "délai dépassé"], ["ETIMEDOUT", () => panne("ETIMEDOUT"), "ETIMEDOUT"], ["connexion trop longue", () => panne("UND_ERR_CONNECT_TIMEOUT"), "UND_ERR_CONNECT_TIMEOUT"]]) {
  const bon = reseau({ [R]: [erreur(), [200, "User-agent: *\nDisallow: /prive"]] });
  const res = await bon.client.requeter(`${H}/a`);
  const robots = bon.envois.filter((e) => e.url === R);
  check(`${nom} puis bonne réponse : la page est lue`, res.status === 200 && robots.length === 2);
  check(`${nom} : deux minutes au moins entre les deux`, robots[1].t - robots[0].t >= 2 * MINUTE && ATTENTE_ROBOTS_MS === 2 * MINUTE);
  check(`${nom} : aucun incident, les règles lues s'appliquent`, bon.client.incidents.length === 0 && (await leve(() => bon.client.requeter(`${H}/prive`))) !== null);

  const non = reseau({ [R]: [erreur()] });
  const err = await leve(() => non.client.requeter(`${H}/a`));
  await leve(() => non.client.requeter(`${H}/b`));
  check(`${nom} deux fois : injoignable, deux requêtes et pas une de plus`, err?.abandon === true && non.envois.length === 2);
  check(`${nom} deux fois : dit « injoignable deux fois »`, non.client.incidents.length === 1 && non.client.incidents[0].detail === `${R} (${cause}, injoignable deux fois, cause inconnue)`, JSON.stringify(non.client.incidents));
}
for (const [nom, rep] of [["certificat expiré", panne("CERT_HAS_EXPIRED")], ["DNS", panne("ENOTFOUND")], ["connexion refusée", panne("ECONNREFUSED")], ["401", [401]], ["403", [403]], ["451", [451]], ["500", [500]], ["défi", [200, "", { "cf-mitigated": "challenge" }]]]) {
  const r = reseau({ [R]: [rep] });
  const err = await leve(() => r.client.requeter(`${H}/a`));
  check(`${nom} : jamais réessayé`, err !== null && r.envois.length === 1 && r.client.attenteRobotsMs() === 0);
}
{
  const r = reseau({ [`${H}/a`]: [timeout()] });
  await leve(() => r.client.requeter(`${H}/a`));
  check("page sans réponse : jamais réessayée, seul le robots.txt l'est", r.envois.filter((e) => e.url === `${H}/a`).length === 1);
  const puis403 = reseau({ [R]: [timeout(), [403, "You have been blocked"]] });
  await leve(() => puis403.client.requeter(`${H}/a`));
  check("sans réponse puis 403 : arrêt, cause du 403 gardée", puis403.envois.length === 2 && puis403.client.constats[0].cause === "règle du site");
  const quota = reseau({ [R]: [[429, "", { "retry-after": "5" }], [200, ""]] });
  await quota.client.requeter(`${H}/a`);
  check("429 : règle inchangée (Retry-After respecté, aucun constat si le site répond ensuite)", quota.envois[1].t - quota.envois[0].t === 5000 && quota.client.constats.length === 0);
}
{
  const sites = Array.from({ length: 6 }, (_, i) => `https://site${i}.ma`);
  const muets = Object.fromEntries(sites.map((s) => [`${s}/robots.txt`, [timeout()]]));
  const dossier = mkdtempSync(join(tmpdir(), "reprise-"));
  const temps = { t: 0 };
  // Un client par source, comme les étapes d'un job : le plafond est commun, par le dossier du run.
  const n = [];
  for (const s of sites) {
    const r = reseau(muets, { temps, dossier, job: "pipeline" });
    await leve(() => r.client.requeter(`${s}/a`));
    n.push(r.envois.length);
  }
  check("plafond : 10 minutes par job, cinq sites repris, le sixième ne l'est pas", temps.t === 10 * MINUTE && n.join() === "2,2,2,2,2,1", `${temps.t} ${n}`);
  check("plafond : le sixième site dit pourquoi", /attentes du job épuisées, cause inconnue\)$/.test(lireIncidents(dossier).at(-1).detail));
  const autre = reseau(muets, { temps, dossier: mkdtempSync(join(tmpdir(), "reprise-")), dossierHotes: dossier, job: "skechers", plafondAttentesRobotsMs: 2 * MINUTE });
  await leve(() => autre.client.requeter(`${sites[0]}/a`));
  await leve(() => autre.client.requeter(`${sites[1]}/a`));
  check("plafond : compté à part pour un autre job, et réductible", autre.envois.length === 3 && temps.t === 12 * MINUTE);
  rmSync(dossier, { recursive: true, force: true });
  check("réglage du workflow : réduit, jamais augmenté", plafondAttentesRobots({}) === 10 * MINUTE && plafondAttentesRobots({ ATTENTES_ROBOTS_MAX_MIN: "4" }) === 4 * MINUTE && plafondAttentesRobots({ ATTENTES_ROBOTS_MAX_MIN: "99" }) === 10 * MINUTE && plafondAttentesRobots({ ATTENTES_ROBOTS_MAX_MIN: "x" }) === 10 * MINUTE);
}
{
  let t = 0;
  let attente = 0;
  const b = creerBudgetTemps({ budgetMs: MINUTE, maintenant: () => t, horsBudget: () => attente });
  t = 2 * MINUTE;
  attente = 2 * MINUTE;
  check("les deux minutes ne mangent pas le budget de la source", !b.epuise() && ((t += MINUTE), b.epuise()));
}
{
  // Signature : la seconde tentative est un nouvel envoi, signé de nouveau.
  const { generateKeyPairSync } = await import("node:crypto");
  const cle = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
  const signatures = [];
  let t = 1_800_000_000_000;
  const client = creerClient({
    cleSignature: cle,
    maintenant: () => t,
    delaiMinMs: 0,
    horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
    envoyer: async (url, o) => {
      signatures.push(new Headers(o.headers).get("signature-input"));
      if (signatures.length === 1) throw timeout();
      return new Response("", { status: 200 });
    },
  });
  await client.requeter(`${H}/a`);
  const cree = (s) => Number(/created=(\d+)/.exec(s)?.[1]);
  check("seconde tentative signée de nouveau, avec sa propre date", signatures.length === 3 && cree(signatures[1]) - cree(signatures[0]) === 120, signatures.join(" | "));
}

console.log("D — cause de chaque refus");
const page = (t, x = "") => `<html><head><title>${t}</title><style>.a{}</style></head><body><script>var x="secret"</script>${x}</body></html>`;
const refusPages = [
  ["403 région", [403, page("Accès refusé", "<p>This service is not available in your country.</p>")], "pays"],
  ["403 erreur 1009", [403, page("Access denied", "Error 1009 Ray ID: 1")], "pays"],
  ["403 erreur 1005", [403, page("Access denied", "<span>Error</span> <span>1005</span>")], "réseau de l'hébergeur"],
  ["403 erreur 1006", [403, page("Access denied", "Error code 1006")], "adresse IP"],
  ["403 erreur 1010", [403, page("Access denied", "Error 1010")], "signature technique"],
  ["403 blocked", [403, page("Attention", "<h1>Sorry, you have been blocked</h1>")], "règle du site"],
  ["403 erreur 1020", [403, page("Access denied", "Error 1020")], "règle du site"],
  ["défi", [403, page("Just a moment..."), { "cf-mitigated": "challenge" }], "contrôle anti-robot"],
  ["401", [401, "login"], "accès protégé"],
  ["403 muet", [403, ""], "cause inconnue"],
  ["403 menu « Région »", [403, page("Refus", "Région Contact. Interdit.")], "cause inconnue"],
  ["404", [404, page("Introuvable")], "page déplacée ou supprimée"],
  ["451", [451, page("Indisponible")], "cause inconnue"],
  ["500", [500, page("Erreur")], "cause inconnue"],
];
for (const [nom, rep, cause] of refusPages) {
  const r = reseau({ [R]: [404], [`${H}/p`]: [[rep[0], rep[1], { "cf-ray": "8f1-CDG", server: "cloudflare", "set-cookie": "s=1", ...rep[2] }]] });
  const err = await leve(() => r.client.requeter(`${H}/p`));
  const [c] = r.client.constats;
  check(`${nom} → ${cause}, sans requête de plus`, r.client.constats.length === 1 && c.cause === cause && r.envois.length === 2, JSON.stringify(c));
  check(`${nom} : arrêt du site inchangé`, [401, 403].includes(rep[0]) ? err !== null && c.arret === true : err === null && c.arret === false);
  check(`${nom} : code, cf-ray, en-têtes utiles seulement`, c.resume === `HTTP ${rep[0]}, ${cause}, cf-ray 8f1-CDG` && !JSON.stringify(c).includes("s=1") && !JSON.stringify(c).includes("secret"));
}
{
  const url = `${H}/p?jeton=abc`;
  const r = reseau({ [R]: [404], [url]: [[500, "x"]] });
  const res = await r.client.requeter(url);
  check("adresse gardée sans ses paramètres", r.client.constats[0].adresse === `${H}/p` && r.client.constats[0].nature === "page");
  check("la réponse reste lisible par l'appelant", res.status === 500 && (await res.text()) === "x");
  const attendu = reseau({ [R]: [404], [`${H}/f`]: [[404, "x"]] });
  await attendu.client.requeter(`${H}/f`, { attendus: [404, 410] });
  check("fiche disparue (404 attendu) : aucun constat", attendu.client.constats.length === 0);
  check("429 et 1015 → trop de demandes", classerCause({ statut: 429 }) === "trop de demandes" && classerCause({ statut: 403, texte: "Error 1015" }) === "trop de demandes");
  const robots = reseau({ [R]: [[403, "Error 1009"]] });
  await leve(() => robots.client.requeter(`${H}/a`));
  check("refus du robots.txt : dit « robots.txt »", robots.client.constats[0].nature === "robots.txt" && robots.client.constats[0].cause === "pays");
  const long = reseau({ [R]: [404], [`${H}/l`]: [[429, "Error 1015", { "retry-after": "99999" }]] });
  const err = await leve(() => long.client.requeter(`${H}/l`));
  check("429 à l'attente trop longue : arrêt, cause gardée", err !== null && long.client.constats.length === 1 && long.client.constats[0].arret === true && long.envois.length === 2);
}
{
  let lus = 0;
  const enorme = () => new Response(new ReadableStream({ pull: (c) => (lus++, c.enqueue(new Uint8Array(16 * 1024).fill(97))) }), { status: 403 });
  const r = reseau({ [R]: [404], [`${H}/p`]: [enorme] });
  const err = await leve(() => r.client.requeter(`${H}/p`));
  check("page énorme : 64 Ko lus au plus, 1 000 caractères gardés, arrêt fait", err !== null && lus <= 6 && r.client.constats[0].texte.length <= 1000 && OCTETS_MAX === 65_536, String(lus));
  const lente = () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("Error 1009 . fin")) }), { status: 403 });
  const l = reseau({ [R]: [404], [`${H}/p`]: [lente] }, { limitesRefus: { delaiMs: 200 } });
  const debut = Date.now();
  const e2 = await leve(() => l.client.requeter(`${H}/p`));
  check("page sans fin : abandonnée au délai, ce qui est lu sert, arrêt fait", e2 !== null && Date.now() - debut < 5000 && l.client.constats[0].cause === "pays");
  const casse = () => new Response(new ReadableStream({ start: (c) => c.error(new Error("coupé")) }), { status: 403 });
  const k = reseau({ [R]: [404], [`${H}/p`]: [casse] });
  check("lecture en échec : l'arrêt ne change pas", (await leve(() => k.client.requeter(`${H}/p`)))?.abandon === true && k.client.constats[0].cause === "cause inconnue");
  check("corps coupé signalé", (await lireCorps(new Response("abcdef"), { octetsMax: 3 })).coupee === true);
}
{
  const ips = ["203.0.113.7", "2001:db8:85a3::8a2e:370:7334", "2001:0db8:85a3:0000:0000:8a2e:0370:7334", "::1", "ec2-203-0-113-7.compute"];
  for (const ip of ips) check(`IP masquée : ${ip}`, masquerIp(`Votre adresse ${ip} est bloquée`).includes("[ip]") && !/203.0.113.7|8a2e|::1/.test(masquerIp(ip)));
  check("IP coupée par une balise, dans le titre, en entité : masquée", !/113|203/.test(JSON.stringify(texteVisible("<title>203.0.113.7</title>IP <b>203.0</b>.113.7 et 203&#46;0&#46;113&#46;7"))));
  check("corps coupé au milieu d'une adresse : la moitié n'est pas gardée", !texteVisible("Votre adresse 203.0.11", { coupee: true }).texte.includes("203"));
  check("heure et prix intacts", masquerIp("à 05:16:42, 1.299,00 DH") === "à 05:16:42, 1.299,00 DH");
}

console.log("D — Discord");
{
  const dossier = mkdtempSync(join(tmpdir(), "reprise-"));
  const temps = { t: 0 };
  const pages = {
    "https://www.inwi.ma/robots.txt": [[403, "Error 1009", { "cf-ray": "8f1-CDG" }]],
    "https://kiabi.ma/robots.txt": [timeout(), [200, ""]],
    "https://ab-maroc.com/robots.txt": [panne("ETIMEDOUT")],
    "https://photos.example/robots.txt": [[403, "you have been blocked"]],
  };
  const r = reseau(pages, { temps, dossier, job: "pipeline" });
  for (const u of Object.keys(pages)) await leve(() => r.client.requeter(u.replace("robots.txt", "a")));
  const { appendFileSync } = await import("node:fs");
  appendFileSync(join(dossier, "fidwastafid-robots", "incidents.jsonl"), JSON.stringify({ type: "degradee", source: "king-jouet", detail: "arrêtée avant d'avoir lu une seule fiche, 386 candidate(s) non lue(s)" }) + "\n");
  const incidents = analyserIncidents(lireIncidents(dossier));
  rmSync(dossier, { recursive: true, force: true });
  const attendues = ["inwi", "kiabi", "ab-maroc", "king-jouet"];
  const lignes = [{ source: "kiabi", cause: "ok", inseres: 2 }, { source: "king-jouet", cause: "rien_retenu", inseres: 0, interrompu: false }];
  const sources = evaluerSources({ attendues, lignes, incidents });
  const m = messageFinRun({ sources, incidents });
  console.log(m.split("\n").map((l) => `      ${l}`).join("\n"));
  const ligne = (s) => m.split("\n").filter((l) => l.startsWith(`• ${s} :`));
  check("refus : une ligne, avec le code, la cause et le cf-ray", ligne("inwi").length === 1 && ligne("inwi")[0].includes("HTTP 403, pays, cf-ray 8f1-CDG"));
  check("seconde tentative réussie : dite, source ok", sources[1].statut === "ok" && ligne("kiabi")[0].includes("répondu à la seconde tentative"));
  check("deux fois sans réponse : dit, cause inconnue", ligne("ab-maroc")[0].includes("injoignable deux fois, cause inconnue"));
  check("aucune fiche lue : dégradée, jamais comptée comme réussie", sources[3].statut === "degrade" && ligne("king-jouet")[0].includes("dégradée") && m.includes(": 1/4 sources collectées"));
  check("site de photos arrêté : cause dite aussi", m.includes("photos.example (HTTP 403, règle du site)"));
  check("mêmes incidents le lendemain : même ligne, répétée", messageFinRun({ sources: evaluerSources({ attendues, lignes, incidents }), incidents }) === m);
}

console.log("C4 — offres en ligne d'un site injoignable");
{
  const deal = { id: 1, source: "kiabi", lien: `${H}/products/x`, titre: "x", prix_promo: 100, categorie: null, age: 30 };
  for (const [nom, suite] of [["robots.txt sans réponse deux fois", [timeout()]], ["certificat expiré", [panne("CERT_HAS_EXPIRED")]], ["refus 403", [[403, "Error 1009"]]], ["refus 451", [[451]]], ["défi", [[200, "", { "cf-mitigated": "challenge" }]]], ["défi en 500", [[500, "", { "cf-mitigated": "challenge" }]]], ["429 répété", [[429]]], ["503 répété", [[503]]]]) {
    const r = reseau({ [R]: suite });
    const v = await verifierDeal(deal, (u) => ouvrir(u, r.client.requeter));
    check(`${nom} : rien n'est retiré, même après 30 jours`, v.decision === "inconclusif", JSON.stringify(v));
  }
  // Vrai domaine de la source, sinon la page est jugée « hors du site » avant l'API. Aucun réseau : réponses simulées.
  const LIEN = "https://kiabi.ma/products/x";
  const vues = [];
  const decider = async (suite, age) => {
    const r = reseau({ "https://kiabi.ma/robots.txt": [404], [LIEN]: [[200, "<html></html>"]], ...suite });
    const v = await verifierDeal({ ...deal, lien: LIEN, age }, (u) => ouvrir(u, r.client.requeter));
    vues.push(...r.envois.map((e) => e.url));
    return v;
  };
  const API = `${LIEN}.js`;
  for (const [nom, rep] of [["délai dépassé", timeout()], ["ETIMEDOUT", panne("ETIMEDOUT")], ["DNS", panne("ENOTFOUND")], ["refus 451", [451, "x"]], ["refus 403", [403, "x"]]]) {
    check(`page, ${nom} à 30 jours : gardée`, (await decider({ [LIEN]: [rep] }, 30)).decision === "inconclusif");
    check(`API, ${nom} à 30 jours : gardée`, (await decider({ [API]: [rep] }, 30)).decision === "inconclusif");
  }
  check("page en 500 à 22 jours : retirée comme aujourd'hui", (await decider({ [LIEN]: [[500, "x"]] }, 22)).decision === "non_revu_21j");
  check("robots.txt en 500 à 22 jours : retirée comme aujourd'hui", (await decider({ "https://kiabi.ma/robots.txt": [[500, "x"]] }, 22)).decision === "non_revu_21j");
  check("API en 500 à 22 jours : retirée comme aujourd'hui", (await decider({ [API]: [[500, "x"]] }, 22)).decision === "non_revu_21j");
  check("page en 500 à 20 jours : gardée comme aujourd'hui", (await decider({ [LIEN]: [[500, "x"]] }, 20)).decision === "inconclusif");
  const coupee = () => new Response(new ReadableStream({ start: (c) => c.error(timeout()) }), { status: 200 });
  check("page qui répond puis se coupe : pas « injoignable », limite de 21 jours", (await decider({ [LIEN]: [coupee] }, 22)).decision === "non_revu_21j");
  check("l'API a vraiment été demandée", vues.filter((u) => u === API).length === 6, String(vues.filter((u) => u === API).length));
  check("404 : toujours retirée", (await decider({ [LIEN]: [[404]] }, 22)).decision === "disparu_enseigne");

  console.log("Alerte des 21 jours");
  const JOUR = 86_400_000;
  const vu = Date.parse("2026-12-01T05:40:00Z"); // dernière lecture
  /** Message du jour `n`, à l'heure donnée ; `rep` : ce que répond le site ; `relu` : date de l'offre revue la plus récente. */
  const alerteJour = async (n, { rep = timeout(), relu = vu, heure = 0, actifs = 40 } = {}) => {
    const maintenant = vu + n * JOUR + heure;
    const candidats = [0, 1, 2].map((i) => ({ ...deal, id: i, lien: `${H}/products/p${i}`, age: (maintenant - relu) / JOUR + i }));
    const r = reseau({ [R]: [404], ...Object.fromEntries(candidats.map((d) => [d.lien, [rep]])) });
    const sel = { candidats, actifs: new Map([["kiabi", actifs]]), temoins: new Map() };
    const { verifications } = await evaluer(sel, { ouvrirUrl: creerOuvreur({ envoyer: r.client.requeter, pause: async () => {} }) });
    return { lignes: lignesNonLues({ ...sel, verifications }, maintenant), verifications };
  };
  const j21 = await alerteJour(21);
  check("21ᵉ jour : une seule ligne pour l'enseigne, texte exact", j21.lignes.length === 1 && j21.lignes[0] === "⏳ kiabi : site non lu depuis 21 jours, 40 offres gardées en ligne. Garder ou retirer ?", j21.lignes.join());
  const muets = [];
  for (const n of [4, 20, 22, 23, 27, 29]) muets.push(...(await alerteJour(n)).lignes);
  check("ni avant, ni le lendemain, ni entre deux rappels", muets.length === 0, muets.join());
  check("lendemain, collecte dix minutes plus tôt : pas de répétition", (await alerteJour(22, { heure: -10 * MINUTE })).lignes.length === 0);
  check("rappel à 28 jours, puis à 35", (await alerteJour(28)).lignes[0]?.includes("28 jours") && (await alerteJour(35)).lignes[0]?.includes("35 jours"));
  check("offres gardées ces jours-là", j21.verifications.every((v) => v.decision === "inconclusif"));
  check("site relu entre-temps : compteur remis à zéro", (await alerteJour(21, { relu: vu + 10 * JOUR })).lignes.length === 0 && (await alerteJour(31, { relu: vu + 10 * JOUR })).lignes[0]?.includes("21 jours"));
  check("site qui refuse : signalé aussi", (await alerteJour(21, { rep: [403, "x"] })).lignes.length === 1);
  check("site qui répond (500) : pas d'alerte, règle des 21 jours", (await alerteJour(21, { rep: [500, "x"] })).lignes.length === 0);
  check("une seule offre : accord au singulier", (await alerteJour(21, { actifs: 1 })).lignes[0]?.includes("offre") === true);
  // Date de fin : une offre passée n'est jamais candidate, et son expiration ne dépend d'aucune lecture du site.
  const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const lireSource = (f) => readFileSync(join(racine, f), "utf8");
  check("date de fin passée : hors de la vérification, donc hors de la protection", /d\.date_fin is null or d\.date_fin >= public\.jour_maroc\(\)/.test(lireSource("packages/ingestion/lib/verificationsBase.mjs")));
}

console.log("F — King Jouet");
const KJ = SOURCES_SRC8["king-jouet"];
const [LISTE] = KJ.entrees;
const FICHE_EPUISEE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "src8", "king-jouet-fiche.html"), "utf8").replace(" instock", " outofstock");
const carte = (n) =>
  `<li class="product instock product_cat-jeux"><a href="https://king-jouet.ma/categories/categorie/jeux-de-societe/jeu-numero-${n}/" class="product-images"><img src="https://king-jouet.ma/wp-content/uploads/${n}.png"></a><h3 class="product-title">Jeu numero ${n}</h3><span class="price"><del><span class="amount"><bdi>200.00&nbsp;MAD</bdi></span></del> <ins><span class="amount"><bdi>100.00&nbsp;MAD</bdi></span></ins></span></li>`;
const pagination = (total) => `<ul class="page-numbers"><li><span class="page-numbers current">1</span></li><li><a class="page-numbers" href="${LISTE}page/2/">2</a></li><li><a class="page-numbers" href="${LISTE}page/${total}/">${total}</a></li><li><a class="next page-numbers" href="${LISTE}page/2/">→</a></li></ul>`;
/** Site simulé : `total` pages annoncées, `reelles` servies, `ms` par page. */
async function lireKJ({ total = 71, reelles = total, jour = 0, ms = 0, panneFiche = false, sansNumeros = false }) {
  let t = 0;
  const pages = [];
  let fiches = 0;
  const journal = [];
  const etat = await collecter("king-jouet", KJ, {
    jour,
    budget: creerBudgetTemps({ budgetMs: KJ.budgetMs, maintenant: () => t }),
    journaliser: (l) => journal.push(l),
    lire: async (u) => {
      t += ms;
      if (u.startsWith(LISTE)) {
        const n = Number(/page\/(\d+)/.exec(u)?.[1] ?? 1);
        if (n > reelles) throw Object.assign(new Error(`HTTP 404 sur ${u}`), { statut: 404 });
        pages.push(n);
        return `<ul class="products">${Array.from({ length: 12 }, (_, i) => carte(n * 100 + i)).join("")}</ul>${n > 1 ? "" : sansNumeros ? `<a class="next page-numbers" href="${LISTE}page/2/">→</a>` : pagination(total)}`;
      }
      fiches++;
      if (panneFiche) throw new Error("HTTP 500");
      return FICHE_EPUISEE;
    },
  });
  return { etat, pages, fiches: fiches, journal, t };
}
const suiteDe = (a, b) => [1, ...Array.from({ length: b - a + 1 }, (_, i) => a + i)].join();
{
  const j1 = await lireKJ({ jour: 0 });
  check("jour 1 : page 1, puis 2 à 18", j1.pages.join() === suiteDe(2, 18), j1.pages.join());
  const j2 = await lireKJ({ jour: 1 });
  check("jour 2 : page 1, puis 19 à 35", j2.pages.join() === suiteDe(19, 35), j2.pages.join());
  const j5 = await lireKJ({ jour: 4 });
  check("dernière tranche : pages 70 et 71, sans alerte", j5.pages.join() === "1,70,71" && !j5.etat.interrompu && !j5.journal.some((l) => l.includes("::warning::page")));
  const vues = new Set([j1, j2, await lireKJ({ jour: 2 }), await lireKJ({ jour: 3 }), j5].flatMap((x) => x.pages));
  check("71 pages couvertes en 5 jours", vues.size === 71);
  check("aucune expiration par absence", [j1, j2, j5].every((x) => x.etat.plafond === true));
  const courte = await lireKJ({ jour: 3, reelles: 60 });
  check("liste devenue plus courte : fin de tranche, ni échec ni alerte, fiches lues", courte.pages.join() === suiteDe(53, 60) && !courte.etat.interrompu && !courte.etat.partiel && courte.fiches > 0 && !courte.journal.some((l) => l.includes("::warning::page")));
  check("tranche entière au-delà de la fin : pareil", await lireKJ({ jour: 4, reelles: 40 }).then((x) => x.pages.join() === "1" && !x.etat.interrompu && x.fiches > 0));
  const muette = await lireKJ({ sansNumeros: true });
  check("nombre de pages illisible : jamais supposé, signalé", muette.etat.interrompu === true && muette.pages.join() === "1" && muette.journal.some((l) => l.includes("nombre de pages inconnu")));
  check("total lu dans la page, pas dans le code", dernierePageAnnoncee(pagination(23), LISTE) === 23 && dernierePageAnnoncee("", LISTE) === 1 && !/\b71\b/.test(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "scraper-src5.mjs"), "utf8")));
  check("tranches : couvrent 2 à N une seule fois", [1, 2, 18, 19, 71, 86].every((total) => { const { tranches } = pagesDuJour({ total, parJour: 17, jour: 0 }); const p = Array.from({ length: tranches }, (_, jour) => pagesDuJour({ total, parJour: 17, jour }).pages).flat(); return p.length === total - 1 && new Set(p).size === p.length && tranches <= 5; }));
}
{
  const lent = await lireKJ({ ms: 12_600 });
  check("rythme du 29/12 (12,6 s par page) : 18 pages lues, puis des fiches, sous 15 minutes", lent.pages.length === 18 && lent.fiches >= 30 && lent.t <= 15 * MINUTE + 12_600, `${lent.pages.length} ${lent.fiches} ${lent.t}`);
  const tresLent = await lireKJ({ ms: 40_000 });
  check("budget de la liste épuisé à 6 minutes, fiches quand même lues", tresLent.pages.length === 9 && tresLent.fiches > 0 && tresLent.etat.partiel === true && !arreteeSansFiche(tresLent.etat), `${tresLent.pages.length} ${tresLent.fiches}`);
  check("le journal donne le vrai motif", /6 minutes prévues pour la liste/.test(tresLent.etat.motifPartiel) && KJ.budgetMs === 15 * MINUTE && KJ.budgetListeMs === 6 * MINUTE);
  const bloquee = await lireKJ({ panneFiche: true });
  check("première fiche en panne : arrêtée sans fiche, donc dégradée", arreteeSansFiche(bloquee.etat) && /^arrêtée avant d'avoir lu une seule fiche, \d+ candidate/.test(motifSansFiche(bloquee.etat)));
  check("rien à lire, ou lecture finie : jamais dégradée à tort", !arreteeSansFiche({ fiches: null, partiel: true }) && !arreteeSansFiche({ partiel: true, interrompu: false, fiches: { enStock: 0, epuisees: 0, disparues: 0, prixDifferent: 0, illisibles: 0, sansRemise: 0, lues: 0, nonLues: 0 } }));
  const memeTranche = await Promise.all([0, 5].map((jour) => lireKJ({ jour, ms: 12_600 })));
  check("même tranche de liste cinq jours plus tard : pages identiques", memeTranche[0].pages.join() === memeTranche[1].pages.join() && memeTranche[1].etat.jourFiches === 1);
}

console.log("Pages ajoutées par OFFRES-1 : mêmes règles");
{
  const cfg = SOURCES_SRC5["yves-rocher"];
  const YR = "https://www.yves-rocher.ma";
  const carte = (id) => `<div class="prod-tile"><meta itemprop="url" content="${YR}/p-${id}"><span itemprop="name">Produit ${id}</span></div>`;
  const pages = `<div class="result-list-products-pagination">${[2, 3].map((n) => `<a href="/promotion_gd/page/${n}/x">${n}</a>`).join("")}</div>`;
  /** Un jeudi (jour 0 : pas de plan du site). `suite` remplace la réponse de certaines adresses. */
  const lireYR = async (suite, options) => {
    const defaut = Object.fromEntries(cfg.entrees.map((u, i) => [u, [200, carte(i) + (u.endsWith("/promotion_gd") ? pages : "")]]));
    const suivantes = Object.fromEntries([2, 3].map((n) => [`${YR}/promotion_gd/page/${n}/x`, [200, carte(100 + n)]]));
    const r = reseau({ [`${YR}/robots.txt`]: [404], ...defaut, ...suivantes, ...suite }, options);
    const lire = async (url, accept, attendus) => {
      const res = await r.client.requeter(url, { headers: { Accept: accept }, attendus });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} sur ${url}`), { statut: res.status });
      return res.text();
    };
    const journal = [];
    const budget = creerBudgetTemps({ maintenant: () => r.h.t, horsBudget: r.client.attenteRobotsMs });
    const etat = await collecter("yves-rocher", cfg, { lire, budget, jour: 0, journaliser: (l) => journal.push(l) });
    return { ...r, etat, journal, budget, lues: r.envois.filter((e) => !e.url.endsWith("/robots.txt")).map((e) => e.url) };
  };
  const normal = await lireYR({});
  check("Yves Rocher : pages de promotions et pages suivantes lues par le client commun", cfg.entrees.every((u) => normal.lues.includes(u)) && normal.lues.filter((u) => u.includes("/page/")).length === 2 && normal.client.constats.length === 0, normal.lues.join(" "));
  const reprise = await lireYR({ [`${YR}/robots.txt`]: [timeout(), [404]] });
  const robots = reprise.envois.filter((e) => e.url.endsWith("/robots.txt"));
  check("Yves Rocher : robots.txt sans réponse, une seconde tentative deux minutes plus tard, puis tout est lu", robots.length === 2 && robots[1].t - robots[0].t >= ATTENTE_ROBOTS_MS && reprise.lues.join() === normal.lues.join());
  check("Yves Rocher : cette attente ne mange pas le budget de la source", reprise.budget.ecoule() < ATTENTE_ROBOTS_MS, String(reprise.budget.ecoule()));
  const refusee = `${YR}/promotion_gd/page/2/x`;
  const refus = await lireYR({ [refusee]: [403, "Error 1009"] });
  check("Yves Rocher : page suivante refusée, arrêt aussitôt, cause gardée", refus.lues.at(-1) === refusee && refus.etat.interrompu === true && refus.client.constats.length === 1 && refus.client.constats[0].arret === true && /pays/.test(refus.client.constats[0].resume), JSON.stringify(refus.client.constats));
  const disparue = await lireYR({ [cfg.entrees[4]]: [404, "x"] });
  check("Yves Rocher : page de campagne disparue, sautée et signalée, jamais donnée comme un refus", disparue.etat.disparues.join() === cfg.entrees[4] && disparue.client.constats.length === 0 && disparue.lues.length === normal.lues.length && !disparue.etat.interrompu);
  const erreur = await lireYR({ [cfg.entrees[4]]: [500, "panne"] });
  check("Yves Rocher : page en erreur 500, cause gardée", erreur.client.constats.length === 1 && /500/.test(erreur.client.constats[0].resume));
  check("Yves Rocher : 47 demandes au plus un jour ordinaire", cfg.entrees.length === 16 && cfg.suitesParJour === 30 && [57, 60, 61].every((n) => suitesDuJour(Array.from({ length: n }, (_, i) => i), 30, 0).length <= 30));

  const D = "https://www.decathlon.ma";
  const P1 = `${D}/5080-promotions`;
  const bonne = "<title>Promotions - Decathlon Maroc</title>";
  const lireD = async (reponses, robotsD = [404]) => {
    const envois = [];
    const h = { t: 1_000_000 };
    const client = creerClient({
      essaiSansSignature: true, delaiMinMs: 0, horloge: { maintenant: () => h.t, dormir: async (ms) => void (h.t += ms) },
      envoyer: async (url) => {
        envois.push({ url, t: h.t });
        const p = url.endsWith("/robots.txt") ? (Array.isArray(robotsD[0]) || robotsD[0] instanceof Error ? robotsD.shift() : robotsD) : reponses.shift();
        if (p instanceof Error) throw p;
        return new Response(p[1] ?? "", { status: p[0] });
      },
    });
    const lire = async (url, _a, attendus) => {
      const res = await client.requeter(url, { attendus });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    };
    const journal = [];
    let etat = null;
    let erreurD = null;
    try {
      etat = await collecterDecathlon({ lire, budget: { epuise: () => false }, pause: async (ms) => void (h.t += ms), journaliser: (l) => journal.push(l) });
    } catch (err) {
      erreurD = err;
    }
    return { envois, client, journal, etat, erreurD, lues: envois.filter((e) => e.url.startsWith(P1)) };
  };
  const relue = await lireD([[200, "<title>Autre site</title>"], [200, bonne]]);
  check("Decathlon : page rejetée relue une fois par le client commun, robots.txt lu une seule fois", relue.lues.length === 2 && relue.envois.filter((e) => e.url.endsWith("/robots.txt")).length === 1 && relue.journal.some((l) => l.includes("bonne à la seconde lecture")), JSON.stringify(relue.envois));
  const relueRefusee = await lireD([[200, "<title>Autre site</title>"], [403, "Error 1009"], [200, bonne]]);
  check("Decathlon : seconde lecture refusée, aucune autre requête, cause gardée", relueRefusee.lues.length === 2 && relueRefusee.erreurD !== null && relueRefusee.client.constats.length === 1 && /pays/.test(relueRefusee.client.constats[0].resume));
  const robotsLent = await lireD([[200, "<title>Autre site</title>"], [200, bonne]], [timeout(), [404]]);
  check("Decathlon : robots.txt sans réponse, seconde tentative, puis les deux lectures", robotsLent.envois.filter((e) => e.url.endsWith("/robots.txt")).length === 2 && robotsLent.lues.length === 2);
  check("2 500 ms par adresse : réglage du processus, donc pour ces pages aussi", getDefaultAutoSelectFamilyAttemptTimeout() === DELAI_PAR_ADRESSE_MS && DELAI_PAR_ADRESSE_MS === 2_500);
}

console.log(echecs === 0 ? "\n✅ REPRISE-1 : tous les essais passent" : `\n❌ ${echecs} échec(s)`);
process.exit(echecs === 0 ? 0 : 1);
