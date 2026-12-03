// ============================================================
// FIDWASTAFID — SRC-HT-0, simulation (phase 3). NON BRANCHÉ AU PIPELINE.
//
// Lit les sources High-Tech jugées lisibles par l'audit et produit, SANS RIEN
// ÉCRIRE EN BASE, un JSON par site au format des deals du pipeline (titre,
// prix, prix_origine, remise, url, image, enseigne, catégorie proposée, EAN/
// SKU/marque, vendeur), en appliquant les règles existantes :
//   - remise 20–80 % (borne demandée par le lot ; le code du pipeline applique
//     aujourd'hui un minimum de 30 %, remise.mjs : les deux comptes sont donnés) ;
//   - contenu exclu (alcool, porc) : termeExclu de @fidwastafid/schemas ;
//   - plafond de 100 par enseigne, les plus fortes remises d'abord (parRemise) ;
//   - catégorie proposée : mapCategorie (mots-clés du titre, table CLS-1, rayon).
//
// Toutes les requêtes passent par client.ts (robots.txt, User-Agent déclaré,
// 40 requêtes par site, 2 s entre deux requêtes). Les pages déjà lues pendant
// l'exploration sont relues depuis le cache de l'audit : la simulation ne coûte
// aucune requête de plus quand le cache est plein.
//
// Usage : [AUDIT_ETAT=<dossier hors dépôt>] tsx scripts/audit/src-ht-0.ts [site...]
// Sortie : <AUDIT_ETAT>/simulation/<site>.json et un bilan sur la sortie standard.
// ============================================================

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lire, Refus, ETAT } from "./client.ts";
import { decoderTurbo, produitsShopify } from "./turbo-stream.ts";
import { termeExclu } from "../../packages/schemas/src/contenuExclu.ts";
import { mapCategorie } from "../../apps/pipeline/_lib/categoriser.mjs";
import { PLAFOND_ENSEIGNE } from "../../apps/pipeline/_lib/plafondInsertion.mjs";
import { SEUIL_REMISE_MIN_PCT } from "../../apps/pipeline/remise.mjs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON non typé servi par des sites tiers (audit ponctuel).
type Json = any;

const REMISE_MIN = 20;
const REMISE_MAX = 80;

/** Produit brut lu chez l'enseigne, avant toute règle. */
export type Brut = {
  titre: string;
  prix: number | null;
  prix_origine: number | null;
  url: string;
  image: string | null;
  marque: string | null;
  sku: string | null;
  ean: string | null;
  vendeur: string | null;
  disponible: boolean | null;
  /** Rayons / catégories d'origine chez l'enseigne. */
  rayons: string[];
};

/** high_tech : catégorie proposée « High-Tech » (règles CLS-1) ; rayon_high_tech : rayon High-Tech chez l'enseigne. */
type Deal = Brut & { enseigne: string; remise: number; categorie: string; high_tech: boolean; rayon_high_tech: boolean };
type Rejet = { regle: string; titre: string; remise: number | null; url: string };

/** `rayonHT` : le produit vient-il d'un rayon High-Tech de l'enseigne (indépendamment de la catégorie proposée) ? */
type Source = { site: string; enseigne: string; lire: () => Promise<Brut[]>; rayonHT: (b: Brut) => boolean };

const toujours = () => true;

// ---------- lecteurs ----------

