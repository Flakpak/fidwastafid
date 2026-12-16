/**
 * Règles PURES de la refonte visuelle des pages événement (lot EV-1b,
 * quarante-et-unième amendement) : aucune base, aucun réseau, jour marocain
 * fourni par l'appelant. Testées dans tests/evenementVisuel.tsx.
 *
 * Les remises de décor (étiquettes, bandeaux) viennent toujours des deals de
 * l'édition, jamais d'une valeur fixe.
 */
import { CATEGORIES, MAROC_UTC_OFFSET_MIN, type Deal } from "@fidwastafid/schemas";
import { HUBS_EVENEMENTS, type HubEvenement } from "../../content/hubs.js";
import { jours, lignesEnCours, lignesProchaines, type LigneEnCours, type LigneProchaine } from "./calendrier.js";
import { hubParCategorie } from "./hubs.js";
import { REMISE_MAX_PCT } from "../../../pipeline/remise.mjs";

export const SLUG_BLACK_FRIDAY = "black-friday";
/** Fêtes dont la date dépend de la lune : encadré « Dates du Ramadan et de l'Aïd ». */
const SLUGS_LUNAIRES = new Set(["ramadan", "aid"]);

/**
 * Décor lunaire (croissant, lanterne) : fêtes religieuses seulement. Les autres
 * événements sans visuel propre prennent le visuel neutre, étoile « ★ »
 * (amendement 55) ; jamais le visuel d'un autre événement.
 */
export const estLunaire = (slug: string) => SLUGS_LUNAIRES.has(slug);
/** Toute page événement hors Black Friday prend la mise en page « fête ». */
export const estBlackFriday = (slug: string) => slug === SLUG_BLACK_FRIDAY;

export const texteJ = (n: number) => `J-${n}`;

// ─── Calendrier : rubriques ─────────────────────────────────────────────────

export type CarteCalendrier = { etat: "en-cours"; ligne: LigneEnCours } | { etat: "bientot"; ligne: LigneProchaine };

export interface RubriquesCalendrier {
  titre: "En ce moment" | "Prochain rendez-vous";
  vedette: CarteCalendrier;
  ensuite: CarteCalendrier[];
}

/** « En ce moment » si une édition est en cours, sinon « Prochain rendez-vous » ; null si rien à montrer. */
export function rubriquesCalendrier(
  aujourdhui: string,
  evenements: readonly HubEvenement[] = HUBS_EVENEMENTS
): RubriquesCalendrier | null {
  const cartes: CarteCalendrier[] = [
    ...lignesEnCours(aujourdhui, evenements).map((ligne) => ({ etat: "en-cours" as const, ligne })),
    ...lignesProchaines(aujourdhui, evenements).map((ligne) => ({ etat: "bientot" as const, ligne })),
  ];
  const [vedette, ...ensuite] = cartes;
  if (!vedette) return null;
  return { titre: vedette.etat === "en-cours" ? "En ce moment" : "Prochain rendez-vous", vedette, ensuite };
}

/** J-{n} d'une carte à venir : jours jusqu'au début (édition, sinon jour J). */
export const joursAvant = (aujourdhui: string, ligne: LigneProchaine) => jours(aujourdhui, ligne.debut);

/** Encadré des dates lunaires : seulement si le Ramadan ou un Aïd figure dans la page. */
export function afficherEncadreLunaire(r: RubriquesCalendrier | null): boolean {
  return r !== null && [r.vedette, ...r.ensuite].some((c) => SLUGS_LUNAIRES.has(c.ligne.slug));
}

// ─── Remises ────────────────────────────────────────────────────────────────

/** Remise en pourcentage entier, comme DealCard ; null sans prix d'origine exploitable. */
export function remisePct(deal: Pick<Deal, "prixPromo" | "prixNormal">): number | null {
  if (!deal.prixNormal || deal.prixNormal <= deal.prixPromo) return null;
  return Math.round((1 - deal.prixPromo / deal.prixNormal) * 100);
}

/** 0 admis : une baisse réelle retenue par SEUIL-1 (High-Tech, Électroménager) peut s'arrondir à 0 %. */
const remiseValide = (p: number | null): p is number => p !== null && p >= 0 && p <= REMISE_MAX_PCT;
/** Décor (étiquettes, bandeaux) : jamais « -0 % ». */
const remiseAffichable = (p: number | null): p is number => remiseValide(p) && p > 0;

