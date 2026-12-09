import { cache } from "react";
import { query } from "@fidwastafid/db";
import { CATEGORIES, type Deal } from "@fidwastafid/schemas";
import { DEAL_SELECT, DEAL_FROM, toDeal, type DealRow } from "./deals.js";
import type { HubCategorie } from "../../../../../content/hubs.js";
import { hubParCategorie, estCategorieIndexable, REMISE_MIN_EVENEMENT, REMISE_MAX_EVENEMENT } from "../../../../lib/hubs.js";
import { lireDateTest, maintenantDuJour } from "../../../../lib/dateTest.js";
import { DUREE_LISTE, TAGS, enCache } from "../../../../lib/cacheDonnees.js";

/**
 * Accès base des pages hub (lot SEO-3). Règles pures : src/lib/hubs.ts.
 *
 * « Deal publié actif » : `publie`, non supprimé, et date de fin absente ou
 * pas encore passée au jour marocain (`public.jour_maroc()`, décalage fixe,
 * lot TZ-1). `expirer-publies.mjs` passe chaque jour en `expire` les deals échus ; cette condition couvre l'intervalle entre l'échéance et
 * ce passage.
 */
export const CONDITION_ACTIF = `
  d.statut = 'publie'
  and d.supprime_le is null
  and (d.date_fin is null or d.date_fin >= public.jour_maroc())
`;

/** Remise en fraction (0,35 = −35 %) ; null sans prix d'origine exploitable. */
const REMISE_SQL = `case when d.prix_normal > d.prix_promo and d.prix_normal > 0
  then 1 - d.prix_promo / d.prix_normal end`;

const ORDRE_REMISE = `order by ${REMISE_SQL} desc nulls last, d.score desc, d.created_at desc`;

/** Jour marocain courant (AAAA-MM-JJ), public.jour_maroc(). */
export const aujourdhuiMaroc = cache(async (): Promise<string> => {
  const rows = await query<{ jour: string }>("select public.jour_maroc()::text as jour");
  const jour = rows[0]?.jour;
  if (!jour) throw new Error("aujourdhuiMaroc : Postgres n'a renvoyé aucune ligne.");
  return jour;
});

/**
 * Jour et instant des calculs d'événement d'une page (lot EV-1b) : le jour
 * marocain réel, ou `?date_test=` hors production (src/lib/dateTest.ts).
 */
export async function jourDeLaPage(
  brut: Record<string, string | string[] | undefined>
): Promise<{ jour: string; maintenant: number }> {
  const test = lireDateTest(brut.date_test, process.env.VERCEL_ENV);
  if (test) return { jour: test, maintenant: maintenantDuJour(test) };
  return { jour: await aujourdhuiMaroc(), maintenant: Date.now() };
}

export interface CompteCategorie {
  categorie: string;
  nombre: number;
  /** Plus récent updated_at des deals actifs de la catégorie. */
  derniereMaj: string;
}

/**
 * Deals publiés actifs par catégorie. Mis en cache par requête (accueil + pied
 * de page) et dans le Data Cache, 15 min, tag accueil (lot CPU-1) — date en
 * chaîne ISO, sérialisable sans perte.
 */
