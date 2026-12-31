// ============================================================
// FIDWASTAFID — Expiration des deals disparus (lot SEO-2f, CONTRAT-V1 §3,
// trente et unième amendement)
//
// Un deal publié, scrapé, non revu depuis plus de 3 jours : son lien produit
// est ouvert. Disparu (404/410, ou redirection hors d'une page produit) :
// expiré. Sinon l'offre est lue (_lib/lecteursProduit.mjs) : conservé seulement
// si elle est en stock au même prix, et son vu_le est actualisé. Ce qui ne prouve rien est conservé, 21
// jours au plus.
//
// Les soumissions communautaires et les deals sans lien (catalogue, inwi) ne
// sont jamais candidats : leur vu_le n'a pas de sens, ou rien n'est vérifiable.
// ============================================================

import { DISPARUE, RefusRobots, requeter, SignatureImpossible } from "../robots.mjs";
import { apiCarrefour, slugCarrefour } from "./lienCarrefour.mjs";
import { evaluerRemise } from "../remise.mjs";
import { codeDepuisLien } from "../scraper-biougnach.mjs";
import {
  lireBiougnach,
  lireBringo,
  lireCarrefour,
  lireKiabi,
  lireUniversPara,
  lireShopifyJs,
  lirePrestashop,
  lirePrestashopTtc,
  lireYvesRocher,
  lirePlaystore,
  lireLeMobilier,
  lireDecathlon,
  idDecathlon,
  ficheProduitPrestashop,
  lireWoo,
  memePrix,
  SOURCES_SANS_EXTRACTION,
} from "./lecteursProduit.mjs";
import {
  JOURS_CANDIDAT,
  PLAFOND_VERIFICATIONS,
  BUDGET_SITE_MS,
  MOTIFS,
  expire,
  HOTES_VERIFIABLES,
  chargerCandidats,
  selectionner,
  relevesVerification,
  appliquer,
  BLOQUEE,
} from "@fidwastafid/ingestion/lib/verificationsBase.mjs";
import { MOTIF_HORS_TAXE } from "@fidwastafid/ingestion/lib/prixTtc.mjs";

// Partie base déplacée dans le module partagé (DATA-3a) : réexportée ici, chemins inchangés.
export { JOURS_CANDIDAT, PLAFOND_VERIFICATIONS, BUDGET_SITE_MS, MOTIFS, expire, chargerCandidats, selectionner, relevesVerification, appliquer };
import { SOURCES_SRC5 } from "./sourcesSrc5.mjs";
import { SOURCES_SRC6 } from "./sourcesSrc6.mjs";
import { SOURCES_SRC8 } from "./sourcesSrc8.mjs";
import { dateFinDolidol, lireDolidol, lirePageWoo, lirePuma, varianteDuLien } from "./lecteursProduit.mjs";

export const JOURS_SANS_EXTRACTION = 7;
export const JOURS_NON_REVU = 21;
export const DELAI_MS = 10_000;
/** Intervalle minimal entre deux requêtes d'un même domaine. */
export const INTERVALLE_DEFAUT_MS = 1_000;
export const INTERVALLES_MS = { "kiabi.ma": 3_000 };
export const PART_MAX_EXPIRATIONS = 0.25;
export const PART_MAX_INCONCLUSIFS = 0.25;
export const NB_TEMOINS = 5;
export const TEMOINS_KO = 3;
export const SEUIL_ALERTE_EXPIRATIONS = 10;
/** Témoins que l'API doit trouver pour qu'une absence de l'API vaille disparition. */
export const TEMOINS_API_OK = 3;
/** Décision provisoire : absent de l'API, en attente des témoins (jamais écrite). */
export const ABSENT_API = "absent_api";

const segments = (url) =>
  new URL(url).pathname
    .split("/")
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s).toLowerCase();
      } catch {
        return s.toLowerCase();
      }
    });

/** Segment qui suit `prefixe` dans le chemin (`/produit/<slug>/` → `<slug>`). */
const apres = (prefixe) => (url) => {
  const s = segments(url);
  const i = s.indexOf(prefixe);
  return i >= 0 ? (s[i + 1] ?? null) : null;
};

/**
 * Règle par source : domaine, et identifiant produit lu dans une URL (null si
 * l'URL n'est pas une page produit : accueil, catégorie, recherche).
 * Source absente d'ici : ses deals ne sont jamais candidats.
 */
