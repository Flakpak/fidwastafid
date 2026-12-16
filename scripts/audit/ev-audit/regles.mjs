// ============================================================
// EV-AUDIT — règles de détection et de classement, FIXÉES AVANT L'ESSAI.
// Fonctions pures, sans réseau. Ne pas modifier après lecture des résultats.
//
// Classes (prompt EV-AUDIT) :
//   A = au moins une page ou un rayon d'événement de l'enseigne (navigation,
//       sitemap de l'enseigne, catégories de son API) ;
//   B = pas de page dédiée, mais un badge ou un libellé d'événement sur un
//       produit, dans le HTML ou l'API déjà utilisés par le pipeline ;
//   C = aucun signal.
// Indices (notés, jamais comptés pour la classe) : adresse de produit, article
// de blog, description de produit, texte d'accueil hors produit.
// Homonymes écartés : « solde » au singulier chez inwi (crédit téléphonique) ;
// « first aid » et « band-aid » (anglais, pas l'Aïd).
// ============================================================

const AVANT = "(?<![\\p{L}\\p{N}])";
const APRES = "(?![\\p{L}\\p{N}])";
const mot = (m) => `${AVANT}(?:${m})${APRES}`;

/** Mots-clés du prompt, appliqués au texte normalisé. */
export const EVENEMENTS = {
  soldes: new RegExp(`${mot("soldes?")}|تخفيضات`, "u"),
  ramadan: new RegExp("ramadan|رمضان", "u"),
  aid: new RegExp(`${mot("aid|eid")}|${mot("(?:ال)?عيد")}`, "u"),
  "black-friday": new RegExp("black ?friday|الجمعة البيضاء", "u"),
  rentree: new RegExp("rentree|الدخول المدرسي", "u"),
};

/** Autres libellés de campagne : notés tels quels, hors règles de classement. */
export const AUTRES_CAMPAGNES = new RegExp(
  `black ?week|white ?friday|cyber ?monday|${mot("noel")}|nouvel an|saint ?valentin|fete des|fete de|${mot("11 ?11")}|vente flash|ventes flash|destockage|anniversaire|mouloud|yennayer|${mot("mondial")}|${mot("can")} 20\\d\\d`,
  "u",
);

export function normaliser(texte) {
  let t = String(texte ?? "");
  if (/%[0-9a-f]{2}/i.test(t)) {
    try {
      t = decodeURIComponent(t);
    } catch {
      // adresse mal encodée : lue telle quelle
    }
  }
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-_+/.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Événements reconnus dans un texte, homonymes écartés. */
export function evenementsDe(texte, source) {
  let t = normaliser(texte);
  if (!t) return [];
  t = t.replace(/first ?aid|band ?aid/g, " ");
  if (source === "inwi") t = t.replace(new RegExp(mot("solde"), "gu"), " ");
  return Object.entries(EVENEMENTS)
    .filter(([, re]) => re.test(t))
    .map(([e]) => e);
}

export const campagneAutre = (texte) => AUTRES_CAMPAGNES.test(normaliser(texte));

export const extrait = (texte) => String(texte ?? "").replace(/\s+/g, " ").trim().slice(0, 200);

/** Nature d'une adresse : produit, article ou page (rayon, collection, page). */
export function natureAdresse(url, sitemap = "") {
  const s = normaliser(sitemap.split("/").pop());
  if (/sitemap (blogs?|posts?)\b|\b(post|blog) sitemap/.test(s)) return "article";
  if (/collections?\b|product cat|product tag|\bpages?\b|categor/.test(s)) return "page";
  if (/sitemap products?\b|\bproduct sitemap/.test(s)) return "produit";
  let chemin;
  try {
    chemin = new URL(url).pathname.toLowerCase();
  } catch {
    return "page";
  }
  if (/\/(blogs?|actualites?|news|articles?|magazine)(\/|$)/.test(chemin)) return "article";
  if (/\/(products?|produits?|product|shop\/product)\/./.test(chemin)) return "produit";
  if (/\/\d+[^/]*\.html$/.test(chemin) || /-\d{6,}(\.html)?$/.test(chemin)) return "produit";
  return "page";
}

/** Types de preuve qui portent la classe. */
export const PREUVES_S1 = ["page_menu", "page_sitemap", "categorie_api"];
export const PREUVES_S2 = ["badge_html", "titre_produit_html", "champ_produit_api"];

export function classer(preuves, inaccessible) {
  if (inaccessible) return "inaccessible";
  if (preuves.some((p) => PREUVES_S1.includes(p.type))) return "A";
  if (preuves.some((p) => PREUVES_S2.includes(p.type))) return "B";
  return "C";
}

/**
 * Parcourt un JSON : chaque chaîne avec son chemin de champ (indices de tableau
 * remplacés par []). `visite(chemin, valeur, parent)`.
 */
export function parcourir(valeur, visite, chemin = "", parent = null) {
  if (typeof valeur === "string") visite(chemin, valeur, parent);
  else if (Array.isArray(valeur)) valeur.forEach((v) => parcourir(v, visite, `${chemin}[]`, parent));
  else if (valeur && typeof valeur === "object") {
    for (const [k, v] of Object.entries(valeur)) parcourir(v, visite, chemin ? `${chemin}.${k}` : k, valeur);
  }
}

/** Champ JSON de produit : libellé compté (S2), ou seulement indice. */
export const champIndice = (chemin) => /desc|body|html|content|url|link|permalink|handle|slug|src|image|seo|meta/i.test(chemin);
