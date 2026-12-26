import { cache } from "react";
import { query } from "@fidwastafid/db";
import { CATEGORIES, type Deal } from "@fidwastafid/schemas";
import { DEAL_SELECT, DEAL_FROM, toDeal, type DealRow } from "./deals.js";
import type { EditionEvenement, HubCategorie } from "../../../../../content/hubs.js";
import { hubParCategorie, estCategorieIndexable } from "../../../../lib/hubs.js";
import { evaluerRemise } from "../../../../../../pipeline/remise.mjs";
import { choisirOffresAr } from "../../../../lib/selectionAr.js";
import { composerListe, type CurseurListe, type LigneListe } from "../../../../lib/listeEvenement.js";
import { encodeCursor } from "./pagination.js";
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
  enseigne: string | null;
  enseigne_nom: string | null;
  updated_at: string;
}

/** Deals retenus, tous rayons, du plus fortement au moins fortement remisé. */
async function selectionEvenement(): Promise<LigneSelection[]> {
  const rows = await query<LigneSelection>(
    `select d.public_id, d.prix_promo, d.prix_normal, d.categorie, d.updated_at,
            e.slug as enseigne, e.nom as enseigne_nom
       from deals d
       left join enseignes e on e.id = d.enseigne_id
      where ${CANDIDATS_EVENEMENT}
      ${ORDRE_REMISE}`
  );
  return rows.filter((r) => evaluerRemise(r.prix_promo, r.prix_normal, r.categorie).retenu);
}

/** `vuLe` n'est pas dans le schéma public du deal : il ne sert qu'à la carte événement. */
export type DealEvenement = Deal & { vuLe: string | null };

/** Deals à partir de leurs identifiants, dans l'ordre donné. */
async function lireDeals(ids: readonly string[]): Promise<DealEvenement[]> {
  if (ids.length === 0) return [];
  const rows = await query<DealRow & { vu_le: string | null }>(`select ${DEAL_SELECT}, d.vu_le ${DEAL_FROM} where d.public_id = any($1)`, [ids]);
  const parId = new Map(rows.map((r) => [r.public_id, { ...toDeal(r), vuLe: r.vu_le ? new Date(r.vu_le).toISOString() : null }]));
  return ids.flatMap((id) => parId.get(id) ?? []);
}