export const REGLES = {
  // /fr_MA/<magasin>/products/<slug>/<id> : l'id numérique final est stable, le slug peut changer.
  "bringo-casablanca": {
    hote: "bringo.ma",
    identifiant: (url) => {
      const s = segments(url);
      const dernier = s.at(-1) ?? "";
      return s.includes("products") && /^\d+$/.test(dernier) ? dernier : null;
    },
    lire: ({ html }) => lireBringo(html),
  },
  // /products/<handle> (Shopify). /collections/… est une catégorie.
  kiabi: {
    hote: "kiabi.ma",
    identifiant: apres("products"),
    api: (url) => `https://kiabi.ma/products/${encodeURIComponent(apres("products")(url))}.js`,
    lire: ({ api, deal }) => lireKiabi(api, deal.prix),
  },
  // /produit/?produit=<slug>. La page répond 200 quel que soit le slug : seule
  // l'API dit si le produit existe. Absent de l'API : expiré si l'API trouve au
  // moins 3 témoins sur 5, inconclusif sinon (trente-cinquième amendement).
  carrefour: {
    hote: "carrefour.ma",
    identifiant: slugCarrefour,
    api: (url) => apiCarrefour(slugCarrefour(url)),
    lire: ({ api }) => lireCarrefour(api),
    absenceParApi: (corps) => !corps?.slug,
  },
  // /produit/<slug>/ (WooCommerce). /categorie-produit/… est une catégorie.
  "ab-maroc": {
    hote: "ab-maroc.com",
    identifiant: apres("produit"),
    api: (url) => `https://ab-maroc.com/wp-json/wc/store/v1/products?slug=${encodeURIComponent(apres("produit")(url))}`,
    lire: ({ api, html }) => lireWoo(api, html),
  },
  aswakassalam: {
    hote: "aswakassalam.com",
    identifiant: apres("produit"),
    api: (url) => `https://aswakassalam.com/wp-json/wc/store/v1/products?slug=${encodeURIComponent(apres("produit")(url))}`,
    lire: ({ api, html }) => lireWoo(api, html),
  },
  // /shop/product/<code en base64> (application Angular : la page répond 200
  // quel que soit le code). Seule l'API produit dit si l'article existe :
  // {"item":null} = absent, tranché par les témoins (lot SRC-HT-1).
  biougnach: {
    hote: "biougnach.ma",
    identifiant: codeDepuisLien,
    api: (url) => `https://www.biougnach.ma/webapigw/api/v1/c/Catalog/ProductItem/?ProductCode=${encodeURIComponent(codeDepuisLien(url))}`,
    lire: ({ api }) => lireBiougnach(api),
    absenceParApi: (corps) => !corps?.item,
  },
  // /<categorie>/<id>-<slug>.html (PrestaShop). Une catégorie est /<id>-<nom>, sans .html.
  universparadiscount: {
    hote: "universparadiscount.ma",
    identifiant: (url) => /^(\d+)-.*\.html$/.exec(segments(url).at(-1) ?? "")?.[1] ?? null,
    lire: ({ html }) => lireUniversPara(html),
  },
};

/**
 * Règles des dix sources SRC-5 (52ᵉ amendement), construites depuis le registre.
 *  - Shopify : /products/<handle> ; l'API .js donne la variante disponible au prix de la fiche.
 *  - WooCommerce : Store API ?slug= (comme ab-maroc et aswakassalam). Une page absente répond 404 (mesuré).
 *  - PrestaShop : /<categorie>/<id>-<slug>.html. Diamantine répond 200 sur une fiche inexistante (mesuré le
 *    12/12/2026) : la page sans bloc prix de fiche (`pageSansProduit`) vaut « disparu », sur son contenu
 *    et non sur son statut HTTP. Les deux autres répondent 404 ; la règle de contenu leur est aussi appliquée.
 *  - Yves Rocher : /<slug> (une catégorie est /c/<…>) ; fiche inexistante en 404 (mesuré).
 */
