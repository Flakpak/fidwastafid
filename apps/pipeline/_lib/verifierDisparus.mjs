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

import { requeter } from "../robots.mjs";
import { apiCarrefour, slugCarrefour } from "./lienCarrefour.mjs";
import { ecrireAvecTrace } from "./ficheProduit.mjs";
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
  lireYvesRocher,
  ficheProduitPrestashop,
  lireWoo,
  memePrix,
  SOURCES_SANS_EXTRACTION,
} from "./lecteursProduit.mjs";
import { SOURCES_CRON, SOURCE_SQL } from "./publicationAuto.mjs";
import { SOURCES_SRC5 } from "./sourcesSrc5.mjs";

export const JOURS_CANDIDAT = 3;
export const JOURS_SANS_EXTRACTION = 7;
export const JOURS_NON_REVU = 21;
export const PLAFOND_VERIFICATIONS = 300;
export const DELAI_MS = 10_000;
/** Intervalle minimal entre deux requêtes d'un même domaine. */
export const INTERVALLE_DEFAUT_MS = 1_000;
export const INTERVALLES_MS = { "kiabi.ma": 3_000 };
/** 429 consécutifs sur un domaine : on l'abandonne pour ce run. */
export const MAX_429 = 3;
/** Attente après un 429 sans Retry-After ; au-delà du plafond, domaine abandonné. */
export const ATTENTE_429_MS = 10_000;
export const RETRY_AFTER_MAX_MS = 120_000;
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
      lire: ({ html }) => lirePrestashop(html),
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

const hote = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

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

/** Un inconclusif n'est conservé que 21 jours. */
export const plafonner = (decision, age) =>
  decision === "inconclusif" && age > JOURS_NON_REVU ? "non_revu_21j" : decision;

export const MOTIFS = ["disparu_enseigne", "rupture", "promo_terminee", "non_revu_7j", "non_revu_21j"];
export const expire = (decision) => MOTIFS.includes(decision);

