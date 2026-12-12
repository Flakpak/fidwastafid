// ============================================================
// FIDWASTAFID — Liste de référence des sources retirées (lot CONF-1b, 51ᵉ amendement)
//
// UNE SEULE liste, lue par la détection des séries d'échecs (verifier-sources-mortes.mjs :
// une source retirée n'y déclenche plus d'alerte) et par le contrôle quotidien
// (controler-sources-retirees.mjs). Ajouter une source retirée = l'ajouter ICI ; la réactiver
// = la retirer d'ici et l'ajouter à SOURCES_ATTENDUES (pipeline-quotidien.yml) — un test
// interdit qu'une source figure dans les deux.
//
// Deux requêtes au plus par source et par jour : robots.txt, puis `url` si robots.txt
// l'autorise. Aucun autre accès.
// ============================================================

/** Requête minimale du catalogue Bestmark : mêmes champs que scraper-bestmark.mjs (requetePage), 1 produit. */
export const REQUETE_BESTMARK = `{
      products(filter: {price: {from: "1"}}, pageSize: 1, currentPage: 1) {
        total_count
        items {
          name
          sku
          url_key
          url_suffix
          stock_status
          small_image { url }
          price_range {
            minimum_price {
              regular_price { value }
              final_price { value }
            }
          }
        }
      }
    }`;

/**
 * @type {Array<{ source: string, domaine: string, url: string, options: RequestInit, retireeLe: string }>}
 * Chaque entrée est rattachée, dans controler-sources-retirees.mjs, au lecteur de produits du
 * scraper de la source (le contenu est « exploitable » s'il y reconnaît au moins un produit).
 */
export const SOURCES_RETIREES = [
  {
    source: "bestmark",
    domaine: "bestmark.ma",
    url: "https://www.bestmark.ma/graphql",
    options: {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept-Language": "fr-FR,fr;q=0.9" },
      body: JSON.stringify({ query: REQUETE_BESTMARK }),
    },
    retireeLe: "13/08/2026",
  },
  {
    source: "decathlon",
    domaine: "decathlon.ma",
    url: "https://www.decathlon.ma/5080-promotions",
    options: { headers: { "Accept-Language": "fr-FR,fr;q=0.9" } },
    retireeLe: "15/08/2026",
  },
];

export const NOMS_SOURCES_RETIREES = SOURCES_RETIREES.map((s) => s.source);

/** Vrai si la source est retirée (ignorée par les alertes de série). */
export const estRetiree = (source) => NOMS_SOURCES_RETIREES.includes(source);

/** Sources soumises aux alertes de série : toutes sauf les sources retirées. */
export const sourcesASurveiller = (toutes) => toutes.filter((s) => !estRetiree(s));