/** Lematelas : /produit/<categorie>/<slug>/ ; Ambiance Design : /<slug>/ (une seule section). Le slug est le dernier segment. */
const identifiantWoo = (source) => (url) => {
  const s = segments(url);
  if (source === "lematelas") return s[0] === "produit" && s.length >= 2 ? s.at(-1) : null;
  return s.length === 1 ? s[0] : null;
};
const idPrestashop = (url) => /^(\d+)-.*\.html$/.exec(segments(url).at(-1) ?? "")?.[1] ?? null;
for (const [source, cfg] of Object.entries(SOURCES_SRC5)) {
  if (cfg.methode === "shopify") {
    REGLES[source] = {
      hote: cfg.domaine,
      identifiant: apres("products"),
      api: (url) => `https://${cfg.domaine}/products/${encodeURIComponent(apres("products")(url))}.js`,
      lire: ({ api, deal }) => lireShopifyJs(api, deal.prix),
    };
  } else if (cfg.methode === "woo") {
    REGLES[source] = {
      hote: cfg.domaine,
      identifiant: identifiantWoo(source),
      api: (url) => `https://${cfg.domaine}/wp-json/wc/store/v1/products?slug=${encodeURIComponent(identifiantWoo(source)(url) ?? "")}`,
      lire: ({ api, html }) => lireWoo(api, html),
    };
  } else if (cfg.methode === "prestashop") {
    REGLES[source] = {
      hote: cfg.domaine,
      identifiant: idPrestashop,
      lire: ({ html }) => (cfg.prixTtcExige ? lirePrestashopTtc(html) : lirePrestashop(html)),
      pageSansProduit: (html) => !ficheProduitPrestashop(html),
    };
  } else {
    REGLES[source] = {
      hote: cfg.domaine.replace(/^www\./, ""),
      identifiant: (url) => {
        const s = segments(url);
        return s.length === 1 && s[0] !== "c" ? s[0] : null;
      },
      lire: ({ html }) => lireYvesRocher(html),
    };
  }
}

/**
 * Règles du lot SRC-6 (65ᵉ amendement). Fiche inexistante : 404 sur les cinq sites (mesuré le 23/12/2026).
 *  - iStyle, Mojaa : Shopify, comme SRC-5.
 *  - Playstore : /fr/<rayon>/<slug>, sans numéro ni .html ; /fr/<rayon> est une catégorie.
 *  - Le Mobilier : /<rayon>/<id>-<slug>.html.
 *  - Decathlon : /p/<modèle>-<coloris>-<slug>.html ; le stock est celui du coloris, toutes tailles confondues.
 */
for (const [source, cfg] of Object.entries(SOURCES_SRC6)) {
  if (cfg.methode === "shopify") {
    REGLES[source] = {
      hote: cfg.domaine,
      identifiant: apres("products"),
      api: (url) => `https://${cfg.domaine}/products/${encodeURIComponent(apres("products")(url))}.js`,
      lire: ({ api, deal }) => lireShopifyJs(api, deal.prix),
    };
  }
}
REGLES.playstore = {
  hote: SOURCES_SRC6.playstore.domaine,
  identifiant: (url) => {
    const s = segments(url);
    return s.length === 3 && s[0] === "fr" && !["content", "brand", "module", "supplier"].includes(s[1]) ? s[2] : null;
  },
  lire: ({ html }) => lirePlaystore(html),
};
REGLES.lemobilier = { hote: SOURCES_SRC6.lemobilier.domaine, identifiant: idPrestashop, lire: ({ html }) => lireLeMobilier(html) };
REGLES.decathlon = { hote: SOURCES_SRC6.decathlon.domaine, identifiant: idDecathlon, lire: ({ html, deal }) => lireDecathlon(html, deal.lien) };

/**
 * Règles du lot SRC-8 (69ᵉ amendement). Fiche inexistante : 404 sur les six sites (mesuré le 25/12/2026).
 *  - De'Longhi : Shopify, comme SRC-5 et SRC-6.
 *  - Gobébé : /<slug>/ et Store API, comme Ambiance Design.
 *  - Dolidol : /produit/<slug>/. Une offre porte sa dimension dans son lien : c'est elle qui est relue, sur la fiche ;
 *    un produit sans dimension est relu par la Store API.
 *  - Puma : /<rayon>/<id>-<slug>.html, stock par taille sur la fiche.
 *  - Skechers : /produit/<slug>/ ; King Jouet : /categories/<rayons>/<slug>/ ; prix et stock lus sur la fiche.
 */
/**
 * Budget de lecture plus court pour un site à Crawl-delay long (69ᵉ amendement). Skechers : 60 s par requête, donc 6 fiches,
 * puis 5 témoins au plus ; avec les 12 minutes communes, les témoins feraient dépasser la limite de l'étape (17 minutes).
 */
