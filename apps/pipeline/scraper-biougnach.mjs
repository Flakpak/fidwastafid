// ============================================================
// FIDWASTAFID — Scraper biougnach.ma (API JSON du site)
// Lot SRC-HT-1, CONTRAT-V1 §3, quarante-deuxième amendement.
//
// Cible : l'API que le site appelle pour ses propres pages rayon,
// GET /webapigw/api/v1/c/Catalog/FilterItemsAsync/?…&SubCategoryCode=<code>
// (audit SRC-HT-0). Une requête par sous-rayon, tout le rayon en une page.
// Sous-rayons : ceux du menu du site (Catalog/GetPageDescription, relevé du
// 03/12/2026), high-tech et électroménager. Batteries de cuisine, tables à
// repasser, consommables et bagagerie : hors périmètre.
//
// Champs : price, oldPrice (-1 = pas de prix barré), isDiscount,
// availableStock (0 = épuisé), isActiveItem, productCode (référence
// fabricant), catalogBrand.brand, subCategory.subCategoryName (catégorie :
// table CLS-1 « biougnach », prioritaire sur les mots-clés du titre).
// Lien produit : /shop/product/<code en base64, encodé deux fois>, la forme
// des liens du site lui-même (bannières de l'accueil).
// ============================================================

import { pathToFileURL } from "node:url";
import { categorieOrigine, SEPARATEUR_ORIGINES } from "./_lib/categories-origine.mjs";
import { mapCategorie } from "./_lib/categoriser.mjs";
import { construire, creerLecteur, decoderTitre, ecrireSortie } from "./_lib/sourceHighTech.mjs";

export const SOURCE = "biougnach";
const API = "https://www.biougnach.ma/webapigw/api/v1/c/Catalog";

/** Sous-rayons lus (code SubCategoryCode → libellé du menu, pour le journal). */
export const SOUS_RAYONS = {
  // High-tech
  75: "Téléphones", 76: "Tablettes", 91: "Smart watches", 1098: "Chargeurs & alimentation", 1114: "Consoles de jeux",
  21: "TV", 1096: "Casques & écouteurs", 74: "PC portables", 95: "PC bureau", 73: "Imprimantes",
  79: "Souris", 80: "Claviers", 1104: "Stockage",
  // Électroménager : confort maison, soin du linge, beauté
  13: "Climatiseurs", 53: "Ventilateurs", 14: "Chauffe-eau", 52: "Aspirateurs", 15: "Chauffage",
  49: "Fers à repasser", 1113: "Défroisseurs", 58: "Rasoirs & tondeuses", 56: "Lisseurs", 55: "Sèche-cheveux",
  // Gros électroménager
  1: "Plaques de cuisson", 25: "Cuisinières", 2: "Fours", 4: "Hottes", 28: "Combinés", 24: "Congélateurs",
  19: "Réfrigérateurs", 8: "Sèche-linge", 7: "Lave-vaisselle", 6: "Machines à laver",
  // Petit électroménager
  39: "Presse-agrumes", 51: "Toasters", 2118: "Extracteurs", 46: "Centrifugeuses", 40: "Blenders", 38: "Cafetières",
  65: "Bouilloires", 45: "Friteuses", 2117: "Réchauds", 2138: "Pop-corn", 44: "Barbecues", 93: "Pétrins",
  47: "Paninis & crêpières", 92: "Mixeurs plongeants", 43: "Batteurs", 3: "Micro-ondes", 1108: "Mini-fours",
  48: "Hachoirs", 2122: "Mini-hachoirs", 41: "Robots", 68: "Moulins", 42: "Cuiseurs vapeur",
};

export const urlRayon = (code) =>
  `${API}/FilterItemsAsync/?FamilyCode=0&CategoryCode=0&SubCategoryCode=${code}&OfferId=0&PageIndex=0&pageSize=1000&MaxPrice=0&MinPrice=0`;

/** Lien de la fiche, comme le site les écrit : base64 du code, encodé deux fois. */
export const lienProduit = (code) =>
  `https://www.biougnach.ma/shop/product/${encodeURIComponent(encodeURIComponent(Buffer.from(String(code)).toString("base64")))}`;

