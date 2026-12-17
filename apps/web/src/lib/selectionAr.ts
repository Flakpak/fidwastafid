/**
 * Choix des offres de la page /ar (CONTRAT-V1 amendements 59 et 60) : règles
 * PURES, aucune base, aucun réseau. Testées dans tests/selectionAr.ts.
 *
 * Base : la sélection des pages événement (selectionEvenement, déjà filtrée par
 * la règle de remise SEUIL-1). Ici seulement le choix des 12 offres affichées,
 * des trois offres flottantes et des offres du bandeau.
 */

export interface OffreAr {
  publicId: string;
  categorie: string;
  /** Slug de l'enseigne ; null pour un deal sans enseigne. */
  enseigne: string | null;
  prixPromo: number;
  prixNormal: number;
}

/** Rayons de la page, dans l'ordre du choix. */
export const RAYONS_AR = ["Électroménager", "High-Tech", "Mode", "Beauté", "Maison", "Bricolage & Jardin"] as const;
export const NOMBRE_OFFRES_AR = 12;
export const NOMBRE_FLOTTANTES_AR = 3;
export const NOMBRE_BANDEAU_AR = 6;

/** Remise affichée (pourcentage entier, comme les cartes) ; 0 sans prix d'origine exploitable. */
export function remiseAr(o: Pick<OffreAr, "prixPromo" | "prixNormal">): number {
  if (!o.prixNormal || o.prixNormal <= o.prixPromo) return 0;
  return Math.round((1 - o.prixPromo / o.prixNormal) * 100);
}

/** Économie en dirhams ; 0 si le prix d'origine n'est pas supérieur au prix courant. */
export function economieAr(o: Pick<OffreAr, "prixPromo" | "prixNormal">): number {
  return o.prixNormal > o.prixPromo ? o.prixNormal - o.prixPromo : 0;
}

/** Remise décroissante ; à remise égale, prix d'origine le plus élevé devant ; sinon ordre d'origine. */
function parMeilleureRemise<T extends OffreAr>(offres: readonly T[]): T[] {
  return offres
    .map((o, i) => ({ o, i }))
    .sort((a, b) => remiseAr(b.o) - remiseAr(a.o) || b.o.prixNormal - a.o.prixNormal || a.i - b.i)
    .map((x) => x.o);
}

/**
 * Les `nombre` offres du bloc « أفضل العروض دابا ».
 * 1. Premier tour : la plus forte remise de chaque rayon (ordre de RAYONS_AR).
 * 2. Second tour : la meilleure offre suivante de chaque rayon, d'une autre enseigne que la
 *    première ; à défaut, de la même.
 * 3. Complément : le reste de la sélection par remise décroissante.
 * Jamais de doublon, jamais une offre de `exclus` (déjà montrée dans le bloc événement).
 */
export function choisirOffresAr<T extends OffreAr>(
  candidates: readonly T[],
  exclus: Iterable<string> = [],
  nombre: number = NOMBRE_OFFRES_AR
): T[] {
  const interdits = new Set(exclus);
  const vues = new Set<string>();
  const disponibles = parMeilleureRemise(candidates).filter((o) => {
    if (interdits.has(o.publicId) || vues.has(o.publicId)) return false;
    vues.add(o.publicId);
    return true;
  });
  const parRayon = RAYONS_AR.map((r) => disponibles.filter((o) => o.categorie === r));
  const choisies: T[] = [];
  const prises = new Set<string>();
  const prendre = (o: T | undefined) => {
    if (o && choisies.length < nombre && !prises.has(o.publicId)) {
      prises.add(o.publicId);
      choisies.push(o);
    }
  };
  for (const liste of parRayon) prendre(liste[0]);
  for (const liste of parRayon) {
    const [premiere, ...suite] = liste;
    if (!premiere) continue;
    prendre(suite.find((o) => o.enseigne !== premiere.enseigne) ?? suite[0]);
  }
  for (const o of disponibles) prendre(o);
  return choisies;
}

/**
 * Les trois offres flottantes du haut de page, parmi les offres affichées : les plus fortes
 * économies en dirhams, de rayons différents (moins de trois si les rayons manquent).
 */
export function offresFlottantes<T extends OffreAr>(offres: readonly T[], nombre: number = NOMBRE_FLOTTANTES_AR): T[] {
  const parEconomie = offres
    .map((o, i) => ({ o, i }))
    .sort((a, b) => economieAr(b.o) - economieAr(a.o) || a.i - b.i)
    .map((x) => x.o);
  const rayons = new Set<string>();
  const choisies: T[] = [];
  for (const o of parEconomie) {
    if (choisies.length >= nombre) break;
    if (rayons.has(o.categorie)) continue;
    rayons.add(o.categorie);
    choisies.push(o);
  }
  return choisies;
}

/** Offres du bandeau défilant : les premières des offres affichées qui ne flottent pas. */
export function offresBandeau<T extends OffreAr>(
  offres: readonly T[],
  flottantes: readonly T[],
  nombre: number = NOMBRE_BANDEAU_AR
): T[] {
  const flottent = new Set(flottantes.map((o) => o.publicId));
  return offres.filter((o) => !flottent.has(o.publicId)).slice(0, nombre);
}