export const BUDGETS_PAR_SOURCE_MS = { skechers: 6 * 60_000 };
const unSegment = (url) => {
  const s = segments(url);
  return s.length === 1 ? s[0] : null;
};
const apiWoo = (domaine, identifiant) => (url) => `https://${domaine}/wp-json/wc/store/v1/products?slug=${encodeURIComponent(identifiant(url) ?? "")}`;
REGLES.delonghi = {
  hote: SOURCES_SRC8.delonghi.domaine.replace(/^www\./, ""),
  identifiant: apres("products"),
  api: (url) => `https://${SOURCES_SRC8.delonghi.domaine}/products/${encodeURIComponent(apres("products")(url))}.js`,
  lire: ({ api, deal }) => lireShopifyJs(api, deal.prix),
};
REGLES.puma = { hote: SOURCES_SRC8.puma.domaine, identifiant: idPrestashop, lire: ({ html }) => lirePuma(html), pageSansProduit: (html) => !ficheProduitPrestashop(html) };
/** Produit sans dimension : prix et stock par l'API, date de fin sur la page déjà ouverte pour le lien. */
const avecFinDolidol = (offre, html) => offre && { ...offre, ...dateFinDolidol(html) };
REGLES.dolidol = {
  hote: SOURCES_SRC8.dolidol.domaine,
  identifiant: apres("produit"),
  api: apiWoo(SOURCES_SRC8.dolidol.domaine, apres("produit")),
  lire: ({ api, html, deal }) => (varianteDuLien(deal.lien) ? lireDolidol(html, deal.lien) : avecFinDolidol(lireWoo(api, html), html)),
};
REGLES["king-jouet"] = {
  hote: SOURCES_SRC8["king-jouet"].domaine,
  identifiant: (url) => {
    const s = segments(url);
    return s[0] === "categories" && s.length >= 3 ? s.at(-1) : null;
  },
  lire: ({ html, deal }) => lirePageWoo(html, deal.prix),
};
REGLES.gobebe = { hote: SOURCES_SRC8.gobebe.domaine, identifiant: unSegment, api: apiWoo(SOURCES_SRC8.gobebe.domaine, unSegment), lire: ({ api, html }) => lireWoo(api, html) };
REGLES.skechers = { hote: SOURCES_SRC8.skechers.domaine, identifiant: apres("produit"), lire: ({ html, deal }) => lirePageWoo(html, deal.prix) };

const hote = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

// Garde de cohérence (DATA-3a) : le module partagé sélectionne les candidats avec sa propre liste de
// domaines ; elle doit rester identique à REGLES, sinon le chargement échoue (jamais de dérive silencieuse).
{
  const a1 = JSON.stringify(Object.entries(REGLES).map(([s, r]) => [s, r.hote]).sort());
  const a2 = JSON.stringify(Object.entries(HOTES_VERIFIABLES).sort());
  if (a1 !== a2) throw new Error("HOTES_VERIFIABLES (packages/ingestion) et REGLES divergent : " + a1 + " ≠ " + a2);
}

/**
 * Classe la réponse du lien produit.
 * @param {{ source: string, url: string, reponse: { code?: number, urlFinale?: string, erreur?: string } }} p
 * @returns {"page" | "disparu_enseigne" | "inconclusif"} `page` : la page du produit répond 200.
 */
export function classerLien({ source, url, reponse }) {
  const { code, urlFinale, erreur } = reponse;
  if (erreur || code === undefined) return "inconclusif";
  if (code === 404 || code === 410) return "disparu_enseigne";
  if (code !== 200) return "inconclusif";
  const regle = REGLES[source];
  const attendu = regle.identifiant(url);
  const finale = urlFinale ?? url;
  // Redirigé vers un autre site (connexion, anti-robot) : ne prouve rien.
  if (hote(finale) !== regle.hote || attendu === null) return "inconclusif";
  const obtenu = regle.identifiant(finale);
  if (obtenu === null) return "disparu_enseigne";
  // Redirigé vers un AUTRE produit : ni accueil ni catégorie, ne prouve rien.
  return obtenu === attendu ? "page" : "inconclusif";
}

/**
 * Décide d'après l'offre lue sur une page en 200.
 * Prix changé : maintenu (prix mis à jour) si le nouveau prix satisfait la
 * règle de remise unique (remise.mjs, quarante-quatrième amendement), avec la
 * catégorie du deal ; sinon promo terminée.
 * @param {{ prix: number, categorie?: string | null, offre: { disponible: boolean, prix: number | null, barre: number | null | undefined } | null }} p
 */
export function deciderOffre({ prix, categorie = null, offre }) {
  if (!offre) return "inconclusif";
  if (!offre.disponible) return "rupture";
  if (!(offre.prix > 0)) return "inconclusif";
  if (offre.barre !== null && offre.barre !== undefined && offre.barre < offre.prix) return "inconclusif";
  if (memePrix(offre.prix, prix)) return "conserve";
  // Prix changé, mais la source ne dit pas s'il y a un prix barré.
  if (offre.barre === undefined) return "inconclusif";
  const barre = offre.barre !== null && offre.barre > offre.prix;
  return barre && evaluerRemise(offre.prix, offre.barre, categorie).retenu ? "prix_mis_a_jour" : "promo_terminee";
}

