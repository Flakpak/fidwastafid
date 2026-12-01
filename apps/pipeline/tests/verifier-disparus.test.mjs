import {
  classer,
  creerOuvreur,
  depasseGardeFou,
  envoyerAlerte,
  evaluer,
  messageAlerte,
  ouvrir,
  PLAFOND_VERIFICATIONS,
  REGLES,
  selectionner,
  temoinsKo,
  tirer,
} from "../_lib/verifierDisparus.mjs";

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

const URLS = {
  "bringo-casablanca": "https://www.bringo.ma/fr_MA/magasin/products/blender-tefal/21187359",
  kiabi: "https://kiabi.ma/products/robe-1",
  carrefour: "https://carrefour.ma/produits/four-lucky",
  "ab-maroc": "https://ab-maroc.com/produit/tuyau-3-4%e2%80%b3/",
  aswakassalam: "https://aswakassalam.com/produit/fer-taurus/",
  universparadiscount: "https://universparadiscount.ma/coffrets/30298-elseve-routine.html",
};
const c = (reponse, { source = "kiabi", age = 5, url = URLS[source] } = {}) =>
  classer({ source, url, age, reponse: { urlFinale: url, ...reponse } });

console.log("deals disparus — classement des réponses");
check("200 → conservé", c({ code: 200 }) === "conserve");
check("404 → disparu", c({ code: 404 }) === "disparu_enseigne");
check("410 → disparu", c({ code: 410 }) === "disparu_enseigne");
for (const code of [403, 429, 500, 503]) check(`${code} → inconclusif`, c({ code }) === "inconclusif");
check("délai dépassé → inconclusif", c({ erreur: "délai dépassé" }) === "inconclusif");
check("200 à 21 jours → conservé", c({ code: 200 }, { age: 21 }) === "conserve");
check("200 à 21,1 jours → non_revu_21j", c({ code: 200 }, { age: 21.1 }) === "non_revu_21j");
check("429 à 30 jours → inconclusif", c({ code: 429 }, { age: 30 }) === "inconclusif");
check("redirection vers un autre site → inconclusif", c({ code: 200, urlFinale: "https://login.exemple.ma/" }) === "inconclusif");

const CATEGORIES = {
  "bringo-casablanca": "https://www.bringo.ma/fr_MA/magasin/categories/maison",
  kiabi: "https://kiabi.ma/collections/robes",
  carrefour: "https://carrefour.ma/categories/maison",
  "ab-maroc": "https://ab-maroc.com/categorie-produit/jardin/",
  aswakassalam: "https://aswakassalam.com/categorie-produit/maison/",
  universparadiscount: "https://universparadiscount.ma/910-coffrets",
};
const AUTRES = {
  "bringo-casablanca": "https://www.bringo.ma/fr_MA/magasin/products/autre/99",
  kiabi: "https://kiabi.ma/products/jupe-2",
  carrefour: "https://carrefour.ma/produits/autre",
  "ab-maroc": "https://ab-maroc.com/produit/autre/",
  aswakassalam: "https://aswakassalam.com/produit/autre/",
  universparadiscount: "https://universparadiscount.ma/coffrets/1-autre.html",
};
for (const source of Object.keys(REGLES)) {
  const accueil = new URL("/", URLS[source]).toString();
  check(`${source} : redirigé vers l'accueil → disparu`, c({ code: 200, urlFinale: accueil }, { source }) === "disparu_enseigne");
  check(`${source} : redirigé vers une catégorie → disparu`, c({ code: 200, urlFinale: CATEGORIES[source] }, { source }) === "disparu_enseigne");
  check(`${source} : redirigé vers un autre produit → inconclusif`, c({ code: 200, urlFinale: AUTRES[source] }, { source }) === "inconclusif");
}
check(
  "universparadiscount : même id, slug changé → conservé",
  c({ code: 200, urlFinale: "https://universparadiscount.ma/coffrets/30298-nouveau-nom.html" }, { source: "universparadiscount" }) === "conserve"
);
check(
  "ab-maroc : encodage du slug différent → conservé",
  c({ code: 200, urlFinale: "https://ab-maroc.com/produit/tuyau-3-4%E2%80%B3/" }, { source: "ab-maroc" }) === "conserve"
);

console.log("deals disparus — sélection");
const deal = (o = {}) => ({ id: "1", public_id: "a", source: "kiabi", lien: URLS.kiabi, soumis: false, age: 5, ...o });
const sel = selectionner([deal(), deal({ soumis: true }), deal({ lien: null }), deal({ age: 3 }), deal({ age: 1 }), deal({ lien: "https://autre.ma/products/x" })]);
check("communauté, sans lien, domaine inattendu et ≤ 3 jours exclus", sel.candidats.length === 1);
check("communauté absente du nombre d'actifs", sel.actifs.get("kiabi") === 5);
check("témoin : vu dans les 48 h", sel.temoins.get("kiabi").length === 1);
check("inwi (sans règle) jamais candidat", selectionner([deal({ source: "inwi", lien: null })]).candidats.length === 0);
const beaucoup = selectionner(Array.from({ length: 350 }, (_, i) => deal({ id: String(i), age: 4 + i })));
check("plafond de 300, plus anciens d'abord", beaucoup.candidats.length === PLAFOND_VERIFICATIONS && beaucoup.candidats[0].age === 353 && beaucoup.totalCandidats === 350);

