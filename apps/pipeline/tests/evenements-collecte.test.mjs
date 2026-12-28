// EV-MARQUAGE (amendement 63) — signaux d'événement à la collecte : pages, étiquettes, titres, plafonds de requêtes,
// interrupteur. Réponses simulées à la forme de /collections.json et products.json ; produits réels des fixtures src5.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { creerBudgetTemps } from "@fidwastafid/robot";
import { validerEvenements } from "@fidwastafid/ingestion/lib/evenements.mjs";
import { creerSignaux, lecteurJson, marquageActif, plafondRequetes } from "../_lib/evenementsCollecte.mjs";
import { separerEditions, LIMITE_DISCORD } from "../_lib/messageFinRun.mjs";
import { SOURCES_SRC5 } from "../_lib/sourcesSrc5.mjs";
import { cheminTrace, ecrireArchiveEtTrace, lireTrace } from "../_lib/traceScraper.mjs";
import { collecter } from "../scraper-src5.mjs";

let echecs = 0;
function check(nom, condition, detail) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!condition) echecs++;
}
const JOUR = "2027-01-05";
const muet = () => {};
const collection = (handle, title, products_count, published_at) => ({ handle, title, products_count, ...(published_at ? { published_at } : {}) });

/** Boutique simulée : { collections, produits: { handle: nombre } } ; `panne(url)` peut lever. */
function boutique({ collections, panne = () => {} }) {
  const urls = [];
  const lireJson = async (url) => {
    urls.push(url);
    panne(url, urls.length);
    const u = new URL(url);
    const page = Number(u.searchParams.get("page"));
    if (u.pathname === "/collections.json") return { collections: collections.slice((page - 1) * 250, page * 250) };
    const c = collections.find((x) => u.pathname === `/collections/${x.handle}/products.json`);
    const reste = Math.max(0, Math.min(250, c.products_count - (page - 1) * 250));
    return { products: Array.from({ length: reste }, (_, i) => ({ handle: `${c.handle}-${(page - 1) * 250 + i}` })) };
  };
  return { urls, lireJson };
}
async function lire(source, domaine, b, options = {}) {
  const s = creerSignaux(source, { jour: JOUR, actif: true, journal: options.journal ?? muet });
  await s.lirePages({ domaine, lireJson: b.lireJson, epuise: options.epuise });
  return { champ: validerEvenements(s.champ()), requetes: s.requetes() };
}

console.log("EV-MARQUAGE — interrupteur et fenêtre");
{
  const lignes = [];
  check("absente, vide ou « on » : actif ; « off » : coupé", marquageActif(undefined, muet) && marquageActif("", muet) && marquageActif("on", muet) && !marquageActif("off", muet) && !marquageActif(" OFF ", muet));
  check("autre valeur : coupé et signalé", !marquageActif("oui", (l) => lignes.push(l)) && lignes[0].startsWith("::warning::"));
  check("coupé, hors fenêtre ou source non prévue : null", creerSignaux("kiabi", { jour: JOUR, actif: false }) === null && creerSignaux("kiabi", { jour: "2026-12-25", actif: true }) === null && creerSignaux("carrefour", { jour: JOUR, actif: true }) === null && creerSignaux("bringo-casablanca", { jour: JOUR, actif: true }) === null);
  check("plafonds : 15 pour kiabi, 5 pour les autres", plafondRequetes("kiabi") === 15 && ["guzelhome", "mobilia", "monjouet", "universparadiscount"].every((s) => plafondRequetes(s) === 5));
}