/**
 * Réponse de l'API produit d'une source à `absenceParApi` : « trouve », « absent »
 * (404, 410, ou 200 sans produit) ou « erreur » (panne, autre code, JSON illisible).
 */
export function classerApi(regle, reponse) {
  const { code, erreur, texte } = reponse;
  if (erreur || code === undefined) return "erreur";
  if (code === 404 || code === 410) return "absent";
  if (code !== 200) return "erreur";
  let corps;
  try {
    corps = JSON.parse(texte ?? "");
  } catch {
    return "erreur";
  }
  return regle.absenceParApi(corps) ? "absent" : "trouve";
}

/** Un inconclusif n'est conservé que 21 jours, sauf site injoignable ou qui refuse (`laisse`, 76ᵉ amendement). */
export const plafonner = (decision, age) =>
  decision === "inconclusif" && age > JOURS_NON_REVU ? "non_revu_21j" : decision;
/** Expiration bloquée à la collecte : une fiche illisible la conserve, quel que soit son âge (81ᵉ amendement). */
const plafonnerDeal = (decision, deal) => (deal.motif_jour === BLOQUEE ? decision : plafonner(decision, deal.age));


/**
 * Vérifie un deal : lien, puis offre. Ne lève que SignatureImpossible (la vérification s'arrête).
 * Site injoignable ou qui refuse (`reponse.laisse`), pour la page comme pour l'API : toujours inconclusif, sans plafond de
 * 21 jours — l'offre reste en ligne (64ᵉ et 76ᵉ amendements). `laisse` est rendu, pour l'alerte des 21 jours.
 */
export async function verifierDeal(deal, ouvrirUrl, sansExtraction = SOURCES_SANS_EXTRACTION) {
  const regle = REGLES[deal.source];
  const reponse = await ouvrirUrl(deal.lien);
  const verifieLe = new Date().toISOString();
  const lien = classerLien({ source: deal.source, url: deal.lien, reponse });
  let laisse = reponse.laisse === true;
  const rendre = (decision, offre = null, erreur = reponse.erreur) => ({
    deal,
    verifieLe,
    reponse: { ...reponse, erreur },
    offre,
    laisse,
    decision: laisse ? "inconclusif" : plafonnerDeal(decision, deal),
  });
  if (lien !== "page") return rendre(lien);
  // Page 200 sans produit (fiche inexistante servie en 200) : disparu, d'après le contenu et non le statut HTTP.
  if (regle.pageSansProduit?.(reponse.texte ?? "")) return rendre("disparu_enseigne", null, "page 200 sans fiche produit");
  if (sansExtraction.has(deal.source)) {
    return rendre(deal.age > JOURS_SANS_EXTRACTION ? "non_revu_7j" : "conserve");
  }
  let api;
  if (regle.api) {
    const r = await ouvrirUrl(regle.api(deal.lien));
    laisse = r.laisse === true;
    if (regle.absenceParApi) {
      const etat = classerApi(regle, r);
      if (etat === "absent") return rendre(ABSENT_API, null, "absent de l'API produit");
      if (etat === "erreur") return rendre("inconclusif", null, `API produit : ${r.erreur ?? `HTTP ${r.code}`}`);
    } else if (r.code !== 200) return rendre("inconclusif", null, `API produit : ${r.erreur ?? `HTTP ${r.code}`}`);
    api = r.texte;
  }
  try {
    const offre = regle.lire({ api, html: reponse.texte ?? "", deal });
    const decision = deciderOffre({ prix: deal.prix, categorie: deal.categorie, offre });
    return rendre(decision, offre, decision === "inconclusif" ? "offre illisible ou incohérente" : undefined);
  } catch (err) {
    return rendre("inconclusif", null, `lecture : ${err.message}`);
  }
}

/** robots.txt qui répond par une erreur (500, 418, redirections sans fin) : le site a répondu, sans refuser. */
const ROBOTS_EN_ERREUR = /: HTTP (?!401|403|429|451|503)[45]\d\d\b|redirections/;

/**
 * Un GET par le client unique (robots.txt, signature, Retry-After), redirections suivies. Toute panne
 * devient `erreur`, avec `laisse` si le site refuse ou n'a donné AUCUNE réponse (robots.txt, page ou API ; 76ᵉ amendement).
 * Une réponse illisible, coupée en route ou en erreur 500 n'a pas `laisse`. Seule SignatureImpossible est levée.
 */
