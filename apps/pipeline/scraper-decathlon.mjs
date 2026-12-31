// ============================================================
// FIDWASTAFID — Scraper Decathlon (Sport)
// Usage :
//   npm install cheerio
//   node scraper-decathlon.mjs
//
// Source reprise par le lot SRC-6 (65ᵉ amendement) après son retrait du 15/08/2026 : le site répond au robot signé. Page
// /5080-promotions, pagination ?page=N (autorisée par robots.txt), toutes les pages, puis le stock sur la fiche : la liste
// ne le donne pas (un moulinet à 99 DH y figurait, épuisé). Une seule
// offre par modèle, la plus remisée en stock : jamais une par coloris ni par taille.
//
// GARDE ANTI-POLLUTION : le site a servi un jour le contenu d'un AUTRE site sous une URL Decathlon valide (spike de
// juillet 2026). pageEstDecathlon() vérifie chaque page AVANT lecture ; une page polluée est relue une fois, puis sautée et
// signalée avec le signe trouvé.
//
// Sortie : extractions/AAAA-MM-JJ_HH-mm_decathlon.json — MÊME format que les
// autres scrapers, consommé tel quel par insert-deals.mjs (résolution
// enseigne, validation schéma partagé, module image, auto_draft, dédup).
//
// RÈGLE ABSOLUE (identique aux autres scrapers, CONTRAT-V1) : jamais de prix
// deviné. Une carte sans prix promo ET prix barré clairs et cohérents
// (normal ≥ promo) est REJETÉE — jamais complétée.
// ============================================================

import { mkdirSync } from "node:fs";
import { ecrireArchiveEtTrace } from "./_lib/traceScraper.mjs";
import { requeter, creerBudgetTemps, noterDegradee } from "./robots.mjs";
import { idDecathlon, prixDecathlon } from "./_lib/lecteursProduit.mjs";
import { arreteeSansFiche, chargerDejaEnLigne, garderUnParModele, lireStockSurFiche, motifSansFiche, resumeSimulation } from "./scraper-src5.mjs";
import { SOURCES_SRC6 } from "./_lib/sourcesSrc6.mjs";
import { pathToFileURL } from "node:url";
import * as cheerio from "cheerio";

const URL_BASE = "https://www.decathlon.ma/5080-promotions";
const CATEGORIE = "Sport"; // enum canonique (packages/schemas)
const ENSEIGNE = "decathlon";
const VILLE = "National"; // catalogue national, pas de ville précise
// SRC-6 (65ᵉ amendement) : toutes les pages sont lues (54 le 23/12/2026) ; plafond de sécurité seulement.
export const MAX_PAGES = 90;
const THROTTLE_MS = 2000;