/** Data Cache 15 min, tag accueil (lot CPU-1) : les offres les plus remisées, pour la frise et le décor. */
export const fetchDealsEvenement = enCache(
  async (limite: number): Promise<DealEvenement[]> => lireDeals((await selectionEvenement()).slice(0, limite).map((r) => r.public_id)),
  "deals-evenement",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/**
 * Les 12 offres du bloc « أفضل العروض دابا » de /ar (amendements 59 et 60) : même base que les
 * pages événement (selectionEvenement), choix par src/lib/selectionAr.ts. `exclus` : identifiants
 * triés et joints par une virgule (offres déjà montrées dans le bloc événement). Même durée de
 * cache et même étiquette d'invalidation que fetchDealsEvenement.
 */
export const fetchDealsAr = enCache(
  async (exclus: string): Promise<DealEvenement[]> => {
    const choisies = choisirOffresAr(
      (await selectionEvenement()).map((r) => ({
        publicId: r.public_id,
        categorie: r.categorie,
        enseigne: r.enseigne,
        prixPromo: Number(r.prix_promo),
        prixNormal: Number(r.prix_normal),
      })),
      exclus ? exclus.split(",") : []
    );
    return lireDeals(choisies.map((o) => o.publicId));
  },
  "deals-ar",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/** Toute la sélection, en lignes légères : de quoi filtrer et paginer la liste. */
const lignesEvenement = enCache(
  async (): Promise<LigneListe[]> =>
    (await selectionEvenement()).map((r) => ({
      publicId: r.public_id,
      prixPromo: Number(r.prix_promo),
      prixNormal: Number(r.prix_normal),
      categorie: r.categorie as Deal["categorie"],
    })),
  "lignes-evenement",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/**
 * Liste d'une page événement (amendement 54), pour la page et pour
 * GET /api/v1/deals?evenement= : les offres rattachées comptent pendant
 * l'édition en cours seulement. `null` : curseur d'un autre filtre.
 */
export async function fetchListeEvenement(
  evenement: string,
  edition: EditionEvenement | null,
  filtreBrut: unknown,
  curseur: CurseurListe | null = null
) {
  const annonces = edition?.automatique ? await lignesAnnonces(evenement, edition.automatique.annee) : [];
  const rattaches = new Set(annonces.map((d) => d.publicId));
  const autres = (await lignesEvenement()).filter((l) => !rattaches.has(l.publicId));
  const liste = composerListe<LigneListe>(annonces, autres, filtreBrut, curseur);
  if (!liste) return null;
  const [data, complement] = await Promise.all([
    lireDeals(liste.annonces.map((l) => l.publicId)),
    lireDeals(liste.complement.map((l) => l.publicId)),
  ]);
  return {
    data,
    nextCursor: liste.suite ? encodeCursor(liste.suite) : null,
    complement,
    categories: liste.categories,
    petitPrix: liste.petitPrix,
    total: liste.total,
  };
}

type LigneAnnonce = LigneListe & { enseigne: string | null; enseigneNom: string | null };

/**
 * Offres que l'enseigne rattache elle-même à l'édition (amendements 54 et 63) : la sélection
 * habituelle (statut, 48 heures, remise), limitée aux rattachements écrits par l'ingestion et
 * reconstatés depuis moins de 48 heures. Jamais une déduction du site (date, remise, catégorie).
 */
const lignesAnnonces = enCache(
  async (evenement: string, annee: number): Promise<LigneAnnonce[]> => {
    const [selection, rattachees] = await Promise.all([
      selectionEvenement(),
      query<{ public_id: string }>(
        `select d.public_id
           from deal_evenements de
           join deals d on d.id = de.deal_id
          where de.evenement = $1 and de.edition = $2
            and de.derniere_constatation >= now() - interval '48 hours'`,
        [evenement, String(annee)]
      ),
    ]);
    const ids = new Set(rattachees.map((r) => r.public_id));
    return selection
      .filter((r) => ids.has(r.public_id))
      .map((r) => ({
        publicId: r.public_id,
        prixPromo: Number(r.prix_promo),
        prixNormal: Number(r.prix_normal),
        categorie: r.categorie as Deal["categorie"],
        enseigne: r.enseigne,
        enseigneNom: r.enseigne_nom,
      }));
  },
  "lignes-annonces",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

const lireAnnonces = enCache(
  async (evenement: string, annee: number, limite: number): Promise<DealEvenement[]> =>
    lireDeals((await lignesAnnonces(evenement, annee)).slice(0, limite).map((l) => l.publicId)),
  "deals-annonces",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/** Bloc « Offres annoncées par les enseignes » : les plus fortes remises d'abord ; vide sans édition automatique. */
export async function fetchDealsAnnonces(evenement: string, edition: EditionEvenement | null, limite: number): Promise<DealEvenement[]> {
  return edition?.automatique ? lireAnnonces(evenement, edition.automatique.annee, limite) : [];
}

export interface ResumeAnnonces {
  nombre: number;
  /** Enseignes ayant au moins une offre rattachée affichable, de la plus à la moins fournie. */
  enseignes: { slug: string; nom: string }[];
}

export async function resumeAnnonces(evenement: string, edition: EditionEvenement | null): Promise<ResumeAnnonces> {
  const lignes = edition?.automatique ? await lignesAnnonces(evenement, edition.automatique.annee) : [];
  const parSlug = new Map<string, { slug: string; nom: string; offres: number }>();
  for (const { enseigne, enseigneNom } of lignes) {
    if (!enseigne || !enseigneNom) continue;
    const e = parSlug.get(enseigne) ?? { slug: enseigne, nom: enseigneNom, offres: 0 };
    e.offres++;
    parSlug.set(enseigne, e);
  }
  return {
    nombre: lignes.length,
    enseignes: [...parSlug.values()]
      .sort((a, b) => b.offres - a.offres || a.nom.localeCompare(b.nom))
      .map(({ slug, nom }) => ({ slug, nom })),
  };
}

/** lastmod d'un hub événement : mêmes règles de sélection que la page. */
export async function derniereMajEvenement(): Promise<string | null> {
  const dates = (await selectionEvenement()).map((r) => Date.parse(r.updated_at));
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
