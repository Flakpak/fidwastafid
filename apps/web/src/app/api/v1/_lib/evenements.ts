import { cache } from "react";
import { query } from "@fidwastafid/db";
import { HUBS_EVENEMENTS, type EditionEvenement, type HubEvenement } from "../../../../../content/hubs.js";
import {
  avecEditionsConstatees,
  etatEvenement,
  evenementParSlug,
  LIMITE_DEALS_EVENEMENT_EN_COURS,
  type EditionConstatee,
} from "../../../../lib/hubs.js";
import { DUREE_LISTE, TAGS, enCache } from "../../../../lib/cacheDonnees.js";
import { fetchDealsAnnonces, fetchDealsEvenement, resumeAnnonces, type DealEvenement } from "./hubs.js";

/**
 * Éditions ouvertes et fermées automatiquement (amendement 63), écrites par l'ingestion.
 * Une édition ouverte dont aucune offre n'est affichable (collecte arrêtée, marquage coupé)
 * n'est pas montrée : la page garde son titre et ses textes hors saison.
 */
const lireEditions = enCache(
  async (): Promise<EditionConstatee[]> => {
    const rows = await query<{ evenement: string; edition: string; debut: string; fin_fenetre: string; etat: string }>(
      `select evenement, edition, debut::text as debut, fin_fenetre::text as fin_fenetre, etat
         from evenement_editions
        where etat in ('ouverte', 'fermee')
        order by debut`
    );
    const editions = rows.map((r) => ({
      evenement: r.evenement,
      annee: Number(r.edition),
      debut: r.debut,
      finFenetre: r.fin_fenetre,
      fermee: r.etat === "fermee",
    }));
    const montrees: EditionConstatee[] = [];
    for (const e of editions) {
      const [hub] = avecEditionsConstatees([e]).filter((h) => h.slug === e.evenement);
      const edition = hub?.editions.at(-1) ?? null;
      if (e.fermee || (await resumeAnnonces(e.evenement, edition)).nombre > 0) montrees.push(e);
    }
    return montrees;
  },
  "editions-evenement",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

/**
 * Événements du site, éditions constatées comprises. Lecture impossible : erreur journalisée,
 * jamais mise en cache, et aucune édition automatique n'est montrée (la page reste servie).
 */
export const evenementsDuSite = cache(async (): Promise<readonly HubEvenement[]> => {
  try {
    return avecEditionsConstatees(await lireEditions());
  } catch (err) {
    console.error("[evenements] lecture des éditions impossible :", err);
    return HUBS_EVENEMENTS;
  }
});

/**
 * Offres d'une carte d'événement (accueil, calendrier). Édition automatique : seulement les offres
 * rattachées, pour ne jamais compter un autre bon plan comme une offre de l'événement.
 */
export async function vitrineEvenement(
  slug: string,
  jour: string,
  evenements: readonly HubEvenement[]
): Promise<{ deals: DealEvenement[]; nombre: number; edition: EditionEvenement | null }> {
  const hub = evenementParSlug(slug, evenements);
  const edition = hub ? etatEvenement(hub, jour).edition : null;
  if (edition?.automatique) {
    const [deals, { nombre }] = await Promise.all([
      fetchDealsAnnonces(slug, edition, LIMITE_DEALS_EVENEMENT_EN_COURS),
      resumeAnnonces(slug, edition),
    ]);
    return { deals, nombre, edition };
  }
  const deals = await fetchDealsEvenement(LIMITE_DEALS_EVENEMENT_EN_COURS);
  return { deals, nombre: deals.length, edition };
}