export async function ouvrir(url, envoyer = requeter) {
  let res = null;
  try {
    res = await envoyer(url, {
      method: "GET",
      delaiMs: DELAI_MS,
      attendus: DISPARUE,
    });
    if (res.status !== 200) {
      await res.body?.cancel();
      // 451 : refus, comme 401 et 403, que le client arrête lui-même.
      return { code: res.status, urlFinale: res.url || url, ...(res.status === 451 ? { laisse: true } : {}) };
    }
    return { code: 200, urlFinale: res.url || url, texte: await res.text() };
  } catch (err) {
    if (err instanceof SignatureImpossible) throw err;
    // Site qui refuse, ou robots.txt sans réponse : le robot s'arrête, il ne sait rien de l'offre (64ᵉ et 76ᵉ amendements).
    if (err instanceof RefusRobots && err.abandon) return ROBOTS_EN_ERREUR.test(err.raison) ? { erreur: err.raison } : { erreur: err.raison, laisse: true };
    const erreur = err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message ?? "erreur réseau");
    const sansReponse = res === null && (err?.name === "TimeoutError" || err?.cause?.code !== undefined || err?.message === "fetch failed");
    return sansReponse ? { erreur, laisse: true } : { erreur };
  }
}

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ouvreur à débit limité : intervalle minimal par domaine, une seule requête à la fois par domaine ;
 * les domaines avancent en parallèle. 429, 503, Retry-After et réessais : client commun, nulle part ailleurs.
 */
export function creerOuvreur({ envoyer = requeter, pause = attendre, maintenant = Date.now, intervalles = INTERVALLES_MS } = {}) {
  const files = new Map();
  const pasAvant = new Map();
  return (url) => {
    const domaine = hote(url);
    const tache = async () => {
      const reste = (pasAvant.get(domaine) ?? -Infinity) - maintenant();
      if (reste > 0) await pause(reste);
      const debut = maintenant();
      const reponse = await ouvrir(url, envoyer);
      pasAvant.set(domaine, debut + (intervalles[domaine] ?? INTERVALLE_DEFAUT_MS));
      return reponse;
    };
    const suite = (files.get(domaine) ?? Promise.resolve()).then(tache);
    files.set(domaine, suite);
    return suite;
  };
}

/** Ligne du résumé Discord si le plafond reporte des vérifications, sinon null. */
export function messageReportees({ auDela = {}, horsBudget = {} }) {
  const parSource = new Map();
  for (const lot of [auDela, horsBudget]) for (const [s, n] of Object.entries(lot)) if (n > 0) parSource.set(s, (parSource.get(s) ?? 0) + n);
  if (parSource.size === 0) return null;
  const total = [...parSource.values()].reduce((a, b) => a + b, 0);
  return `⏸️ Vérification des disparus : ${total} offre(s) reportée(s) au prochain run (${[...parSource].map(([s, n]) => `${s} ${n}`).join(", ")}).`;
}

/** Alerte d'un site qu'aucune lecture n'atteint : au 21ᵉ jour, puis une fois par semaine (76ᵉ amendement). */
export const jourDAlerte = (jours) => jours >= JOURS_NON_REVU && (jours - JOURS_NON_REVU) % 7 === 0;

/**
 * Une ligne par enseigne dont TOUTES les offres vérifiées ce jour sont restées sans lecture (site injoignable ou qui refuse),
 * les jours d'alerte. Aucun compteur à tenir : les jours se comptent depuis l'offre revue le plus récemment, en dates, donc
 * une lecture réussie remet à zéro et une collecte plus matinale que la veille ne répète rien.
 */
export function lignesNonLues({ verifications, actifs, temoins = new Map() }, maintenant = Date.now()) {
  const jour = (ms) => Math.floor(ms / 86_400_000);
  const lignes = [];
  for (const source of new Set(verifications.map((v) => v.deal.source))) {
    const lot = verifications.filter((v) => v.deal.source === source);
    if (temoins.get(source)?.length > 0 || !lot.every((v) => v.laisse)) continue;
    const jours = jour(maintenant) - jour(maintenant - Math.min(...lot.map((v) => v.deal.age)) * 86_400_000);
    if (!jourDAlerte(jours)) continue;
    const n = Math.max(actifs.get(source) ?? 0, lot.length);
    lignes.push(`⏳ ${source} : site non lu depuis ${jours} jours, ${n} ${n > 1 ? "offres gardées" : "offre gardée"} en ligne. Garder ou retirer ?`);
  }
  return lignes;
}