console.log("EV-MARQUAGE — pages (kiabi : titres et nombres réels de l'audit du 16/12)");
const KIABI = [
  collection("articles-soldes", "Artciles pour femmes à 100 DH!", 0),
  collection("cest-parti-pour-les-soldes", "C'est parti pour les soldes!", 0),
  collection("soldes", "Soldes", 290),
  collection("soldes-1", "SOLDES", 1372),
  collection("soldes-jusqua-50-homme-1", "Soldes : Jusqu'à -50 % (homme)", 95),
  collection("soldes-jusqua-52", "Soldes : Jusqu'à -50 %(femme)", 108),
  collection("soldes-jusqua-51", "Soldes Jusqu'à -50 % (femme)", 132),
  ...Array.from({ length: 300 }, (_, i) => collection(`rayon-${i}`, `Rayon ${i}`, 12)),
];
{
  const b = boutique({ collections: KIABI });
  const { champ, requetes } = await lire("kiabi", "kiabi.ma", b);
  check("kiabi : 13 requêtes (2 listes de pages, 11 lectures), lecture complète", requetes === 13 && b.urls.length === 13 && champ.lecture === "complete", { requetes, lecture: champ.lecture });
  check("kiabi : 5 pages non vides, tous leurs produits ; pages vides ignorées", champ.pages.length === 5 && champ.pages.find((p) => p.url.endsWith("/soldes-1")).produits.length === 1372 && !b.urls.some((u) => u.includes("cest-parti")));
  check("jamais l'adresse seule : « articles-soldes » sans le mot dans son titre n'est pas lue", !b.urls.some((u) => u.includes("articles-soldes")));
}
{
  const journal = [];
  const b = boutique({ collections: [...KIABI, collection("soldes-geantes", "Soldes géantes", 2000), collection("hiver", "Soldes d'hiver 2027", 400)] });
  const { champ, requetes } = await lire("kiabi", "kiabi.ma", b, { journal: (l) => journal.push(l) });
  check("kiabi au-delà du plafond : 15 requêtes exactement, lecture partielle, notée", requetes === 15 && b.urls.length === 15 && champ.lecture === "partielle" && journal.some((l) => l.includes("plafond de 15 requêtes")));
  check("page nommant l'édition lue en premier", b.urls[2].includes("/collections/hiver/") && champ.pages[0].titre === "Soldes d'hiver 2027" && champ.pages[0].produits.length === 400);
}
{
  const b = boutique({ collections: [collection("soldes", "SOLDES", 94), collection("grand", "Soldes salons", 3000)] });
  const { champ, requetes } = await lire("mobilia", "mobilia.ma", b);
  check("mobilia : 5 requêtes au plus, page courte entière, page longue en partie", requetes === 5 && champ.lecture === "partielle" && champ.pages[0].complet && !champ.pages[1].complet);
}
{
  const b = boutique({ collections: [collection("solde-dete", "Solde d'été -50%", 87), collection("vieux", "Soldes 2025", 40), collection("prix", "Prix soldé", 40), collection("vide", "Soldes 2027", 0)] });
  const { champ, requetes } = await lire("guzelhome", "guzelhome.ma", b);
  check("guzelhome : soldes d'été, page de 2025, « prix soldé » et page vide jamais lues (1 requête)", requetes === 1 && champ.pages.length === 0 && champ.lecture === "complete");
}
{
  const b = boutique({ collections: [collection("a", "Soldes a", 10, "2027-01-02T08:00:00+00:00"), collection("b", "Soldes b", 20), collection("c", "Soldes c", 30)], panne: (url) => { if (url.includes("/b/")) throw Object.assign(new Error("HTTP 404"), { statut: 404 }); } });
  const { champ } = await lire("monjouet", "monjouet.ma", b);
  check("page absente (404) : les autres sont lues ; date de publication transmise si elle est donnée", champ.pages.map((p) => p.titre).join() === "Soldes a,Soldes c" && champ.pages[0].publieLe === "2027-01-02T08:00:00+00:00" && champ.pages[1].publieLe === null && champ.lecture === "complete");
}
for (const [nom, panne, attendue] of [
  ["liste des pages bloquée (403)", () => { throw Object.assign(new Error("HTTP 403"), { statut: 403 }); }, "echec"],
  ["robots.txt refuse", () => { throw new Error("interdit par robots.txt"); }, "echec"],
  ["coupure après une page", (url) => { if (url.includes("/b/")) throw new Error("ECONNRESET"); }, "partielle"],
]) {
  const journal = [];
  const b = boutique({ collections: [collection("a", "Soldes a", 10), collection("b", "Soldes b", 20)], panne });
  const { champ } = await lire("monjouet", "monjouet.ma", b, { journal: (l) => journal.push(l) });
  check(`${nom} : ne lève jamais, lecture « ${attendue} », signalée`, champ.lecture === attendue && journal.some((l) => l.includes("La source continue")), champ.lecture);
}
{
  const b = boutique({ collections: KIABI });
  const { champ, requetes } = await lire("kiabi", "kiabi.ma", b, { epuise: () => true });
  check("budget de temps de la source épuisé : aucune requête", requetes === 0 && champ.lecture === "partielle");
}
{
  let refuse = false;
  const lireJson = lecteurJson(async () => ({ ok: false, status: 503, body: { cancel: async () => { refuse = true; } } }));
  const err = await lireJson("https://x.test/a").catch((e) => e);
  check("lecteur JSON : statut HTTP porté par l'erreur, corps libéré", err.statut === 503 && refuse);
}

