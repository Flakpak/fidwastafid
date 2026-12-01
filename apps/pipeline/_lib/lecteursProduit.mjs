// ============================================================
// FIDWASTAFID — Lecture d'un produit chez l'enseigne (lot SEO-2f, CONTRAT-V1
// §3, trente et unième amendement)
//
// Un lecteur par source : prix, prix barré, disponibilité d'UN produit, par
// l'API publique déjà utilisée par son scraper, à défaut par les données
// structurées de sa page. Fonctions pures (aucun réseau).
//
// Offre lue : { disponible, prix, barre }. `barre` null = pas de prix barré ;
// undefined = inconnu (la source ne permet pas de le savoir ici). `null` à la
// place de l'offre = illisible. Jamais de prix deviné.
// ============================================================

import { choisirVariante } from "../scraper-kiabi.mjs";
import { prixDepuisCentimes } from "./wooStoreApi.mjs";

/**
 * Sources SANS extraction fiable du prix d'UN produit : leurs deals expirent à
 * 7 jours sans être revus, si leur page répond 200.
 *
 * - bringo-casablanca : pas d'API produit publique. La passerelle du site
 *   (apigw-ma-live.bringo.ro) exige un jeton client (/customer/get-token) ; la
 *   page HTML mêle le prix du produit à ceux de dix produits similaires, et
 *   n'affiche plus aucun prix propre en rupture.
 */
export const SOURCES_SANS_EXTRACTION = new Set(["bringo-casablanca"]);

const nombre = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const json = (texte) => {
  try {
    return JSON.parse(texte);
  } catch {
    return null;
  }
};

/** Premier Offer du Product des données structurées d'une page. */
export function offreJsonLd(html) {
  for (const [, bloc] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const donnees = json(bloc);
    const noeuds = Array.isArray(donnees) ? donnees : [donnees, ...(donnees?.["@graph"] ?? [])];
    const produit = noeuds.find((n) => n?.["@type"] === "Product");
    const offre = [produit?.offers].flat()[0];
    if (offre) return offre;
  }
  return null;
}

/**
 * WooCommerce (ab-maroc, aswakassalam) : Store API `?slug=`, comme le scraper.
 * Un produit en rupture peut y être masqué : repli sur les données structurées
 * de la page, qui ne disent rien du prix barré (`undefined`).
 */
export function lireWoo(texteApi, html) {
  const produits = json(texteApi);
  const p = Array.isArray(produits) && produits.length === 1 ? produits[0] : null;
  if (p) {
    const prix = nombre(prixDepuisCentimes(p.prices?.price, p.prices?.currency_minor_unit));
    const regulier = nombre(prixDepuisCentimes(p.prices?.regular_price, p.prices?.currency_minor_unit));
    return { disponible: p.is_in_stock === true, prix, barre: p.on_sale === true ? regulier : null };
  }
  const offre = offreJsonLd(html);
  if (!offre) return null;
  return {
    disponible: /InStock$/.test(offre.availability ?? ""),
    prix: nombre(offre.price ?? [offre.priceSpecification].flat()[0]?.price),
    barre: undefined,
  };
}

/**
 * Kiabi (Shopify) : `/products/<handle>.js`, prix en centimes. Un produit a
 * plusieurs prix selon la taille : si une variante disponible porte encore le
 * prix de la fiche, c'est elle qui compte ; sinon la variante de l'offre, même
 * règle que le scraper (`choisirVariante`), à défaut la moins chère.
 */
export function lireKiabi(texteApi, prixFiche) {
  const p = json(texteApi);
  if (!p || !Array.isArray(p.variants) || p.variants.length === 0) return null;
  const variantes = p.variants.map((v) => ({
    available: v.available,
    price: nombre(v.price) === null ? null : v.price / 100,
    compare_at_price: nombre(v.compare_at_price) === null ? null : v.compare_at_price / 100,
  }));
  const dispo = variantes.filter((v) => v.available === true && v.price !== null);
  if (dispo.length === 0) return variantes.some((v) => v.available === true) ? null : { disponible: false, prix: null, barre: null };
  const v =
    dispo.find((x) => memePrix(x.price, prixFiche)) ??
    choisirVariante(variantes) ??
    dispo.reduce((a, b) => (a.price <= b.price ? a : b));
  // Shopify laisse parfois compare_at_price égal au prix : pas un prix barré.
  return { disponible: true, prix: v.price, barre: v.compare_at_price === v.price ? null : v.compare_at_price };
}

/** Carrefour : `/api/products/slug/<slug>`, même API que le scraper. */
export function lireCarrefour(texteApi) {
  const p = json(texteApi);
  if (!p?.slug) return null;
  return { disponible: p.status === "in_stock" && p.isActive !== false, prix: nombre(p.price), barre: nombre(p.crossedPrice) };
}

/** Univers Para Discount (PrestaShop) : attribut `data-product` de la page. */
export function lireUniversPara(html) {
  const brut = html.match(/\bdata-product="([^"]*)"/)?.[1];
  if (!brut) return null;
  const p = json(
    brut
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
  );
  if (!p) return null;
  return {
    disponible: p.availability !== "unavailable" && String(p.available_for_order) === "1" && Number(p.quantity) > 0,
    prix: nombre(p.price_amount),
    barre: p.has_discount === true ? nombre(p.price_without_reduction) : null,
  };
}

/** Égalité à 1 % près du prix de la fiche. */
export function memePrix(prix, prixFiche) {
  return Math.abs(prix - prixFiche) <= prixFiche * 0.01 + 1e-9;
}