const decoder = (s: string) =>
  s
    .replace(/&#8211;|&#8212;/g, "–")
    .replace(/&#8243;|&#8221;|&#8220;|&quot;/g, '"')
    .replace(/&#8217;|&#039;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();

/** WooCommerce Store API publique : /wp-json/wc/store/v1/products?on_sale=true. */
function woo(origine: string, pages: number[]): () => Promise<Brut[]> {
  return async () => {
    const out: Brut[] = [];
    for (const page of pages) {
      const r = await lire(`${origine}/wp-json/wc/store/v1/products?on_sale=true&per_page=100&page=${page}`);
      if (r.statut !== 200) break;
      for (const x of JSON.parse(r.corps)) {
        const m = 10 ** Number(x.prices.currency_minor_unit ?? 2);
        const prix = Number(x.prices.sale_price) / m;
        const reg = Number(x.prices.regular_price) / m;
        out.push({
          titre: decoder(x.name),
          prix: Number.isFinite(prix) && prix > 0 ? prix : null,
          prix_origine: Number.isFinite(reg) && reg > 0 ? reg : null,
          url: x.permalink,
          image: x.images?.[0]?.src ?? null,
          marque: (x.brands ?? []).map((b: Json) => decoder(b.name)).join(", ") || null,
          sku: x.sku || null,
          ean: null,
          vendeur: null,
          disponible: x.is_in_stock ?? null,
          rayons: (x.categories ?? []).map((c: Json) => c.slug),
        });
      }
    }
    return out;
  };
}

/** marjanemall.ma : produits embarqués dans le flux Next.js des pages rayon. */
function marjane(pages: string[]): () => Promise<Brut[]> {
  return async () => {
    const vus = new Map<string, Brut>();
    for (const url of pages) {
      const r = await lire(url);
      const h = r.corps.replace(/\\"/g, '"');
      const re =
        /\{"image":"([^"]*)","tags_infos":.{0,1200}?"url_key":"([^"]+)","id":"\d+","name":"([^"]+)","sku":"([^"]+)","price":([\d.]+),"oldPrice":([\d.]+|null),"seller_name":"([^"]*)".{0,400}?"brand_name":("[^"]*"|null).{0,200}?"listCategories":\[(\{[^\]]*\})\]/g;
      for (const m of h.matchAll(re)) {
        const cats = [...m[9].matchAll(/"item_category\d":"([^"]+)"/g)].map((c) => c[1].replace(/\\u0026/g, "&"));
        vus.set(m[4], {
          titre: decoder(m[3].replace(/\\u0026/g, "&")),
          prix: Number(m[5]),
          prix_origine: m[6] === "null" ? null : Number(m[6]),
          url: `https://www.marjanemall.ma/p/${m[2]}`,
          image: m[1] || null,
          marque: m[8] === "null" ? null : m[8].replace(/"/g, "") || null,
          sku: m[4],
          ean: null,
          vendeur: m[7].replace(/,$/, ""),
          disponible: null,
          rayons: cats.filter((c) => c !== "Default Category"),
        });
      }
    }
    return [...vus.values()];
  };
}

/** ultrapc.ma : JSON des pages liste PrestaShop (Accept: application/json), /promotions. */
function ultrapc(pages: number): () => Promise<Brut[]> {
  return async () => {
    const out: Brut[] = [];
    for (let n = 1; n <= pages; n++) {
      const r = await lire(`https://www.ultrapc.ma/promotions?resultsPerPage=100&page=${n}`, "application/json");
      if (r.statut !== 200) break;
      for (const x of JSON.parse(r.corps).products ?? []) {
        out.push({
          titre: decoder(x.name),
          prix: Number(x.price_amount) || null,
          prix_origine: Number(x.regular_price_amount) || null,
          url: x.url,
          image: x.cover?.large?.url ?? null,
          marque: x.manufacturer_name || null,
          sku: x.reference || null,
          // La référence UltraPC est souvent l'EAN (13 chiffres) : gardé seulement dans ce cas.
          ean: /^\d{13}$/.test(x.reference ?? "") ? x.reference : null,
          vendeur: null,
          // Lien panier absent = produit non commandable.
          disponible: x.add_to_cart_url ? true : false,
          rayons: [x.category_name].filter(Boolean),
        });
      }
    }
    return out;
  };
}

/** biougnach.ma : API JSON du site (webapigw), sous-catégories High-Tech du menu. */
const RAYONS_BIOUGNACH: Record<number, string> = {
  75: "smartphone", 76: "tablette", 91: "smart watch", 1098: "chargeur", 1114: "console",
  21: "tv", 1096: "casque ecouteurs", 74: "pc portable informatique", 95: "pc bureau informatique", 73: "imprimante informatique",
};
function biougnach(): () => Promise<Brut[]> {
  return async () => {
    const out: Brut[] = [];
    for (const [code, rayon] of Object.entries(RAYONS_BIOUGNACH)) {
      const r = await lire(
        `https://www.biougnach.ma/webapigw/api/v1/c/Catalog/FilterItemsAsync/?FamilyCode=0&CategoryCode=0&SubCategoryCode=${code}&OfferId=0&PageIndex=0&pageSize=1000&MaxPrice=0&MinPrice=0`,
        "application/json"
      );
      if (r.statut !== 200) continue;
      for (const x of JSON.parse(r.corps).data ?? []) {
        if (!x.isActiveItem) continue;
        out.push({
          titre: decoder(String(x.name).replace(/\s+/g, " ")),
          prix: Number(x.price) > 0 ? Number(x.price) : null,
          prix_origine: Number(x.oldPrice) > 0 ? Number(x.oldPrice) : null,
          // Route Angular « product/:id » ; l'identifiant attendu (id ou code) n'est pas confirmé.
          url: `https://www.biougnach.ma/product/${x.productCode}`,
          image: x.pictureFileName || null,
          marque: String(x.productInformation ?? "").split("|")[0] || null,
          sku: x.productCode || null,
          ean: null,
          vendeur: null,
          disponible: Number(x.availableStock) > 0,
          rayons: [rayon],
        });
      }
    }
    return out;
  };
}

/** electroplus.ma : Shopify Hydrogen, données du loader (turbo-stream) de /collections/promotions. */
function electroplus(pages: string[]): () => Promise<Brut[]> {
  return async () => {
    const out: Brut[] = [];
    for (const url of pages) {
      const r = await lire(url);
      for (const p of produitsShopify(decoderTurbo(r.corps))) {
        const v = p.selectedOrFirstAvailableVariant ?? {};
        const marque = (p.metafields ?? []).find((m: Json) => m?.key === "brand")?.value;
        out.push({
          titre: decoder(p.title),
          prix: Number(v.price?.amount) || null,
          prix_origine: Number(v.compareAtPrice?.amount) || null,
          url: `https://electroplus.ma/products/${p.handle}`,
          image: p.featuredImage?.url ?? null,
          marque: marque ? String(JSON.parse(marque)[0] ?? "") || null : null,
          sku: v.sku || null,
          ean: null,
          vendeur: null,
          disponible: v.availableForSale ?? null,
          rayons: ["promotions"],
        });
      }
    }
    return out;
  };
}

export const SOURCES: Source[] = [
  { site: "ultrapc.ma", enseigne: "UltraPC", lire: ultrapc(16), rayonHT: toujours },
  { site: "biougnach.ma", enseigne: "Biougnach", lire: biougnach(), rayonHT: toujours },
  {
    site: "electroplus.ma",
    enseigne: "Electroplus",
    // Catalogue mixte (électroménager + image et son) : High-Tech = catégorie proposée.
    rayonHT: (b) => mapCategorie("", b.titre, "", null) === "High-Tech",
    lire: electroplus([
      "https://electroplus.ma/collections/promotions",
      "https://electroplus.ma/collections/promotions?direction=next&cursor=eyJsYXN0X2lkIjo4MDU0NDgxNDIwMzUwLCJsYXN0X3ZhbHVlIjoiMTRpNzRjbnFpNzUiLCJvZmZzZXQiOjE5fQ%3D%3D",
    ]),
  },
  {
    site: "duga.ma",
    enseigne: "Duga",
    lire: woo("https://duga.ma", Array.from({ length: 19 }, (_, i) => i + 1)),
    // Informatique et image/son ; consommables d'impression et cartables hors High-Tech.
    rayonHT: (b) => !b.rayons.some((r) => /cartouche|encre|consommable|toner|papier|cartable|ruban/.test(r)),
  },
  { site: "osaka.ma", enseigne: "Osaka", lire: woo("https://osaka.ma", [1, 2, 8, 14, 19]), rayonHT: toujours },
  {
    site: "marjanemall.ma",
    enseigne: "Marjane Mall",
    rayonHT: (b) => b.rayons.some((r) => /t[ée]l[ée]phone|tv|son|photo|informatique|gaming|[ée]lectronique|objets connect/i.test(r)),
    lire: marjane(["telephone-objets-connectes", "tv-son-photo", "informatique-gaming"].map((r) => `https://www.marjanemall.ma/${r}`)),
  },
];

// ---------- règles ----------

const arrondi = (n: number) => Math.round(n * 10) / 10;

export function simuler(enseigne: string, bruts: Brut[], rayonHT: (b: Brut) => boolean = toujours) {
  const rejets: Rejet[] = [];
  const candidats: Deal[] = [];
  const rejeter = (regle: string, b: Brut, remise: number | null) => rejets.push({ regle, titre: b.titre, remise, url: b.url });
  for (const b of bruts) {
    if (b.prix == null || b.prix_origine == null || b.prix_origine <= b.prix) {
      rejeter("prix barré absent ou incohérent", b, null);
      continue;
    }
    const remise = arrondi((1 - b.prix / b.prix_origine) * 100);
    if (remise < REMISE_MIN) {
      rejeter(`remise < ${REMISE_MIN} %`, b, remise);
      continue;
    }
    if (remise > REMISE_MAX) {
      rejeter(`remise > ${REMISE_MAX} %`, b, remise);
      continue;
    }
    const rayon = b.rayons.join(" ");
    const categorie = mapCategorie("", b.titre, rayon, null) ?? "Autre";
    const terme = termeExclu(b.titre, rayon, categorie);
    if (terme) {
      rejeter(`contenu exclu (${terme})`, b, remise);
      continue;
    }
    candidats.push({ ...b, enseigne, remise, categorie, high_tech: categorie === "High-Tech", rayon_high_tech: rayonHT(b) });
  }
  // Plafond par enseigne : les plus fortes remises d'abord (comme parRemise du pipeline).
  candidats.sort((a, b) => b.remise - a.remise);
  const retenus = candidats.slice(0, PLAFOND_ENSEIGNE);
  for (const d of candidats.slice(PLAFOND_ENSEIGNE)) rejeter(`plafond ${PLAFOND_ENSEIGNE} par enseigne`, d, d.remise);
  return { retenus, rejets, candidats };
}

// ---------- exécution ----------

if (process.argv[1]?.endsWith("src-ht-0.ts")) {
  const filtre = process.argv.slice(2);
  const sortie = join(ETAT, "simulation");
  mkdirSync(sortie, { recursive: true });
  for (const s of SOURCES.filter((x) => filtre.length === 0 || filtre.includes(x.site))) {
    let bruts: Brut[];
    try {
      bruts = await s.lire();
    } catch (e: Json) {
      console.log(`${s.site} : lecture impossible (${e instanceof Refus ? "refus" : "échec"} : ${e.message})`);
      continue;
    }
    const { retenus, rejets, candidats } = simuler(s.enseigne, bruts, s.rayonHT);
    const parRegle: Record<string, number> = {};
    for (const r of rejets) parRegle[r.regle] = (parRegle[r.regle] ?? 0) + 1;
    const bilan = {
      site: s.site,
      lus: bruts.length,
      en_promo: bruts.filter((b) => b.prix != null && b.prix_origine != null && b.prix_origine > b.prix).length,
      dans_bornes_20_80: candidats.length + (parRegle[`contenu exclu`] ?? 0),
      au_moins_seuil_pipeline: candidats.filter((d) => d.remise >= SEUIL_REMISE_MIN_PCT).length,
      categorie_high_tech_dans_bornes: candidats.filter((d) => d.high_tech).length,
      rayon_high_tech_dans_bornes: candidats.filter((d) => d.rayon_high_tech).length,
      rayon_high_tech_dans_bornes_disponibles: candidats.filter((d) => d.rayon_high_tech && d.disponible !== false).length,
      retenus: retenus.length,
      retenus_categorie_high_tech: retenus.filter((d) => d.high_tech).length,
      retenus_rayon_high_tech: retenus.filter((d) => d.rayon_high_tech).length,
      retenus_indisponibles: retenus.filter((d) => d.disponible === false).length,
      categories_retenus: retenus.reduce<Record<string, number>>((acc, d) => ((acc[d.categorie] = (acc[d.categorie] ?? 0) + 1), acc), {}),
      rejets_par_regle: parRegle,
      // Échantillon d'audit : 10 produits High-Tech disponibles, remises réparties (pas seulement les plus fortes).
      echantillon: (() => {
        const ht = candidats.filter((d) => d.rayon_high_tech && d.disponible !== false);
        const pas = Math.max(1, Math.floor(ht.length / 10));
        return ht.filter((_, i) => i % pas === 0).slice(0, 10).map((d) => ({ titre: d.titre, prix: d.prix, prix_origine: d.prix_origine, remise: d.remise, disponible: d.disponible, marque: d.marque, sku: d.sku, ean: d.ean, vendeur: d.vendeur, image: d.image, url: d.url }));
      })(),
      exemples: retenus.slice(0, 5).map((d) => ({ titre: d.titre, prix: d.prix, prix_origine: d.prix_origine, remise: d.remise, categorie: d.categorie, vendeur: d.vendeur, url: d.url })),
    };
    writeFileSync(join(sortie, `${s.site}.json`), JSON.stringify({ bilan, retenus, rejets }, null, 1));
    console.log(JSON.stringify(bilan, null, 1));
  }
}