/** Deals à remise valide (≤ 80 %), du plus fort au plus faible ; ordre d'origine à égalité. */
export function parRemise<T extends Pick<Deal, "prixPromo" | "prixNormal">>(deals: readonly T[]): T[] {
  return deals
    .map((d, i) => ({ d, i, p: remisePct(d) }))
    .filter((x) => remiseValide(x.p))
    .sort((a, b) => b.p! - a.p! || a.i - b.i)
    .map((x) => x.d);
}

/** Remises distinctes (≤ 80 %), décroissantes, au plus `n`. */
export function remisesDistinctes(deals: readonly Pick<Deal, "prixPromo" | "prixNormal">[], n: number): number[] {
  const toutes = deals.map(remisePct).filter(remiseAffichable);
  return [...new Set(toutes)].sort((a, b) => b - a).slice(0, n);
}

/** Les 3 étiquettes du Black Friday : 3 meilleures remises distinctes, ou null (bloc masqué) sous 3. */
export function etiquettesBlackFriday(
  deals: readonly Pick<Deal, "prixPromo" | "prixNormal">[]
): [number, number, number] | null {
  const r = remisesDistinctes(deals, 3);
  return r.length === 3 ? [r[0]!, r[1]!, r[2]!] : null;
}

export const texteRemise = (p: number) => `-${p} %`;

/** Les offres rattachées (meilleures remises), complétées par les autres jusqu'à `max` (amendement 54). */
function rattacheesDAbord<T extends Pick<Deal, "prixPromo" | "prixNormal">>(rattachees: readonly T[], autres: readonly T[], max: number): T[] {
  return [...parRemise(rattachees), ...parRemise(autres)].slice(0, max);
}

/** Bandeau défilant : remises des offres rattachées puis des meilleures promos (au plus 8), masqué (vide) sous 3. */
export function remisesBandeau(
  deals: readonly Pick<Deal, "prixPromo" | "prixNormal">[],
  autres: readonly Pick<Deal, "prixPromo" | "prixNormal">[] = [],
  max = 8,
  min = 3
): number[] {
  const r = rattacheesDAbord(deals, autres, max).map(remisePct).filter(remiseAffichable);
  return r.length >= min ? r : [];
}

/**
 * Hors édition : J-{n} avant le prochain rendez-vous daté de l'événement
 * (content/hubs.ts : début de l'édition, sinon jour J), comme le calendrier.
 * null si aucune date n'est connue.
 */
export function joursAvantProchainRendezVous(
  slug: string,
  aujourdhui: string,
  evenements: readonly HubEvenement[] = HUBS_EVENEMENTS
): number | null {
  const ligne = lignesProchaines(aujourdhui, evenements).find((l) => l.slug === slug);
  return ligne ? jours(aujourdhui, ligne.debut) : null;
}

/** Bande de vignettes : meilleures remises, masquée (null) sous `min`. */
export function vignettesBande<T extends Pick<Deal, "prixPromo" | "prixNormal">>(
  deals: readonly T[],
  max = 8,
  min = 3
): T[] | null {
  const v = parRemise(deals).slice(0, max);
  return v.length >= min ? v : null;
}

// ─── Filtres d'une édition ──────────────────────────────────────────────────

export const SEUIL_PETIT_PRIX = 100;
/** Filtre « Meilleures promos » : remise minimale, et repli sur les N plus fortes remises sous MIN deals. */
export const SEUIL_MEILLEURES = 50;
const MIN_MEILLEURES = 4;
export const REPLI_MEILLEURES = 12;
/** Ligne défilante : 12 cartes au plus, masquée sous 4. */
export const MAX_LIGNE = 12;
export const MIN_LIGNE = 4;

export interface CategorieFiltre {
  slug: string;
  categorie: string;
}

export type Filtre =
  | { type: "toutes" }
  | { type: "meilleures-promos" }
  | { type: "moins-de-100" }
  | ({ type: "categorie" } & CategorieFiltre);

/** Catégories ayant au moins un deal dans la liste, dans l'ordre de l'enum ; « Autre » n'a pas de page. */
export function categoriesDesDeals(deals: readonly Pick<Deal, "categorie">[]): CategorieFiltre[] {
  const presentes = new Set(deals.map((d) => d.categorie));
  return CATEGORIES.filter((c) => presentes.has(c)).flatMap((c) => {
    const hub = hubParCategorie(c);
    return hub ? [{ slug: hub.slug, categorie: hub.categorie }] : [];
  });
}

