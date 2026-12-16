import type { Deal } from "@fidwastafid/schemas";
import { categoriesDesDeals, filtrerDeals, lireFiltre, petitsPrix, remisePct } from "./evenementVisuel.js";

/**
 * Liste d'une page événement (amendement 54), sans base ni réseau : les offres
 * rattachées, par pages de 24 ; si elles sont moins de 24 pour le filtre choisi,
 * un complément d'offres non rattachées jusqu'à ce total. Le même filtre
 * s'applique aux deux parties.
 */
export const TAILLE_LISTE_EVENEMENT = 24;

export type LigneListe = Pick<Deal, "publicId" | "prixPromo" | "prixNormal" | "categorie">;

/** Position après la dernière offre rattachée servie, pour le filtre qui l'a produite. */
export interface CurseurListe {
  filtre: string;
  apres: string;
  remise: number;
}

export function estCurseurListe(v: unknown): v is CurseurListe {
  if (typeof v !== "object" || v === null) return false;
  const { filtre, apres, remise } = v as Record<string, unknown>;
  return typeof filtre === "string" && typeof apres === "string" && typeof remise === "number";
}

/** `null` : curseur produit par un autre filtre, à refuser. */
export function composerListe<T extends LigneListe>(
  annonces: readonly T[],
  autres: readonly T[],
  filtreBrut: unknown,
  curseur: CurseurListe | null = null
) {
  const tous = [...annonces, ...autres];
  const categories = categoriesDesDeals(tous);
  const petitPrix = petitsPrix(tous).length > 0;
  const filtre = lireFiltre(filtreBrut, categories, petitPrix);
  const cle = filtre.type === "categorie" ? filtre.slug : filtre.type;
  if (curseur && curseur.filtre !== cle) return null;

  // Remise décroissante, puis identifiant : un ordre total, pour qu'un curseur
  // reste juste même si son offre a disparu entre deux pages.
  const rattachees = filtrerDeals(annonces, filtre).sort((a, b) => remisePct(b)! - remisePct(a)! || a.publicId.localeCompare(b.publicId));
  const suivante = (d: T) => !curseur || remisePct(d)! < curseur.remise || (remisePct(d) === curseur.remise && d.publicId.localeCompare(curseur.apres) > 0);
  const restantes = rattachees.filter(suivante);
  const page = restantes.slice(0, TAILLE_LISTE_EVENEMENT);
  const dernier = page[page.length - 1];
  const suite: CurseurListe | null =
    dernier && page.length < restantes.length ? { filtre: cle, apres: dernier.publicId, remise: remisePct(dernier)! } : null;
  const manque = curseur ? 0 : Math.max(0, TAILLE_LISTE_EVENEMENT - rattachees.length);
  const complement = manque > 0 ? filtrerDeals(autres, filtre).slice(0, manque) : [];
  // total : les offres de la page pour ce filtre (toutes les rattachées, plus le complément).
  return { annonces: page, complement, suite, categories, petitPrix, total: rattachees.length + complement.length };
}
