// SRC-9 — règles d'évaluation (fonctions pures), figées avant le premier envoi. Les règles du pipeline sont appelées telles quelles.
import { famille } from "../src-ht-2/analyse.mjs";
import { evaluerRemise } from "../../../packages/ingestion/lib/remise.mjs";
import { estEpuise } from "../../../packages/ingestion/lib/disponibilite.mjs";
import { termeNonNeuf } from "../../../packages/ingestion/lib/produitNeuf.mjs";
import { termePirate } from "../../../packages/ingestion/lib/produitPirate.mjs";
import { PLAFOND_ENSEIGNE } from "../../../packages/ingestion/lib/plafondInsertion.mjs";
import { clesPlates, clesProduit, indexerPrixAilleurs, prixBarreGonfle } from "../../../packages/ingestion/lib/prixBarreGonfle.mjs";
import { termeExclu } from "../../../packages/schemas/src/contenuExclu.ts";

export { PLAFOND_ENSEIGNE };
export const GRAINE = "SRC-9";
export const PART_MEME_RAPPORT = 0.3;
/** Mentions du prompt, plus larges que le filtre « neuf » du pipeline : à relire, dans le titre et dans la fiche. */
export const MENTIONS = /reconditionn\p{L}*|(?<!l['’])\boccasions?\b|comme neufs?|quasi[- ]?neufs?|sans bo[iî]te|\bimport(?:[ée]e?s?)?\b|sans garantie/giu;

/** Motif d'écart d'une promotion { titre, prix, barre, rayon, categorie, disponible }, dans l'ordre de l'insertion ; null si gardée. */
export function motif(p) {
  if (!(p.prix > 0)) return "prix_nul";
  if (!p.barre || p.barre <= p.prix) return "sans_prix_barre";
  if (termeExclu(p.titre, p.rayon, p.categorie)) return "contenu_exclu";
  if (termeNonNeuf({ textes: [p.titre, p.rayon], categorie: p.categorie })) return "non_neuf";
  if (termePirate({ textes: [p.titre, p.rayon], categorie: p.categorie })) return "pirate";
  if (estEpuise({ disponible: p.disponible })) return "epuise";
  const r = evaluerRemise(p.prix, p.barre, p.categorie);
  return r.retenu ? null : r.motif;
}

const ACCESSOIRE = /coques?\b|[ée]tuis?\b|housses?|pochettes?|c[âa]bles?|chargeurs?|verre tremp|protect|film\b|supports?|bracelets?|embouts?|adaptateur|pour (?:apple|galaxy|samsung|airpods|poussettes?|si[èe]ges?)|compatible/i;
/** Famille manquante d'un produit, ou null : celles de SRC-HT-2, puis montres, écouteurs, poussettes, sièges auto. */
export function familleManquante(titre, rayon = "") {
  const t = String(titre);
  if (/poussettes?\b/i.test(t) && !/^(?:sac|housse|organis|habillage|support|crochet|jouet|ombrelle|moustiquaire|chanceli|adaptateur|accessoire|protection|porte)/i.test(t)) return "poussette";
  if (/si[èe]ges?[- ]?(?:auto|voiture)|\bcosy\b|r[ée]hausseur (?:auto|voiture)|car ?seat/i.test(t) && !/^(?:housse|protection|miroir|protège|adaptateur|base|jouet|accessoire)/i.test(t)) return "siège auto";
  if (/smart ?watch|montres?\b|\bwatch\b/i.test(t) && !ACCESSOIRE.test(t)) return "montre";
  if (/[ée]couteurs?|earbuds?|\bbuds\b|airpods|earphones?|free ?(?:pods|buds)|(?:space|air|ear) ?buds/i.test(t) && !ACCESSOIRE.test(t)) return "écouteurs";
  const f = famille(t, rayon);
  return ["iPhone", "Samsung", "Xiaomi", "Honor", "Oppo", "Infinix", "Realme"].includes(f) ? `téléphone ${f}` : ["tablette", "PC portable", "console"].includes(f) ? f : null;
}

/** Rapports ancien prix / prix : la valeur la plus fréquente (au centième) et sa part. `alerte` : plus de 30 %, à partir de 10 offres. */
export function rapports(promos) {
  const v = promos.filter((p) => p.prix > 0 && p.barre > p.prix).map((p) => p.barre / p.prix);
  const t = v.reduce((m, x) => m.set(x.toFixed(2), (m.get(x.toFixed(2)) ?? 0) + 1), new Map());
  const [valeur, n] = [...t].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  // Indice complémentaire, sans effet sur la classe : prix arrondis après multiplication (fenêtre de ± 0,02).
  const voisins = v.length ? Math.max(...[...t.keys()].map((k) => v.filter((x) => Math.abs(x - Number(k)) <= 0.0201).length)) / v.length : 0;
  return { offres: v.length, valeur: valeur && Number(valeur), part: v.length ? n / v.length : 0, partVoisins: voisins, auDessusDuDouble: v.filter((x) => x > 2).length, alerte: v.length >= 10 && n / v.length > PART_MEME_RAPPORT };
}

/** Tirage reproductible de `n` éléments : mulberry32 sur la graine, d'après la clé triée. */
export function tirer(liste, n, graine, cle = (x) => x.lien) {
  let a = [...graine].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const alea = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const l = [...liste].sort((x, y) => (cle(x) < cle(y) ? -1 : 1));
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(alea() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l.slice(0, n);
}

/** Prix barrés gonflés d'une source d'après les prix en stock des autres ({ enseigne, titre, sku, ean, prix }) : règle du pipeline. */
export function gonfles(promos, autres) {
  const rows = autres.map((a, i) => ({ id: i, enseigne_id: 0, ...a }));
  const toutes = [...new Set(promos.flatMap((p) => clesPlates(clesProduit(p))))];
  const index = indexerPrixAilleurs(rows, toutes);
  return promos.map((p) => ({ p, g: prixBarreGonfle({ prixNormal: p.barre, cles: clesPlates(clesProduit(p)) }, index) })).filter((x) => x.g).map((x) => ({ ...x, ailleurs: rows[index.get(x.g.cle).produitId] }));
}
