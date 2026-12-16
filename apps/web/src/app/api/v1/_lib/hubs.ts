import { cache } from "react";
import { query } from "@fidwastafid/db";
import { CATEGORIES, type Deal } from "@fidwastafid/schemas";
import { DEAL_SELECT, DEAL_FROM, toDeal, type DealRow } from "./deals.js";
import type { HubCategorie } from "../../../../../content/hubs.js";
import { hubParCategorie, estCategorieIndexable, evenementParSlug, etatEvenement } from "../../../../lib/hubs.js";
import { evaluerRemise } from "../../../../../../pipeline/remise.mjs";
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
  const test = lireDateTest(brut.date_test, process.env.APP_ENV);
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
 * Deals d'une page événement, en saison comme hors saison (vingt-septième et
 * cinquante-quatrième amendements) : publiés actifs, revus à la source dans les
 * 48 dernières heures (preuve que l'offre existe encore), tous rayons, retenus
 * par la règle de remise commune SEUIL-1 (apps/pipeline/remise.mjs, source
 * unique, prix barré exigé), triés par remise. La règle n'est pas recopiée en
 * SQL : la base rend les candidats à prix barré, evaluerRemise décide.
 */
const CANDIDATS_EVENEMENT = `${CONDITION_ACTIF}
  and d.vu_le >= now() - interval '48 hours'
  and d.prix_normal > d.prix_promo and d.prix_normal > 0`;

interface LigneSelection {
  public_id: string;
  prix_promo: string;
  prix_normal: string;
  categorie: string;
  updated_at: string;
}

/** Deals retenus, du plus fortement au moins fortement remisé ; `categorie` null = tous rayons. */
async function selectionEvenement(categorie: string | null): Promise<LigneSelection[]> {
  const rows = await query<LigneSelection>(
    `select d.public_id, d.prix_promo, d.prix_normal, d.categorie, d.updated_at
       from deals d
      where ${CANDIDATS_EVENEMENT}
        and ($1::text is null or d.categorie::text = $1)
      ${ORDRE_REMISE}`,
    [categorie]
  );
  return rows.filter((r) => evaluerRemise(r.prix_promo, r.prix_normal, r.categorie).retenu);
}

/** `vuLe` n'est pas dans le schéma public du deal : il ne sert qu'à la carte événement. */
export type DealEvenement = Deal & { vuLe: string | null };

/** Data Cache 15 min, tag accueil (lot CPU-1). Le filtre de catégorie s'applique AVANT la limite. */
export const fetchDealsEvenement = enCache(
  async (limite: number, categorie: string | null = null): Promise<DealEvenement[]> => {
    const ids = (await selectionEvenement(categorie)).slice(0, limite).map((r) => r.public_id);
    if (ids.length === 0) return [];
    const rows = await query<DealRow & { vu_le: string | null }>(
      `select ${DEAL_SELECT}, d.vu_le ${DEAL_FROM}
        where d.public_id = any($1)
        ${ORDRE_REMISE}`,
      [ids]
    );
    return rows.map((r) => ({ ...toDeal(r), vuLe: r.vu_le ? new Date(r.vu_le).toISOString() : null }));
  },
  "deals-evenement",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/** Catégories ayant au moins un deal retenu, tous rayons : les choix du panneau « Filtres ». */
export const fetchCategoriesEvenement = enCache(
  async (): Promise<string[]> => [...new Set((await selectionEvenement(null)).map((r) => r.categorie))],
  "categories-evenement",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/**
 * Bloc « Offres annoncées par les enseignes » (amendement 54) : deals que
 * l'enseigne rattache elle-même à l'événement. Aucune donnée tant que le
 * marquage à la collecte (lot EV-MARQUAGE) n'est pas livré : liste vide, bloc
 * masqué. Jamais alimenté par une déduction du site (date, remise, catégorie).
 */
export async function fetchDealsAnnonces(): Promise<DealEvenement[]> {
  return [];
}

/**
 * Liste d'une page événement (amendement 54) : identifiants des offres
 * rattachées (pendant une édition seulement) et des autres offres retenues.
 * La règle SEUIL-1 est appliquée en TypeScript : la liste et le compte
 * restreignent leur requête à ces identifiants, sans recopier de seuil en SQL.
 */
export const idsEvenement = enCache(
  async (slug: string): Promise<{ annonces: string[]; autres: string[] }> => {
    const evenement = evenementParSlug(slug);
    if (!evenement) return { annonces: [], autres: [] };
    const edition = etatEvenement(evenement, await aujourdhuiMaroc()).edition;
    const annonces = edition ? (await fetchDealsAnnonces()).map((d) => d.publicId) : [];
    const rattaches = new Set(annonces);
    const autres = (await selectionEvenement(null)).map((r) => r.public_id).filter((id) => !rattaches.has(id));
    return { annonces, autres };
  },
  "ids-evenement",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/** lastmod d'un hub événement : mêmes règles de sélection que la page. */
export async function derniereMajEvenement(): Promise<string | null> {
  const dates = (await selectionEvenement(null)).map((r) => Date.parse(r.updated_at));
  return dates.length ? new Date(dates.reduce((a, b) => Math.max(a, b))).toISOString() : null;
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
