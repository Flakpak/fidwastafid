// ============================================================
// FIDWASTAFID — Signaux d'événement chez l'enseigne (lot EV-MARQUAGE, amendement 63)
//
// La collecte ne décide rien : elle envoie les pages d'événement (titre, adresse, date de publication, liens des
// produits) et les étiquettes explicites ; le serveur compare aux prix relevés et marque (evenementsBase.mjs).
//  - Étiquettes et titres : lus dans les réponses déjà reçues, aucune requête de plus.
//  - Pages : /collections.json puis /collections/<page>/products.json, seulement dans la fenêtre d'une édition, par le
//    client signé du robot (robots.txt et délais respectés), APRÈS le catalogue : un échec ici ne coûte jamais la source.
//  - Plafond de requêtes par source et par jour. Atteint : lecture « partielle », la source continue.
// EVENEMENTS_MARQUAGE=off : aucune requête, aucun champ, dépôt identique à celui d'avant ce lot.
// ============================================================

import { decoderEntitesHtml } from "../entites-html.mjs";
import { jourMaroc } from "@fidwastafid/schemas";
import { editionsPossibles, LIMITES_EVENEMENTS, natureLibelle, SOURCES_MARQUABLES } from "@fidwastafid/ingestion/lib/evenements.mjs";

const PAR_PAGE = 250;
const PLAFOND_DEFAUT = 5;
const PLAFONDS = { kiabi: 15 };
const RANG = { edition: 0, saison: 1, generique: 2 };

export const plafondRequetes = (source) => PLAFONDS[source] ?? PLAFOND_DEFAUT;

/** Interrupteur : « off » coupe tout ; absent ou « on », le marquage est actif. Toute autre valeur est signalée et coupe. */
export function marquageActif(valeur = process.env.EVENEMENTS_MARQUAGE, journal = console.log) {
  const v = String(valeur ?? "").trim().toLowerCase();
  if (v === "" || v === "on") return true;
  if (v !== "off") journal(`::warning::EVENEMENTS_MARQUAGE vaut « ${valeur} » : « on » ou « off » attendu, marquage coupé.`);
  return false;
}

/**
 * Collecteur de signaux d'une source, ou null (marquage coupé, source sans signal, hors fenêtre) : l'appelant
 * n'ajoute alors aucun champ à sa trace.
 */