/** Tire `n` éléments au hasard, sans remise. */
export function tirer(liste, n, hasard = Math.random) {
  const copie = [...liste];
  for (let i = 0; i < Math.min(n, copie.length); i++) {
    const j = i + Math.floor(hasard() * (copie.length - i));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie.slice(0, n);
}

/** Garde-fou déclenché : plus de 25 % des actifs de la source expireraient. */
export const depasseGardeFou = (expirations, actifs) => expirations > actifs * PART_MAX_EXPIRATIONS;

/**
 * Source bloquée si au moins 3 des 5 témoins ne répondent pas 200 sur leur
 * page (stock et prix non regardés). Un témoin manquant compte comme un échec : sans preuve, on n'expire pas.
 */
export const temoinsKo = (decisions) => NB_TEMOINS - decisions.filter((d) => d === "page").length >= TEMOINS_KO;

/**
 * Absents de l'API (ABSENT_API) : disparu_enseigne si l'API trouve au moins 3 des
 * 5 témoins, inconclusif sinon. Rend les états des témoins. Modifie `lot`.
 */
export async function trancherAbsentsApi(source, lot, temoins, { ouvrirUrl, hasard = Math.random }) {
  const absents = lot.filter((v) => v.decision === ABSENT_API);
  if (absents.length === 0) return [];
  const regle = REGLES[source];
  const etats = [];
  let laisse = false;
  for (const t of tirer(temoins, NB_TEMOINS, hasard)) {
    const r = await ouvrirUrl(regle.api(t.lien));
    laisse ||= r.laisse === true;
    etats.push(classerApi(regle, r));
  }
  const apiFiable = etats.filter((e) => e === "trouve").length >= TEMOINS_API_OK;
  for (const v of absents) {
    if (apiFiable) v.decision = "disparu_enseigne";
    else {
      v.decision = laisse ? "inconclusif" : plafonnerDeal("inconclusif", v.deal);
      v.laisse = laisse;
      v.reponse = { ...v.reponse, erreur: "API produit : témoins non trouvés" };
    }
  }
  return etats;
}

/** Vérifie tous les candidats et applique le garde-fou. N'écrit rien. */
/**
 * Ouvre les fiches : les sites en parallèle, une fiche à la fois par site, plus anciennes d'abord. Chaque site a son
 * propre budget de temps ; ce qui n'est pas lu reste en ligne et passe en premier au run suivant.
 */
export async function visiter(candidats, { ouvrirUrl, maintenant = Date.now, budgetMs = BUDGET_SITE_MS }) {
  const depart = maintenant();
  const parSource = new Map();
  for (const d of candidats) parSource.set(d.source, [...(parSource.get(d.source) ?? []), d]);
  const horsBudget = {};
  const lots = await Promise.all(
    [...parSource].map(async ([source, lot]) => {
      const faites = [];
      for (const deal of lot) {
        if (maintenant() - depart >= Math.min(budgetMs, BUDGETS_PAR_SOURCE_MS[source] ?? Infinity)) {
          horsBudget[source] = lot.length - faites.length;
          break;
        }
        faites.push(await verifierDeal(deal, ouvrirUrl));
      }
      return faites;
    })
  );
  return { verifications: lots.flat(), horsBudget };
}

export async function evaluer({ candidats, actifs, temoins }, { ouvrirUrl, hasard = Math.random, ...visite }) {
  const { verifications, horsBudget } = await visiter(candidats, { ouvrirUrl, ...visite });
  const sources = {};
  for (const source of new Set(verifications.map((v) => v.deal.source))) {
    const lot = verifications.filter((v) => v.deal.source === source);
    const temoinsApi = await trancherAbsentsApi(source, lot, temoins.get(source) ?? [], { ouvrirUrl, hasard });
    // Lue avant ses 3 jours : pas encore candidate (31ᵉ amendement). Seule la preuve de présence compte ; le reste attend demain.
    // Sauf une offre du jour (`motif_jour`, 81ᵉ amendement) : sa fiche tranche aujourd'hui.
    for (const v of lot) {
      if (v.deal.motif_jour) continue;
      if (v.deal.age > JOURS_CANDIDAT || v.decision === "conserve" || v.decision === "inconclusif") continue;
      v.reponse = { ...v.reponse, erreur: `${v.decision} lu avant ${JOURS_CANDIDAT} jours, à confirmer au prochain run` };
      v.decision = "inconclusif";
      v.offre = null;
    }
    const prevues = lot.filter((v) => expire(v.decision)).length;
    const bilan = {
      actifs: actifs.get(source) ?? 0,
      candidats: lot.length,
      ...Object.fromEntries([...MOTIFS, "prix_mis_a_jour", "conserve", "inconclusif"].map((d) => [d, lot.filter((v) => v.decision === d).length])),
      gardeFou: depasseGardeFou(prevues, actifs.get(source) ?? 0),
      temoins: [],
      ...(temoinsApi.length > 0 ? { temoinsApi } : {}),
      bloquee: false,
    };
    if (bilan.gardeFou) {
      // Témoins : d'abord des offres que la collecte n'a pas elle-même mises en doute, s'il en reste assez.
      const possibles = temoins.get(source) ?? [];
      const surs = possibles.filter((t) => !t.motif_jour);
      for (const t of tirer(surs.length >= NB_TEMOINS ? surs : possibles, NB_TEMOINS, hasard)) {
        const reponse = await ouvrirUrl(t.lien);
        bilan.temoins.push(classerLien({ source, url: t.lien, reponse }));
      }
      bilan.bloquee = temoinsKo(bilan.temoins);
      // Offre du jour dont la fiche a été LUE (prix plein, rupture) : la lecture est la preuve, les témoins n'y ajoutent rien.
      if (bilan.bloquee) for (const v of lot) if (expire(v.decision) && !(v.deal.motif_jour && v.offre)) v.decision = "bloque_garde_fou";
      bilan.confirmees = lot.filter((v) => expire(v.decision)).length;
    }
    const duJour = lot.filter((v) => v.deal.motif_jour === BLOQUEE);
    if (duJour.length > 0) {
      bilan.bloqueesLues = duJour.length;
      bilan.bloqueesDouteuses = duJour.filter((v) => v.decision === "inconclusif" || v.decision === "bloque_garde_fou" || (v.decision === "conserve" && !v.offre)).length;
    }
    const horsTaxe = lot.filter((v) => v.reponse.erreur?.includes(MOTIF_HORS_TAXE)).length;
    if (horsTaxe > 0) bilan.horsTaxe = horsTaxe;
    sources[source] = bilan;
  }
  return { verifications, sources, horsBudget };
}

const expirees = (s) => (s.bloquee ? (s.confirmees ?? 0) : MOTIFS.reduce((n, m) => n + s[m], 0));
const tropInconclusif = (s) => s.candidats > 0 && s.inconclusif / s.candidats > PART_MAX_INCONCLUSIFS;

/** Message Discord, ou null si rien ne justifie une alerte. */
export function messageAlerte(sources) {
  const liste = Object.entries(sources);
  const total = liste.reduce((n, [, s]) => n + expirees(s), 0);
  const alerte =
    total > SEUIL_ALERTE_EXPIRATIONS || liste.some(([, s]) => s.gardeFou || tropInconclusif(s) || s.bloqueesDouteuses > 0 || s.horsTaxe > 0);
  if (!alerte) return null;
  const lignes = liste.map(([nom, s]) => {
    const taux = s.candidats ? Math.round((100 * s.inconclusif) / s.candidats) : 0;
    const motifs = s.bloquee ? `${expirees(s)} expiration` : MOTIFS.filter((m) => s[m] > 0).map((m) => `${s[m]} ${m}`).join(", ") || "0 expiration";
    const garde = s.bloquee ? " — SOURCE BLOQUÉE (témoins KO)" : s.gardeFou ? " — garde-fou déclenché, témoins OK" : "";
    const douteuses = s.bloqueesDouteuses > 0 ? ` — ${s.bloqueesDouteuses} expiration(s) prévue(s) sans fiche lisible, offre(s) conservée(s)` : "";
    const horsTaxe = s.horsTaxe > 0 ? ` — ${s.horsTaxe} fiche(s) sans prix toutes taxes comprises (${MOTIF_HORS_TAXE}), rien de changé` : "";
    return `• ${nom} : ${motifs} ; inconclusifs ${taux} %${garde}${douteuses}${horsTaxe}`;
  });
  return [`⚠️ fidwastafid — deals disparus : ${total} expiration(s)`, ...lignes].join("\n").slice(0, 2000);
}

/** Lève si l'alerte ne part pas ; l'URL du webhook n'est jamais dans l'erreur. */
export async function envoyerAlerte(message, webhook, envoyer = fetch) {
  if (!webhook) throw new Error("DISCORD_ALERTE_WEBHOOK absent : alerte non envoyée.");
  let res;
  try {
    res = await envoyer(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: message, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("Alerte Discord non envoyée (échec réseau).");
  }
  if (!res.ok) throw new Error(`Alerte Discord non envoyée (HTTP ${res.status}).`);
}