console.log("deals disparus — garde-fou");
check("25 % pile → pas de garde-fou", !depasseGardeFou(25, 100));
check("plus de 25 % → garde-fou", depasseGardeFou(26, 100));
check("3 témoins OK → non bloquée", !temoinsKo(["conserve", "conserve", "conserve"]));
check("1 témoin KO → non bloquée", !temoinsKo(["conserve", "conserve", "inconclusif"]));
check("2 témoins KO → bloquée", temoinsKo(["conserve", "inconclusif", "disparu_enseigne"]));
check("témoins manquants → bloquée", temoinsKo([]) && temoinsKo(["conserve"]));
check("tirage sans remise", new Set(tirer([1, 2, 3, 4, 5], 3)).size === 3);

const lot = {
  candidats: [1, 2, 3].map((i) => deal({ id: String(i), lien: `https://kiabi.ma/products/mort-${i}` })),
  actifs: new Map([["kiabi", 10]]),
  temoins: new Map([["kiabi", [1, 2, 3].map((i) => deal({ id: `t${i}`, lien: `https://kiabi.ma/products/temoin-${i}`, age: 1 }))]]),
};
const simuler = (codeTemoin) =>
  evaluer(lot, { ouvrirUrl: async (url) => ({ code: url.includes("mort") ? 404 : codeTemoin, urlFinale: url }) });
const temoinsOk = await simuler(200);
check("30 % et témoins OK → expirés", temoinsOk.sources.kiabi.gardeFou && temoinsOk.verifications.every((v) => v.decision === "disparu_enseigne"));
const temoinsMorts = await simuler(403);
check("30 % et témoins KO → aucune expiration", temoinsMorts.sources.kiabi.bloquee && temoinsMorts.verifications.every((v) => v.decision === "bloque_garde_fou"));

console.log("deals disparus — requêtes");
const appels = [];
const ok = await ouvrir("https://kiabi.ma/products/x", async (url, o) => {
  appels.push(o);
  return { status: 200, url, body: { cancel: async () => {} } };
});
check("GET, redirections suivies, User-Agent de scraper", ok.code === 200 && appels[0].method === "GET" && appels[0].redirect === "follow" && appels[0].headers["User-Agent"].startsWith("Mozilla/5.0"));
const delai = await ouvrir("https://kiabi.ma/x", async () => {
  throw Object.assign(new Error("x"), { name: "TimeoutError" });
});
check("délai → erreur, jamais d'exception", delai.erreur === "délai dépassé");
let horloge = 0;
const departs = [];
const ouvrirUrl = creerOuvreur({
  maintenant: () => horloge,
  pause: async (ms) => void (horloge += ms),
  envoyer: async (url) => {
    departs.push([new URL(url).hostname, horloge]);
    return { status: 200, url, body: null };
  },
});
await Promise.all(["https://kiabi.ma/1", "https://www.kiabi.ma/2", "https://kiabi.ma/3"].map((u) => ouvrirUrl(u)));
check("au plus 1 requête par seconde et par domaine (www compris)", departs[1][1] - departs[0][1] >= 1000 && departs[2][1] - departs[1][1] >= 1000);

console.log("deals disparus — alerte");
const bilan = (o = {}) => ({ actifs: 100, candidats: 20, disparu_enseigne: 0, non_revu_21j: 0, conserve: 20, inconclusif: 0, gardeFou: false, bloquee: false, ...o });
check("10 expirations → pas d'alerte", messageAlerte({ kiabi: bilan({ disparu_enseigne: 10 }) }) === null);
check("11 expirations → alerte", messageAlerte({ kiabi: bilan({ disparu_enseigne: 6 }), carrefour: bilan({ non_revu_21j: 5 }) })?.includes("11 expiration(s)") === true);
check("25 % d'inconclusifs pile → pas d'alerte", messageAlerte({ kiabi: bilan({ inconclusif: 5 }) }) === null);
check("plus de 25 % d'inconclusifs → alerte, taux cité", messageAlerte({ kiabi: bilan({ inconclusif: 6 }) })?.includes("inconclusifs 30 %") === true);
check("garde-fou → alerte, source bloquée citée", messageAlerte({ kiabi: bilan({ gardeFou: true, bloquee: true }) })?.includes("SOURCE BLOQUÉE") === true);
check("source bloquée : ses expirations ne comptent pas", messageAlerte({ kiabi: bilan({ disparu_enseigne: 40, gardeFou: true, bloquee: true }) })?.includes("0 expiration(s)") === true);
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (e) {
    return e.message;
  }
};
const FACTICE = "https://webhook-factice.invalid/x";
check("envoi 204 → succès", (await leve(() => envoyerAlerte("m", FACTICE, async () => ({ ok: true, status: 204 })))) === null);
check("envoi 500 → échec visible", (await leve(() => envoyerAlerte("m", FACTICE, async () => ({ ok: false, status: 500 }))))?.includes("500") === true);
const reseau = await leve(() => envoyerAlerte("m", FACTICE, async () => Promise.reject(new Error(FACTICE))));
check("échec réseau → échec visible, sans l'URL", Boolean(reseau) && !reseau.includes(FACTICE));
check("secret absent → échec visible", (await leve(() => envoyerAlerte("m", "")))?.includes("absent") === true);

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