export function creerSignaux(source, { jour = jourMaroc(), actif = marquageActif(), journal = console.log } = {}) {
  const prevu = SOURCES_MARQUABLES[source];
  if (!actif || !prevu) return null;
  const editions = editionsPossibles(jour);
  if (editions.length === 0) return null;

  const etiquettes = new Map(); // « origine|libellé » → { origine, libelle, produits }
  const ajouter = (origine, libelle, lien) => {
    const texte = String(libelle ?? "").trim().slice(0, 500);
    if (!lien || !texte || !natureLibelle(texte, editions)) return;
    const cle = `${origine}|${texte}`;
    if (!etiquettes.has(cle)) etiquettes.set(cle, { origine, libelle: texte, produits: new Set() });
    etiquettes.get(cle).produits.add(lien);
  };
  let resultat = { lecture: "complete", pages: [] };
  let requetes = 0;

  return {
    /** Produits Shopify d'une page de catalogue déjà lue. */
    produitsShopify(produits, domaine) {
      if (!prevu.etiquettes) return;
      for (const p of produits ?? []) {
        if (!p?.handle) continue;
        const tags = Array.isArray(p.tags) ? p.tags : String(p.tags ?? "").split(",");
        for (const t of tags) ajouter("etiquette", t, `https://${domaine}/products/${p.handle}`);
      }
    },
    /** Titres des produits déjà lus ({ titre, lien }). */
    titres(elements) {
      if (!prevu.titres) return;
      for (const e of elements ?? []) ajouter("titre", e.titre, e.lien);
    },
    /**
     * Pages d'événement. `lireJson(url)` rend le corps JSON ou lève ; `epuise()` : budget de temps de la source.
     * Ne lève jamais.
     */
    async lirePages({ domaine, lireJson, epuise = () => false }) {
      if (!prevu.pages) return;
      const plafond = plafondRequetes(source);
      const pages = [];
      let partiel = null;
      const appel = async (url) => {
        if (requetes >= plafond) partiel = `plafond de ${plafond} requêtes atteint`;
        else if (epuise()) partiel = "budget de temps épuisé";
        if (partiel) return null;
        requetes++;
        journal(`🏷️  Événements : ${url}`);
        return lireJson(url);
      };
      try {
        const candidates = [];
        for (let n = 1; ; n++) {
          const corps = await appel(`https://${domaine}/collections.json?limit=${PAR_PAGE}&page=${n}`);
          if (corps === null) break;
          const liste = corps?.collections;
          if (!Array.isArray(liste)) throw new Error("collections.json sans liste de pages");
          for (const c of liste) {
            const titre = decoderEntitesHtml(String(c?.title ?? "")).trim().slice(0, 500);
            const nature = natureLibelle(titre, editions);
            if (!c?.handle || !nature || c.products_count === 0) continue; // page vide : ignorée
            candidates.push({ titre, handle: c.handle, publieLe: typeof c.published_at === "string" ? c.published_at : null, nombre: c.products_count ?? null, rang: RANG[nature] });
          }
          if (liste.length < PAR_PAGE) break;
        }
        // Pages nommant l'édition d'abord ; à rang égal, les plus courtes, pour en lire le plus sous le plafond.
        candidates.sort((a, b) => a.rang - b.rang || (a.nombre ?? Infinity) - (b.nombre ?? Infinity));
        for (const c of candidates.slice(0, LIMITES_EVENEMENTS.pages)) {
          if (partiel) break;
          const url = `https://${domaine}/collections/${c.handle}`;
          const produits = new Set();
          let lus = 0;
          let complet = false;
          let absente = false;
          for (let n = 1; ; n++) {
            let corps;
            try {
              corps = await appel(`${url}/products.json?limit=${PAR_PAGE}&page=${n}`);
            } catch (err) {
              if (err?.statut !== 404) throw err;
              absente = true; // page retirée entre-temps : les autres restent lisibles
              break;
            }
            if (corps === null) break;
            const liste = corps?.products;
            if (!Array.isArray(liste)) throw new Error(`${c.handle} : réponse sans liste de produits`);
            lus += liste.length;
            for (const p of liste) if (p?.handle) produits.add(`https://${domaine}/products/${p.handle}`);
            if (liste.length < PAR_PAGE || (c.nombre !== null && lus >= c.nombre)) {
              complet = true;
              break;
            }
          }
          if (!absente && produits.size > 0) pages.push({ titre: c.titre, url, publieLe: c.publieLe, complet, produits: [...produits] });
        }
        if (candidates.length > LIMITES_EVENEMENTS.pages) partiel ??= `plus de ${LIMITES_EVENEMENTS.pages} pages`;
      } catch (err) {
        journal(`::warning::${source} : pages d'événement non lues entièrement (${err.message}). La source continue.`);
        resultat = { lecture: pages.length ? "partielle" : "echec", pages };
        return;
      }
      if (partiel) journal(`::warning::${source} : marquage partiel (${partiel}). La source continue.`);
      resultat = { lecture: partiel ? "partielle" : "complete", pages };
    },
    /** Champ `evenements` de la trace. `interrompu` : catalogue lu en partie, donc étiquettes incomplètes. */
    champ({ interrompu = false } = {}) {
      const e = [...etiquettes.values()].map((x) => ({ ...x, produits: [...x.produits] }));
      const trop = e.length > LIMITES_EVENEMENTS.etiquettes;
      const lecture = resultat.lecture === "complete" && (interrompu || trop) ? "partielle" : resultat.lecture;
      journal(`🏷️  Événements : ${resultat.pages.length} page(s), ${e.length} étiquette(s) ou titre(s), ${requetes} requête(s), lecture ${lecture}.`);
      return { version: 1, lecture, pages: resultat.pages, etiquettes: e.slice(0, LIMITES_EVENEMENTS.etiquettes) };
    },
    requetes: () => requetes,
  };
}

/** Lecture JSON par le client du robot ; l'erreur porte le statut HTTP (404 : page absente). */
export function lecteurJson(requeter, { avant } = {}) {
  return async (url) => {
    await avant?.();
    const res = await requeter(url, { headers: { Accept: "application/json", "Accept-Language": "fr-FR,fr;q=0.9" }, delaiMs: 60_000, attendus: [404, 410] });
    if (!res.ok) {
      await res.body?.cancel();
      throw Object.assign(new Error(`HTTP ${res.status} sur ${url}`), { statut: res.status });
    }
    return res.json();
  };
}