async function fetchPage(url, _accept, attendus) {
  const res = await requeter(url, {
    headers: {
      "Accept-Language": "fr-FR,fr;q=0.9",
    },
    delaiMs: 60_000,
    attendus,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`);
  return res.text();
}

/**
 * Garde anti-pollution (bug de cache inter-tenant du spike) : la page doit
 * être du Decathlon (titre) ET ne contenir aucun marqueur d'un autre tenant
 * connu de l'infra partagée. Une page qui échoue est sautée, jamais parsée —
 * on ne veut pas insérer sous l'enseigne "decathlon" le contenu d'un tiers.
 */
export function pageEstDecathlon(html) {
  return motifRejet(html) === null;
}

/**
 * Nature d'un produit vendu par Decathlon lui-même, dans les données de la page : « parapharmacie » y est un rayon (crème,
 * baume), pas le signe d'un autre site (lot DIAM-1). Partout ailleurs, et pour un autre vendeur, le mot reste un signe.
 */
const NATURE_DECATHLON = /"nature"\s*:\s*"parapharmacie"(?=\s*,\s*"sellerName"\s*:\s*"Decathlon"\s*[,}])/gi;
const MARQUEUR_ETRANGER = /universparadiscount|parapharmacie|doppelherz|PrestaShop-[0-9a-f]{6}=/i;
const AUTOUR = 80;

/** Signe qui fait rejeter la page (titre sans Decathlon, marqueur avec 80 caractères de chaque côté), sur une ligne ; null si elle est bonne. */
export function motifRejet(html) {
  const uneLigne = (t) => t.replace(/\s+/g, " ").trim();
  const motifs = [];
  const titre = (html.match(/<title>([^<]*)<\/title>/i) || ["", ""])[1];
  if (!/decathlon/i.test(titre)) motifs.push(uneLigne(titre) ? `titre sans « Decathlon » : « ${uneLigne(titre).slice(0, AUTOUR)} »` : "titre absent");
  // Masquée à longueur égale : la position du signe, et donc l'extrait du journal, restent justes.
  const m = MARQUEUR_ETRANGER.exec(html.replace(NATURE_DECATHLON, (t) => " ".repeat(t.length)));
  if (m) {
    const extrait = html.slice(Math.max(0, m.index - AUTOUR), m.index + m[0].length + AUTOUR);
    // Valeur d'un cookie PrestaShop (session d'un tiers) : jamais au journal.
    motifs.push(`marqueur « ${m[0]} » dans « ${uneLigne(extrait.replace(/(PrestaShop-[0-9a-f]+=)[^\s;"'<]*/gi, "$1***"))} »`);
  }
  return motifs.length ? motifs.join(" ; ") : null;
}

/**
 * Prix affiché : « 299 MAD », « 1 299 MAD », « 259,00 MAD », y compris précédé d'un texte lecteur d'écran. Le site a
 * retiré les centimes entre août et le 13/12/2026 : la lecture exigeait « ,00 » et ne reconnaissait plus aucun produit, ce
 * qui a aussi rendu muet le contrôle des sources retirées. Texte affiché seulement, jamais `data-value`. null sinon.
 */
export const parsePrixDeca = prixDecathlon;

/** URL image directe (CDN Decathlon). Le src n'est pas lazy-loadé ici (URL
 *  complète directement). Retient uniquement l'hôte CDN attendu — jamais une
 *  image d'un autre hôte (cohérent avec la garde anti-pollution). */
function extraireImage($card) {
  const src = $card.find("img").first().attr("src") || $card.find("img").first().attr("data-src") || "";
  return src.startsWith("https://contents.mediadecathlon.com/") ? src : null;
}

/**
 * Extrait les cartes remisées d'une page de listing. Sélecteurs (reconstat
 * du 23/07/2026) :
 *  - carte    : article.product-card
 *  - nom      : h2 (product-card_header)
 *  - promo    : [data-testid="current-price"]        (texte, ex. "259,00 MAD")
 *  - normal   : [data-testid="price-before-reduction"] (texte, préfixe
 *               .u-sr-only retiré, ex. "299,00 MAD")
 *  - image    : img[src] (CDN contents.mediadecathlon.com)
 *  - lien     : a[href*="/p/"]
 * Retourne { deals, rejets } — rejet = carte sans les deux prix cohérents.
 */
export function parseListing(html) {
  const $ = cheerio.load(html);
  const deals = [];
  const rejets = [];
  // Relevés (lot SEO-2e-bis) : tout ce qui est lu à la source, AVANT les rejets.
  const releves = [];

  $("article.product-card").each((_, card) => {
    const $c = $(card);
    const nom = $c.find("h2").first().text().trim() || null;
    const lien = $c.find('a[href*="/p/"]').first().attr("href") || null;
    const prixPromo = parsePrixDeca($c.find('[data-testid="current-price"]').first().text());
    // Le prix barré porte un préfixe lecteur d'écran ("Prix avant la
    // réduction") : parsePrixDeca l'ignore (il n'extrait que le motif
    // nombre,décimales), mais on retire tout de même .u-sr-only par clarté.
    const $barre = $c.find('[data-testid="price-before-reduction"]').first().clone();
    $barre.find(".u-sr-only").remove();
    const prixNormal = parsePrixDeca($barre.text());
    const photoUrl = extraireImage($c);

    // Rejet prime sur invention (CONTRAT-V1) : les deux prix doivent être
    // présents, parseables et cohérents (normal ≥ promo). Une carte non
    // remisée (pas de prix barré) est rejetée, jamais complétée.
    if (nom && prixPromo != null) releves.push({ titre: nom, prix: prixPromo, prixNormal, lien, dateFin: null, photoUrl, categorie: CATEGORIE, marque: $c.find('[data-testid="product-card-brand"]').first().text().trim() || null });
    if (!nom) {
      rejets.push({ nom: "(sans nom)", raison: "nom introuvable" });
      return;
    }
    if (prixPromo == null || prixNormal == null) {
      rejets.push({ nom, raison: `prix manquant (promo=${prixPromo ?? "?"}, normal=${prixNormal ?? "?"})` });
      return;
    }
    if (prixNormal < prixPromo) {
      rejets.push({ nom, raison: `prix incohérent (normal ${prixNormal} < promo ${prixPromo})` });
      return;
    }

    deals.push({
      titre: nom,
      prix_promo: prixPromo,
      prix_normal: prixNormal,
      categorie: CATEGORIE,
      description: null, // pas de description exploitable sur les cartes du listing
      photo_url: photoUrl,
      lien,
      date_fin: null, // pas de date de fin exposée sur le listing
    });
  });

  return { deals, rejets, releves };
}

/** URL de la page N du listing promos (pagination ?page=). */
export const urlPage = (n) => (n === 1 ? URL_BASE : `${URL_BASE}?page=${n}`);

/** Nombre de pages annoncé par le site (« 1 of 54 »), ou null s'il n'est pas affiché. */
export function dernierePage(html) {
  const m = /(\d+)\s*(?:of|sur|\/)\s*(\d+)/.exec(cheerio.load(html)('[data-testid="pagination-info"]').first().text());
  return m ? Number(m[2]) : null;
}

/**
 * Lit TOUTES les pages de promotions (sinon le plafond de 100 ne garde pas les meilleures remises), puis le stock sur la
 * fiche. Aucun effet de bord hors `lire`, `pause`, `journaliser` et le budget : testable sans réseau.
 */
export async function collecterDecathlon({ lire, budget, enLigne = null, pause = (ms) => new Promise((r) => setTimeout(r, ms)), journaliser = console.log }) {
  const etat = { deals: [], releves: [], lus: 0, rejets: 0, requetes: 0, pages: 0, pagesPolluees: 0, interrompu: false, partiel: false, plafond: false };
  const vus = new Set();
  let derniere = null;
  for (let n = 1; n <= MAX_PAGES; n++) {
    if (n > 1 && budget.epuise()) {
      etat.partiel = true;
      break;
    }
    if (n > 1) await pause(THROTTLE_MS);
    const url = urlPage(n);
    journaliser(`📄 Page ${n}${derniere ? `/${derniere}` : ""} : ${url}`);
    let html;
    let motif;
    try {
      // Garde anti-pollution : ne jamais lire une page qui n'est pas du Decathlon (cache partagé entre sites, SPIKE-SOURCES).
      // Une page rejetée est relue UNE fois, après la pause habituelle.
      for (let lecture = 1; lecture <= 2; lecture++) {
        if (lecture === 2) await pause(THROTTLE_MS);
        etat.requetes++;
        html = await lire(url);
        motif = motifRejet(html);
        if (motif === null) {
          if (lecture === 2) journaliser(`   ℹ️ page ${n} bonne à la seconde lecture.`);
          break;
        }
        const relue = lecture === 1 && !budget.epuise();
        journaliser(`   ::warning::page ${n} rejetée (lecture ${lecture}) — ${motif}${relue ? " — relue une fois" : ""}`);
        if (!relue) break;
      }
    } catch (err) {
      if (n === 1) throw err; // page 1 : source inexploitable
      journaliser(`   ::warning::page en échec (${err.message}) — arrêt de la pagination.`);
      etat.interrompu = true;
      break;
    }
    if (motif !== null) {
      etat.pagesPolluees++;
      etat.interrompu = true;
      journaliser(`   ::warning::page ${n} ignorée — contenu non-Decathlon détecté (cache inter-tenant ?)`);
      if (derniere !== null && n >= derniere) break;
      continue;
    }
    etat.pages++;
    derniere = dernierePage(html) ?? derniere;
    const { deals, rejets, releves } = parseListing(html);
    etat.lus += deals.length + rejets.length;
    etat.rejets += rejets.length;
    const nouveaux = deals.filter((d) => d.lien && !vus.has(d.lien));
    for (const d of nouveaux) vus.add(d.lien);
    etat.deals.push(...nouveaux);
    etat.releves.push(...releves);
    if (n >= (derniere ?? Infinity) || nouveaux.length === 0) break;
    if (n === MAX_PAGES) journaliser(`   ::warning::${MAX_PAGES} pages lues sur ${derniere ?? "?"} : plafond de sécurité atteint.`);
  }
  const modele = (lien) => idDecathlon(lien)?.split("-")[0] ?? lien;
  await lireStockSurFiche("decathlon", etat, { lire, budget, enLigne, modele, journaliser });
  // Lien /p/<modèle>-<coloris>- : le modèle seul, une fois le stock de chaque coloris connu.
  garderUnParModele(etat, (d) => modele(d.lien), journaliser);
  return etat;
}

// ---------- Main ----------
async function main() {
  const simulation = process.argv.includes("--simulation");
  const debut = Date.now();
  let etat;
  try {
    etat = await collecterDecathlon({
      lire: fetchPage,
      budget: creerBudgetTemps({ budgetMs: SOURCES_SRC6.decathlon.budgetMs }),
      enLigne: simulation ? null : await chargerDejaEnLigne("decathlon"),
    });
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }
  if (arreteeSansFiche(etat)) noterDegradee("decathlon", motifSansFiche(etat));
  const now = new Date().toISOString();
  const deals = etat.deals.map((d) => ({ ...d, enseigne: ENSEIGNE, ville: VILLE, statut: "auto_draft", source_type: "scraper_decathlon", extrait_le: now }));
  console.log(`\n✅ ${deals.length} deal(s) Decathlon transmis sur ${etat.lus} carte(s) lue(s) en ${etat.pages} page(s) | ${etat.rejets} rejeté(s) | ${etat.pagesPolluees} page(s) polluée(s) ignorée(s)`);
  if (simulation) {
    console.log(`RESUME_SIMULATION=${JSON.stringify(resumeSimulation(ENSEIGNE, deals, etat, null, debut))}`);
    return;
  }

  // Archivage daté : extractions/AAAA-MM-JJ_HH-mm_decathlon.json (non committé)
  mkdirSync("extractions", { recursive: true });
  const horodatage = now.slice(0, 16).replace("T", "_").replace(":", "-");
  const fichierSortie = `extractions/${horodatage}_decathlon.json`;
  ecrireArchiveEtTrace(fichierSortie, deals, {
    lus: etat.lus,
    plafondAtteint: etat.plafond || etat.partiel,
    interrompu: etat.interrompu,
    enseigne: ENSEIGNE,
    releves: etat.releves,
    partielCrawlDelay: etat.partiel,
  });
  console.log(`→ Archive : ${fichierSortie}`);
  console.log(`→ Prochaine étape : node insert-deals.mjs ${fichierSortie}`);
}

// Exécuté seulement lancé directement (pas à l'import par les tests).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
