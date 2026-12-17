// ============================================================
// FIDWASTAFID — Lien produit carrefour.ma (correctif du 01/12/2026)
//
// Format réel : /produit/?produit=<slug>. Jusqu'au 01/12/2026 le scraper
// écrivait /produits/<slug>, qui répond 404 et affiche l'accueil.
//
// La page est rendue côté client : elle répond 200 quel que soit le slug, et
// son HTML ne contient pas le produit. Seule l'API dit s'il existe.
// ============================================================

export const lienCarrefour = (slug) => `https://carrefour.ma/produit/?produit=${encodeURIComponent(slug)}`;
export const apiCarrefour = (slug) => `https://backend.carrefour.ma/api/products/slug/${encodeURIComponent(slug)}`;

/** Slug d'un lien, ancien ou nouveau format ; null si ce n'est pas une page produit. */
export function slugCarrefour(lien) {
  let u;
  try {
    u = new URL(lien);
  } catch {
    return null;
  }
  if (!/^(www\.)?carrefour\.ma$/i.test(u.hostname)) return null;
  if (/^\/produit\/?$/.test(u.pathname)) return u.searchParams.get("produit") || null;
  const ancien = /^\/produits\/([^/]+)\/?$/.exec(u.pathname)?.[1];
  return ancien ? decodeURIComponent(ancien) : null;
}

/** L'ancien format, et lui seul. */
export const estAncienLien = (lien) => /^https:\/\/(www\.)?carrefour\.ma\/produits\/[^/?]+\/?$/i.test(lien ?? "");

/**
 * Colonne SQL `lien` ramenée au nouveau format. L'empreinte d'un produit est son
 * lien : sans cela, une fiche expirée à l'ancien lien ne serait plus reconnue,
 * et le produit aurait une seconde URL (vingt-cinquième amendement).
 */
export const lienCanoniqueSql = (colonne) =>
  `regexp_replace(${colonne}, '^https://(www\\.)?carrefour\\.ma/produits/([^/?]+)/?$', 'https://carrefour.ma/produit/?produit=\\2')`;