console.log("EV-MARQUAGE — étiquettes et titres, sans requête de plus");
const ICI = dirname(fileURLToPath(import.meta.url));
const produitsReels = (k) => JSON.parse(readFileSync(join(ICI, "fixtures", "src5", `${k}-products.json`), "utf8")).products;
{
  for (const k of ["guzelhome", "monjouet", "mobilia"]) {
    const s = creerSignaux(k, { jour: JOUR, actif: true, journal: muet });
    s.produitsShopify(produitsReels(k), SOURCES_SRC5[k].domaine);
    check(`${k} : étiquettes réelles du 12/12, aucune étiquette de soldes d'hiver inventée`, s.champ().etiquettes.length === 0 && s.requetes() === 0, s.champ().etiquettes);
  }
  const s = creerSignaux("monjouet", { jour: JOUR, actif: true, journal: muet });
  s.produitsShopify([{ handle: "a", tags: ["Soldes 2027", "Promo", "Soldé"] }, { handle: "b", tags: "soldes d'été, Soldes 2027" }, { tags: ["Soldes"] }], "monjouet.ma");
  const e = s.champ().etiquettes;
  check("étiquettes (liste ou texte) : seules les explicites, produits regroupés", e.length === 1 && e[0].libelle === "Soldes 2027" && e[0].produits.join() === "https://monjouet.ma/products/a,https://monjouet.ma/products/b", e);
  const m = creerSignaux("mobilia", { jour: JOUR, actif: true, journal: muet });
  m.produitsShopify([{ handle: "a", tags: ["Soldes 2027"] }], "mobilia.ma");
  check("mobilia : étiquettes non prévues, ignorées", m.champ().etiquettes.length === 0);
  const u = creerSignaux("universparadiscount", { jour: JOUR, actif: true, journal: muet });
  u.titres([{ titre: "SOLDES 2027 Crème", lien: "https://u.test/1" }, { titre: "Crème soldée", lien: "https://u.test/2" }, { titre: "SOLDES 2027 sans lien" }]);
  await u.lirePages({ domaine: "u.test", lireJson: () => { throw new Error("aucune requête attendue"); } });
  check("universparadiscount : titres explicites, 0 requête", u.requetes() === 0 && u.champ().etiquettes.length === 1 && u.champ().etiquettes[0].origine === "titre");
  check("catalogue interrompu : lecture partielle", u.champ({ interrompu: true }).lecture === "partielle");
}

console.log("EV-MARQUAGE — interrupteur coupé : collecte et dépôt identiques");
{
  const cfg = SOURCES_SRC5.guzelhome;
  const passe = async (signaux) => {
    const urls = [];
    const corps = JSON.stringify({ products: produitsReels("guzelhome") });
    const etat = await collecter("guzelhome", cfg, {
      lire: async (url) => { urls.push(url); return urls.length === 1 ? corps : JSON.stringify({ products: [] }); },
      budget: creerBudgetTemps(60_000),
      journaliser: muet,
      signaux,
    });
    return { urls, etat };
  };
  const avant = await passe(undefined);
  const coupe = await passe(creerSignaux("guzelhome", { jour: JOUR, actif: false }));
  const actif = await passe(creerSignaux("guzelhome", { jour: JOUR, actif: true, journal: muet }));
  check("catalogue : mêmes requêtes et mêmes résultats, coupé ou actif", JSON.stringify(avant) === JSON.stringify(coupe) && JSON.stringify(avant) === JSON.stringify(actif) && avant.etat.deals.length > 0, avant.urls);

  const dossier = mkdtempSync(join(tmpdir(), "ev-"));
  try {
    const trace = { lus: 1, plafondAtteint: false, interrompu: false, enseigne: "X", releves: [] };
    const f = (n) => join(dossier, `2027-01-05_05-07_${n}.json`);
    ecrireArchiveEtTrace(f("sans"), [], trace);
    ecrireArchiveEtTrace(f("avec"), [], { ...trace, evenements: { version: 1, lecture: "complete", pages: [], etiquettes: [] } });
    check("trace sans marquage : aucun champ ajouté", !readFileSync(cheminTrace(f("sans")), "utf8").includes("evenements") && !("evenements" in lireTrace(f("sans"))));
    check("trace avec marquage : champ écrit et relu", lireTrace(f("avec")).evenements.version === 1);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

console.log("EV-MARQUAGE — message Discord d'ouverture et de fermeture");
{
  const { editions, reste } = separerEditions({ "images-kiabi": "a", "edition-soldes-hiver-2027": `OUVERTE ${"x".repeat(3000)}`, "evenement-kiabi": "b" });
  check("édition : message à part, borné ; les autres lignes restent dans le résumé, dans l'ordre", editions.length === 1 && editions[0].length === LIMITE_DISCORD && reste.join() === "a,b");
}

if (echecs > 0) {
  console.error(`${echecs} échec(s)`);
  process.exit(1);
}
console.log("Tous les essais passent.");
