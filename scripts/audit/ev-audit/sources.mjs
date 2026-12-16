// ============================================================
// EV-AUDIT — les sources auditées et leurs points d'entrée, ceux que le
// pipeline lit déjà (apps/pipeline). `domaine` : seul domaine autorisé
// (sous-domaines compris). Decathlon et Bestmark : non audités
// (sourcesRetirees.mjs). ab-maroc et ambiance-design : délai long au second passage.
// ============================================================

import { readFileSync } from "node:fs";

const shopify = (domaine) => ({
  methode: "shopify (products.json)",
  domaine,
  accueil: `https://${domaine}/`,
  categories: [`https://${domaine}/collections.json?limit=250&page=1`, `https://${domaine}/collections.json?limit=250&page=2`],
  produits: [1, 2, 3, 4].map((p) => `https://${domaine}/products.json?limit=250&page=${p}`),
});

const woo = (domaine) => {
  const api = `https://${domaine}/wp-json/wc/store/v1/products`;
  return {
    methode: "WooCommerce Store API",
    domaine,
    accueil: `https://${domaine}/`,
    categories: [`${api}/categories?per_page=100&page=1`, `${api}/categories?per_page=100&page=2`],
    etiquettes: [`${api}/tags?per_page=100`],
    produits: [1, 2, 3, 4].map((p) => `${api}?on_sale=true&per_page=100&page=${p}`),
  };
};

const html = (domaine, accueil, pages, methode) => ({ methode, domaine, accueil, pagesHtml: pages });

const CARREFOUR_API = "https://backend.carrefour.ma/api/products?status=active&isPromotion=true&limit=100";

/** Sous-rayons Biougnach lus : un échantillon fixe de ceux du collecteur (SOUS_RAYONS). */
const BIOUGNACH = [75, 76, 21, 74, 13, 52, 15, 19, 6, 2, 38, 45, 41, 3];

const RAYONS_BRINGO = readFileSync(new URL("../../../apps/pipeline/bringo-categories.txt", import.meta.url), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l.startsWith("https://"))
  .filter((_, i) => i % 3 === 0);
const MAGASIN_BRINGO = "https://www.bringo.ma/fr_MA/store/carrefour-hypermarket-carrefour-sidi-maarouf/";

export const SOURCES = {
  "bringo-casablanca": html("bringo.ma", "https://www.bringo.ma/fr_MA/stores/carrefour-hypermarket", [MAGASIN_BRINGO, ...RAYONS_BRINGO], "HTML (rayons du magasin, sans paramètre)"),
  inwi: html("inwi.ma", "https://inwi.ma/particuliers", ["https://inwi.ma/particuliers/offres-du-moment"], "HTML (page Offres du moment)"),
  universparadiscount: html("universparadiscount.ma", "https://universparadiscount.ma/", [], "HTML (accueil)"),
  kiabi: shopify("kiabi.ma"),
  carrefour: {
    methode: "API JSON backend.carrefour.ma",
    domaine: "carrefour.ma",
    accueil: "https://carrefour.ma/",
    produits: [1, 2, 3].map((p) => `${CARREFOUR_API}&page=${p}`),
  },
  "ab-maroc": { ...woo("ab-maroc.com"), delaiLong: true },
  aswakassalam: woo("aswakassalam.com"),
  biougnach: {
    methode: "API JSON du site (FilterItemsAsync)",
    domaine: "biougnach.ma",
    accueil: "https://www.biougnach.ma/",
    produits: BIOUGNACH.map(
      (c) => `https://www.biougnach.ma/webapigw/api/v1/c/Catalog/FilterItemsAsync/?FamilyCode=0&CategoryCode=0&SubCategoryCode=${c}&OfferId=0&PageIndex=0&pageSize=1000&MaxPrice=0&MinPrice=0`,
    ),
  },
  guzelhome: shopify("guzelhome.ma"),
  monjouet: shopify("monjouet.ma"),
  vincicosmetique: shopify("vincicosmetique.ma"),
  mobilia: shopify("mobilia.ma"),
  "ambiance-design": { ...woo("ambiance-design.ma"), delaiLong: true },
  lematelas: woo("lematelas.com"),
  diamantine: html("diamantine.com", "https://diamantine.com/fr/", [], "HTML PrestaShop (accueil)"),
  "yves-rocher": { ...html("yves-rocher.ma", "https://www.yves-rocher.ma/", ["https://www.yves-rocher.ma/promotion_gd"], "HTML (pages promotion)") },
  excellence: html("excellence.ma", "https://excellence.ma/", ["https://excellence.ma/promotions"], "HTML PrestaShop (/promotions)"),
  electrobousfiha: html("electrobousfiha.com", "https://electrobousfiha.com/", ["https://electrobousfiha.com/promotions"], "HTML PrestaShop (/promotions)"),
};