/** Code produit d'un lien de fiche (inverse de lienProduit), ou null. */
export function codeDepuisLien(url) {
  try {
    const m = /\/shop\/product\/([^/?#]+)/.exec(new URL(url).pathname);
    return m ? Buffer.from(decodeURIComponent(decodeURIComponent(m[1])), "base64").toString() || null : null;
  } catch {
    return null;
  }
}

const nombre = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Articles d'un sous-rayon → { deals, releves, rejets }. Pure. */
export function parseArticles(articles) {
  const deals = [];
  const releves = [];
  const rejets = [];
  for (const a of articles ?? []) {
    const titre = decoderTitre(a?.name);
    if (a?.isActiveItem === false) {
      rejets.push({ nom: titre, raison: "article inactif" });
      continue;
    }
    const origines = [a?.subCategory?.subCategoryName, a?.category?.categoryName].map(decoderTitre).filter(Boolean);
    const remise = a?.isDiscount === true;
    const { deal, releve, rejet } = construire(
      {
        titre,
        prix: nombre(a?.price),
        // Prix barré seulement si le site affiche la remise.
        prixNormal: remise ? nombre(a?.oldPrice) : null,
        lien: a?.productCode ? lienProduit(a.productCode) : null,
        photo: a?.pictureFileName || null,
        disponible: typeof a?.availableStock === "number" ? a.availableStock > 0 : null,
        ean: null,
        sku: a?.productCode || null,
        marque: a?.catalogBrand?.brand ? decoderTitre(a.catalogBrand.brand) : null,
        origines,
        // Le sous-rayon Biougnach est sûr (chaque article est rangé par le site) :
        // il prime sur les mots-clés du titre (« lave-vaisselle » n'est pas de la
        // vaisselle, une cafetière n'est pas du café). Sous-rayon inconnu : règles CLS-1.
        categorie: categorieOrigine(SOURCE, origines) ?? mapCategorie("", titre, origines.join(" "), { source: SOURCE, origines }),
        dateFin: a?.isFlashSale === true && a?.flashSaleEnd ? String(a.flashSaleEnd).slice(0, 10) : null,
      },
      SEPARATEUR_ORIGINES
    );
    if (releve) releves.push(releve);
    if (deal) deals.push(deal);
    else rejets.push({ nom: titre, raison: rejet });
  }
  return { deals, releves, rejets };
}

async function main() {
  const lire = creerLecteur();
  const deals = [];
  const releves = [];
  const vus = new Set();
  let lus = 0;
  let rejets = 0;
  let echecs = 0;
  const codes = Object.keys(SOUS_RAYONS);
  for (const code of codes) {
    let articles;
    try {
      articles = JSON.parse((await lire(urlRayon(code))).texte)?.data ?? [];
    } catch (err) {
      echecs++;
      console.log(`   ::warning::sous-rayon ${code} (${SOUS_RAYONS[code]}) en échec : ${err.message}`);
      // Rien lu du tout sur les premiers sous-rayons : la source ne répond pas.
      if (echecs >= 3 && lus === 0) {
        console.error("❌ 3 sous-rayons en échec, aucun article lu.");
        process.exit(1);
      }
      // Site laissé pour ce run (refus, attente trop longue) ou signature impossible : aucun autre sous-rayon.
      if (err.abandon) {
        if (lus === 0) process.exit(1);
        break;
      }
      continue;
    }
    // Un article peut être rangé dans deux sous-rayons : lu une fois.
    const nouveaux = articles.filter((a) => a?.productCode && !vus.has(a.productCode));
    nouveaux.forEach((a) => vus.add(a.productCode));
    const r = parseArticles(nouveaux);
    lus += nouveaux.length;
    rejets += r.rejets.length;
    deals.push(...r.deals);
    releves.push(...r.releves);
    console.log(`📄 ${SOUS_RAYONS[code]} (${code}) : ${articles.length} article(s) | ${r.deals.length} remisé(s)`);
  }
  ecrireSortie({ source: SOURCE, enseigne: SOURCE, deals, releves, lus, rejets, finCatalogue: echecs === 0, interrompu: echecs > 0 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