/**
 * `?filtre=` → filtre ; valeur inconnue, catégorie absente de la page ou
 * « Moins de 100 DH » sans aucun petit prix (`petitPrix` faux : choix absent
 * du panneau) → « Toutes ».
 */
export function lireFiltre(valeur: unknown, categories: readonly CategorieFiltre[], petitPrix = true): Filtre {
  if (valeur === "meilleures-promos" || (valeur === "moins-de-100" && petitPrix)) return { type: valeur };
  const c = categories.find((x) => x.slug === valeur);
  return c ? { type: "categorie", ...c } : { type: "toutes" };
}

/** Deals à -50 % ou plus, triés par remise ; sous 4, les 12 plus fortes remises. */
export function meilleuresPromos<T extends Pick<Deal, "prixPromo" | "prixNormal">>(deals: readonly T[]): T[] {
  const tries = parRemise(deals);
  const fortes = tries.filter((d) => remisePct(d)! >= SEUIL_MEILLEURES);
  return fortes.length >= MIN_MEILLEURES ? fortes : tries.slice(0, REPLI_MEILLEURES);
}

/** Frise : 12 cartes (≤ 80 %), les offres rattachées puis les meilleures remises ; vide (masquée) sous 4 au total. */
export function ligneDefilante<T extends Pick<Deal, "prixPromo" | "prixNormal">>(deals: readonly T[], autres: readonly T[] = []): T[] {
  const l = rattacheesDAbord(deals, autres, MAX_LIGNE);
  return l.length >= MIN_LIGNE ? l : [];
}

export const petitsPrix = <T extends Pick<Deal, "prixPromo" | "prixNormal">>(deals: readonly T[]): T[] =>
  parRemise(deals.filter((d) => d.prixPromo < SEUIL_PETIT_PRIX));

/** Deals d'un filtre, triés par remise. */
export function filtrerDeals<T extends Pick<Deal, "prixPromo" | "prixNormal" | "categorie">>(
  deals: readonly T[],
  filtre: Filtre
): T[] {
  switch (filtre.type) {
    case "meilleures-promos":
      return meilleuresPromos(deals);
    case "moins-de-100":
      return petitsPrix(deals);
    case "categorie":
      return parRemise(deals.filter((d) => d.categorie === filtre.categorie));
    default:
      return parRemise(deals);
  }
}

/**
 * Lien d'un filtre. `dateTest` : jour simulé (?date_test=, jamais en
 * production), conservé pour que la preview reste sur le même jour.
 */
export function hrefFiltre(chemin: string, filtre: string | null, dateTest: string | null = null): string {
  const params = [
    ...(filtre ? [`filtre=${encodeURIComponent(filtre)}`] : []),
    ...(dateTest ? [`date_test=${encodeURIComponent(dateTest)}`] : []),
  ];
  return params.length ? `${chemin}?${params.join("&")}` : chemin;
}

// ─── Compte à rebours ───────────────────────────────────────────────────────

/** Fin d'une édition : 23:59:59 heure marocaine (UTC+0) de son dernier jour, en ms. */
export function finEditionMs(fin: string): number {
  return Date.parse(`${fin}T23:59:59Z`) - MAROC_UTC_OFFSET_MIN * 60_000;
}

/** Secondes restantes jusqu'à la fin de l'édition, jamais négatives. */
export function secondesRestantes(fin: string, maintenant: number): number {
  return Math.max(0, Math.floor((finEditionMs(fin) - maintenant) / 1000));
}

// Décomposition : module sans dépendance (importé par le composant client).
export { decomposer, texteLecteurDecompte, type Decompte } from "./decompte.js";

// ─── Ramadan → Aïd el-Fitr ──────────────────────────────────────────────────

/** J-{n} jusqu'à l'Aïd el-Fitr à venir (hub aid), null s'il n'est pas daté. */
export function joursAvantAidElFitr(
  aujourdhui: string,
  evenements: readonly HubEvenement[] = HUBS_EVENEMENTS
): number | null {
  const aid = evenements
    .find((e) => e.slug === "aid")
    ?.joursJ.filter((j) => j.nom === "Aïd el-Fitr" && j.date >= aujourdhui)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return aid ? jours(aujourdhui, aid.date) : null;
}
