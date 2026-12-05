// ============================================================
// FIDWASTAFID — Commun aux scrapers des sources high-tech (lot SRC-HT-1,
// CONTRAT-V1 §3, quarante-deuxième amendement). Seule Biougnach est activée :
// Duga, UltraPC et Marjane Mall renvoient 403 sur robots.txt depuis les
// runners GitHub (essai du 05/12/2026), elles ne sont pas collectées.
//
// Toutes les requêtes passent par le client unique (robots.mjs : robots.txt
// avant chaque requête, User-Agent déclaré, blocage = domaine suspendu et
// alerte Discord). Une requête toutes les 2 s au moins par source.
// ============================================================

import { mkdirSync } from "node:fs";
import { ecrireArchiveEtTrace } from "./traceScraper.mjs";
import { requeter } from "../robots.mjs";
import { eanValide } from "./produits.mjs";

export const INTERVALLE_MS = 2_000;
export const DELAI_REQUETE_MS = 30_000;
export const VILLE = "National";

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Client JSON poli : 2 s entre deux requêtes, statut non 200 = erreur. */
export function creerLecteur({ envoyer = requeter, intervalle = INTERVALLE_MS } = {}) {
  let dernier = 0;
  return async function lireJson(url, accept = "application/json") {
    const attente = dernier + intervalle - Date.now();
    if (attente > 0) await attendre(attente);
    dernier = Date.now();
    const res = await envoyer(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(DELAI_REQUETE_MS) });
    if (res.status !== 200) {
      await res.body?.cancel?.();
      throw new Error(`HTTP ${res.status} sur ${url}`);
    }
    return { res, texte: await res.text() };
  };
}

/** Décode les entités HTML courantes d'un titre WooCommerce / PrestaShop. */
export const decoderTitre = (s) =>
  String(s ?? "")
    .replace(/&#8211;|&#8212;/g, "–")
    .replace(/&#8243;|&#8221;|&#8220;|&quot;/g, '"')
    .replace(/&#8217;|&#039;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

/** Premier EAN valide parmi les candidats, y compris un EAN entre parenthèses dans un titre (« … (4718017910040) »). */
export function eanParmi(...candidats) {
  for (const c of candidats) {
    for (const v of [c, ...[...String(c ?? "").matchAll(/((d{8,13}))/g)].map((m) => m[1])]) {
      const e = eanValide(v);
      if (e) return e;
    }
  }
  return null;
}

/**
 * Relevé (historique des prix) et deal d'un produit lu. Pur.
 * `p` : { titre, prix, prixNormal, lien, photo, disponible, ean, sku, marque, origines, categorie, dateFin }.
 * @returns {{ releve: object | null, deal: object | null, rejet: string | null }}
 */
export function construire(p, separateur) {
  const origine = p.origines.length ? p.origines.join(separateur) : null;
  const releve =
    p.prix > 0
      ? {
          titre: p.titre,
          prix: p.prix,
          prixNormal: p.prixNormal > 0 ? p.prixNormal : null,
          lien: p.lien,
          dateFin: p.dateFin ?? null,
          photoUrl: p.photo,
          categorie: p.categorie,
          origine,
          sku: p.sku,
          ean: p.ean,
          marque: p.marque,
          disponible: p.disponible,
        }
      : null;
  if (p.titre.length < 3) return { releve, deal: null, rejet: "titre absent ou trop court" };
  if (!(p.prix > 0)) return { releve, deal: null, rejet: "prix absent" };
  if (!(p.prixNormal > 0)) return { releve, deal: null, rejet: "prix barré absent" };
  if (p.prixNormal <= p.prix) return { releve, deal: null, rejet: `prix incohérent (barré ${p.prixNormal} <= prix ${p.prix})` };
  if (!p.lien) return { releve, deal: null, rejet: "lien absent" };
  return {
    releve,
    rejet: null,
    deal: {
      titre: p.titre,
      prix_promo: p.prix,
      prix_normal: p.prixNormal,
      categorie: p.categorie,
      rayon: origine,
      description: null,
      photo_url: p.photo,
      lien: p.lien,
      date_fin: p.dateFin ?? null,
      disponible: p.disponible,
      ean: p.ean,
      sku: p.sku,
      marque: p.marque,
    },
  };
}

/** Archive + trace, au format de toutes les sources, puis les lignes lues par le workflow. */
export function ecrireSortie({ source, enseigne, deals, releves, lus, rejets, finCatalogue, interrompu }) {
  const now = new Date().toISOString();
  const complets = deals.map((d) => ({ ...d, enseigne, ville: VILLE, statut: "auto_draft", source_type: `scraper_${source}`, extrait_le: now }));
  mkdirSync("extractions", { recursive: true });
  const horodatage = now.slice(0, 16).replace("T", "_").replace(":", "-");
  const fichier = `extractions/${horodatage}_${source}.json`;
  ecrireArchiveEtTrace(fichier, complets, { lus, plafondAtteint: !finCatalogue && !interrompu, interrompu, enseigne, releves });
  console.log(`\n✅ ${complets.length} deal(s) ${source} retenu(s) sur ${lus} produit(s) | ${rejets} écarté(s)`);
  console.log(`→ Archive : ${fichier}`);
  console.log(`→ Prochaine étape : node insert-deals.mjs ${fichier}`);
  return fichier;
}