export const compterCategories = cache(
  enCache(
    async (): Promise<CompteCategorie[]> => {
      const rows = await query<{ categorie: string; nombre: number; derniere_maj: string }>(
        `select d.categorie, count(*)::int as nombre, max(d.updated_at) as derniere_maj
           from deals d
          where ${CONDITION_ACTIF}
          group by d.categorie`
      );
      return rows.map((r) => ({
        categorie: r.categorie,
        nombre: r.nombre,
        derniereMaj: new Date(r.derniere_maj).toISOString(),
      }));
    },
    "compter-categories",
    { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
  )
);

export interface CategorieIndexable {
  hub: HubCategorie;
  nombre: number;
  derniereMaj: string;
}

/**
 * Catégories ayant une page ET au moins SEUIL_INDEXATION_CATEGORIE deals
 * actifs, par nombre décroissant. Source unique du maillage (accueil, pied
 * de page, pages hub) et du sitemap des hubs : un lien interne ou une URL
 * de sitemap ne pointe jamais vers une page `noindex`.
 */
export const categoriesIndexables = cache(async (): Promise<CategorieIndexable[]> => {
  const comptes = await compterCategories();
  const resultat: CategorieIndexable[] = [];
  for (const c of comptes) {
    const hub = hubParCategorie(c.categorie);
    if (hub && estCategorieIndexable(c.nombre)) resultat.push({ hub, nombre: c.nombre, derniereMaj: c.derniereMaj });
  }
  return resultat.sort((a, b) => b.nombre - a.nombre || a.hub.slug.localeCompare(b.hub.slug));
});

/**
 * Entrées « catégorie » du filtre de navigation (lot SEO-3b) : catégories
 * ayant une page et AU MOINS 1 deal publié actif, dans l'ordre de l'enum
 * (celui du filtre avant ce lot). « Autre » n'a pas de page : jamais listée.
 */
export const categoriesFiltre = cache(async (): Promise<{ categorie: string; slug: string }[]> => {
  const comptes = await compterCategories();
  const actives = new Set(comptes.filter((c) => c.nombre > 0).map((c) => c.categorie));
  return CATEGORIES.filter((c) => actives.has(c))
    .map((c) => hubParCategorie(c))
    .filter((h): h is HubCategorie => h !== null)
    .map((h) => ({ categorie: h.categorie, slug: h.slug }));
});

/**
 * Deals d'une page événement, en saison comme hors saison (vingt-septième
 * amendement) : publiés actifs, revus à la source dans les 48 dernières heures
 * (preuve que l'offre existe encore), remise entre REMISE_MIN_EVENEMENT et
 * REMISE_MAX_EVENEMENT incluses, donc un prix d'origine, triés par remise.
 */
const SELECTION_EVENEMENT = `${CONDITION_ACTIF}
  and d.vu_le >= now() - interval '48 hours'
  and ${REMISE_SQL} between ${REMISE_MIN_EVENEMENT} and ${REMISE_MAX_EVENEMENT}`;

/** `vuLe` n'est pas dans le schéma public du deal : il ne sert qu'à la carte événement. */
export type DealEvenement = Deal & { vuLe: string | null };

/** Data Cache 15 min, tag accueil (lot CPU-1). */
export const fetchDealsEvenement = enCache(
  async (limite: number): Promise<DealEvenement[]> => {
    const rows = await query<DealRow & { vu_le: string | null }>(
      `select ${DEAL_SELECT}, d.vu_le ${DEAL_FROM}
        where ${SELECTION_EVENEMENT}
        ${ORDRE_REMISE}
        limit $1`,
      [limite]
    );
    return rows.map((r) => ({ ...toDeal(r), vuLe: r.vu_le ? new Date(r.vu_le).toISOString() : null }));
  },
  "deals-evenement",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/** lastmod d'un hub événement : mêmes règles de sélection que la page. */
export async function derniereMajEvenement(): Promise<string | null> {
  const rows = await query<{ derniere_maj: string | null }>(
    `select max(d.updated_at) as derniere_maj from deals d where ${SELECTION_EVENEMENT}`
  );
  return rows[0]?.derniere_maj ?? null;
}

export interface CompteEnseigne {
  slug: string;
  nombre: number;
  derniereMaj: string | null;
}

/** Deals publiés actifs par enseigne (toutes les enseignes, 0 compris). */
export const compterEnseignes = cache(
  // Data Cache 15 min, tags accueil et enseignes (lot CPU-1) — date en chaîne ISO.
  enCache(
    async (): Promise<CompteEnseigne[]> => {
      const rows = await query<{ slug: string; nombre: number; derniere_maj: string | null }>(
        `select e.slug, count(d.id)::int as nombre, max(d.updated_at) as derniere_maj
           from enseignes e
           left join deals d on d.enseigne_id = e.id and ${CONDITION_ACTIF}
          group by e.slug`
      );
      return rows.map((r) => ({
        slug: r.slug,
        nombre: r.nombre,
        derniereMaj: r.derniere_maj ? new Date(r.derniere_maj).toISOString() : null,
      }));
    },
    "compter-enseignes",
    { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil, TAGS.enseignes] }
  )
);