/** Vérifie un deal : lien, puis offre. Ne lève jamais. */
export async function verifierDeal(deal, ouvrirUrl, sansExtraction = SOURCES_SANS_EXTRACTION) {
  const regle = REGLES[deal.source];
  const reponse = await ouvrirUrl(deal.lien);
  const verifieLe = new Date().toISOString();
  const lien = classerLien({ source: deal.source, url: deal.lien, reponse });
  const rendre = (decision, offre = null, erreur = reponse.erreur) => ({
    deal,
    verifieLe,
    reponse: { ...reponse, erreur },
    offre,
    decision: plafonner(decision, deal.age),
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

/** Un GET par le client unique (robots.txt, User-Agent), redirections suivies. Ne lève jamais : toute panne devient `erreur`. */
export async function ouvrir(url, envoyer = requeter) {
  try {
    const res = await envoyer(url, {
      method: "GET",
      signal: AbortSignal.timeout(DELAI_MS),
    });
    const retryAfter = res.headers?.get?.("retry-after") ?? null;
    if (res.status !== 200) {
      await res.body?.cancel();
      return { code: res.status, urlFinale: res.url || url, retryAfter };
    }
    return { code: 200, urlFinale: res.url || url, texte: await res.text() };
  } catch (err) {
    return { erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message ?? "erreur réseau") };
  }
}

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Retry-After (secondes ou date HTTP) en millisecondes ; null si absent ou illisible. */
export function delaiRetryAfter(valeur, maintenant) {
  if (!valeur) return null;
  if (/^\d+$/.test(valeur.trim())) return Number(valeur) * 1000;
  const date = Date.parse(valeur);
  return Number.isNaN(date) ? null : Math.max(0, date - maintenant);
}

/**
 * Ouvreur à débit limité : intervalle minimal par domaine, une seule requête à
 * la fois par domaine ; les domaines avancent en parallèle. Un 429 attend
 * Retry-After puis réessaie ; après 3 réponses 429 consécutives, ou une attente
 * demandée trop longue, le domaine est abandonné pour ce run.
 */
export function creerOuvreur({ envoyer = requeter, pause = attendre, maintenant = Date.now, intervalles = INTERVALLES_MS } = {}) {
  const files = new Map();
  const etats = new Map();
  return (url) => {
    const domaine = hote(url);
    if (!etats.has(domaine)) etats.set(domaine, { pasAvant: -Infinity, consecutifs: 0, arrete: false });
    const etat = etats.get(domaine);
    const tache = async () => {
      for (;;) {
        if (etat.arrete) return { erreur: "domaine abandonné pour ce run (429)" };
        const reste = etat.pasAvant - maintenant();
        if (reste > 0) await pause(reste);
        const debut = maintenant();
        const reponse = await ouvrir(url, envoyer);
        etat.pasAvant = debut + (intervalles[domaine] ?? INTERVALLE_DEFAUT_MS);
        if (reponse.code !== 429) {
          etat.consecutifs = 0;
          return reponse;
        }
        etat.consecutifs++;
        const attente = delaiRetryAfter(reponse.retryAfter, maintenant()) ?? ATTENTE_429_MS;
        if (etat.consecutifs >= MAX_429 || attente > RETRY_AFTER_MAX_MS) etat.arrete = true;
        else etat.pasAvant = Math.max(etat.pasAvant, maintenant() + attente);
      }
    };
    const suite = (files.get(domaine) ?? Promise.resolve()).then(tache);
    files.set(domaine, suite);
    return suite;
  };
}

/**
 * Publiés actifs scrapés, avec lien : les candidats (plus anciens d'abord,
 * plafonnés), le nombre d'actifs par source et les témoins possibles.
 */
export async function chargerCandidats(client) {
  const { rows } = await client.query(
    `with base as (
       select d.id, d.public_id, d.enseigne_id, d.titre, d.lien, d.vu_le, d.statut, (${SOURCE_SQL}) as source,
              d.prix_promo, d.prix_normal, d.categorie, d.date_fin::text as date_fin,
              d.submitter_id is not null as soumis,
              extract(epoch from now() - d.vu_le)::float8 / 86400 as age
         from deals d
         left join enseignes e on e.id = d.enseigne_id
        where d.statut = 'publie' and d.supprime_le is null
          and (d.date_fin is null or d.date_fin >= public.jour_maroc())
     )
     select * from base where source = any($1::text[]) order by vu_le, id`,
    [SOURCES_CRON]
  );
  return selectionner(rows.map((r) => ({ ...r, id: String(r.id), prix: Number(r.prix_promo) })));
}

/** Partie pure de la sélection : communauté, sans lien et domaine inattendu exclus. */
export function selectionner(deals) {
  const verifiables = deals.filter((d) => {
    const regle = REGLES[d.source];
    if (d.soumis || !d.lien || !regle) return false;
    try {
      return /^https?:$/.test(new URL(d.lien).protocol) && hote(d.lien) === regle.hote;
    } catch {
      return false;
    }
  });
  const actifs = new Map();
  for (const d of deals) if (!d.soumis) actifs.set(d.source, (actifs.get(d.source) ?? 0) + 1);
  const candidats = verifiables
    .filter((d) => d.age > JOURS_CANDIDAT)
    .sort((a, b) => b.age - a.age);
  const temoins = new Map();
  for (const d of verifiables) {
    if (d.age < 2) temoins.set(d.source, [...(temoins.get(d.source) ?? []), d]);
  }
  return { candidats: candidats.slice(0, PLAFOND_VERIFICATIONS), totalCandidats: candidats.length, actifs, temoins };
}

/** Ligne du résumé Discord si le plafond reporte des vérifications, sinon null. */
export function messageReportees({ candidats, totalCandidats }) {
  const reportees = totalCandidats - candidats.length;
  return reportees > 0
    ? `⏸️ Vérification des disparus : ${totalCandidats} candidats, plafond de ${PLAFOND_VERIFICATIONS}, ${reportees} reporté(s) au prochain run.`
    : null;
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
  for (const t of tirer(temoins, NB_TEMOINS, hasard)) etats.push(classerApi(regle, await ouvrirUrl(regle.api(t.lien))));
  const apiFiable = etats.filter((e) => e === "trouve").length >= TEMOINS_API_OK;
  for (const v of absents) {
    if (apiFiable) v.decision = "disparu_enseigne";
    else {
      v.decision = plafonner("inconclusif", v.deal.age);
      v.reponse = { ...v.reponse, erreur: "API produit : témoins non trouvés" };
    }
  }
  return etats;
}

/**
 * Relevés de prix tirés des offres lues (lot SEO-5a), par source : rien de plus
 * que ce que la vérification a lu. Une offre sans prix n'est pas un relevé.
 */
export function relevesVerification(verifications) {
  const parSource = new Map();
  for (const { deal, offre } of verifications) {
    if (!(offre?.prix > 0) || !deal.lien || !deal.enseigne_id) continue;
    const lot = parSource.get(deal.source) ?? { enseigneId: Number(deal.enseigne_id), releves: [] };
    lot.releves.push({
      titre: deal.titre,
      prix: offre.prix,
      prixNormal: offre.barre ?? null,
      disponible: offre.disponible !== false,
      lien: deal.lien,
      ean: offre.ean ?? null,
      sku: offre.sku ?? null,
      marque: offre.marque ?? null,
    });
    parSource.set(deal.source, lot);
  }
  return parSource;
}

/** Vérifie tous les candidats et applique le garde-fou. N'écrit rien. */
export async function evaluer({ candidats, actifs, temoins }, { ouvrirUrl, hasard = Math.random }) {
  const verifications = await Promise.all(candidats.map((deal) => verifierDeal(deal, ouvrirUrl)));
  const sources = {};
  for (const source of new Set(verifications.map((v) => v.deal.source))) {
    const lot = verifications.filter((v) => v.deal.source === source);
    const temoinsApi = await trancherAbsentsApi(source, lot, temoins.get(source) ?? [], { ouvrirUrl, hasard });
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
      for (const t of tirer(temoins.get(source) ?? [], NB_TEMOINS, hasard)) {
        const reponse = await ouvrirUrl(t.lien);
        bilan.temoins.push(classerLien({ source, url: t.lien, reponse }));
      }
      bilan.bloquee = temoinsKo(bilan.temoins);
      if (bilan.bloquee) for (const v of lot) if (expire(v.decision)) v.decision = "bloque_garde_fou";
    }
    sources[source] = bilan;
  }
  return { verifications, sources };
}

/** Applique les décisions et trace chaque vérification. Dans la transaction de l'appelant. */
export async function appliquer(client, verifications) {
  const bilan = { expirations: 0, misesAJour: 0, revus: 0 };
  for (const { deal, reponse, offre, decision, verifieLe } of verifications) {
    let prix = [null, null, null, null];
    if (expire(decision)) {
      // `vu_le` relu : un deal revu pendant le run n'expire pas.
      const { rowCount } = await client.query(
        `update deals
            set statut = 'expire', motif_expiration = $2, updated_at = now()
          where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null
            and vu_le < now() - make_interval(days => $3)`,
        [deal.id, decision, JOURS_CANDIDAT]
      );
      bilan.expirations += rowCount;
    } else if (decision === "prix_mis_a_jour") {
      prix = [deal.prix_promo, offre.prix, deal.prix_normal, offre.barre];
      // Même écriture que le scraper : prix, vu_le et trace dans journal_audit.
      await ecrireAvecTrace(
        client,
        { ...deal },
        { prix: offre.prix, prixNormal: offre.barre, dateFin: deal.date_fin },
        deal.statut,
        "maj_prix"
      );
      bilan.misesAJour++;
    }
    // Conservé SUR PREUVE (offre lue) : présent à la source, donc revu. Comme
    // `marquerReleves`, seule vu_le change : ni le prix, ni updated_at.
    else if (decision === "conserve" && offre) {
      const { rowCount } = await client.query(
        `update deals set vu_le = greatest(vu_le, $2::timestamptz)
          where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null`,
        [deal.id, verifieLe]
      );
      bilan.revus += rowCount;
    }
    await client.query(
      `insert into verifications_liens
         (deal_id, url, code_http, url_finale, decision, erreur, ancien_prix, nouveau_prix, ancien_prix_normal, nouveau_prix_normal,
          ancien_vu_le)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [deal.id, deal.lien, reponse.code ?? null, reponse.urlFinale ?? null, decision, reponse.erreur ?? null, ...prix, deal.vu_le ?? null]
    );
  }
  return bilan;
}

const expirees = (s) => (s.bloquee ? 0 : MOTIFS.reduce((n, m) => n + s[m], 0));
const tropInconclusif = (s) => s.candidats > 0 && s.inconclusif / s.candidats > PART_MAX_INCONCLUSIFS;

/** Message Discord, ou null si rien ne justifie une alerte. */
export function messageAlerte(sources) {
  const liste = Object.entries(sources);
  const total = liste.reduce((n, [, s]) => n + expirees(s), 0);
  const alerte =
    total > SEUIL_ALERTE_EXPIRATIONS || liste.some(([, s]) => s.gardeFou || tropInconclusif(s));
  if (!alerte) return null;
  const lignes = liste.map(([nom, s]) => {
    const taux = s.candidats ? Math.round((100 * s.inconclusif) / s.candidats) : 0;
    const motifs = s.bloquee ? "0 expiration" : MOTIFS.filter((m) => s[m] > 0).map((m) => `${s[m]} ${m}`).join(", ") || "0 expiration";
    const garde = s.bloquee ? " — SOURCE BLOQUÉE (témoins KO)" : s.gardeFou ? " — garde-fou déclenché, témoins OK" : "";
    return `• ${nom} : ${motifs} ; inconclusifs ${taux} %${garde}`;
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
