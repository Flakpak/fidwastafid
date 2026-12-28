import type { Deal } from "@fidwastafid/schemas";

/**
 * Retour à une liste (RETOUR-FIL-1) : ce qui est gardé dans sessionStorage quand le visiteur quitte une liste pour une page du
 * site, et les règles pour le relire. Pur, sans DOM ni React : testé dans tests/retourListe.ts. Le branchement est dans
 * useRetourListe.ts.
 *
 * L'entrée d'historique porte l'identifiant de la liste gardée ; sans lui (clic sur le logo, nouvelle visite), rien n'est relu.
 * Jamais de donnée de compte ni de vote du visiteur ici.
 */

/** Champ ajouté à `history.state`, à côté de ceux de Next. */
export const CLE_HISTORIQUE = "fidListe";
export const PREFIXE_STOCKAGE = "fid-liste:";
export const DUREE_LISTE_MS = 30 * 60_000;
export const LISTES_MAX = 5;

/** Offre qui sert de repère : sa hauteur à l'écran, en pixels depuis le haut du cadre. */
export interface Repere {
  id: string;
  haut: number;
}

export interface ListeGardee<T> {
  id: string;
  adresse: string;
  repere: Repere | null;
  donnees: T;
}

type Stockage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

/** Même forme d'où que vienne l'adresse (routeur ou barre du navigateur). */
export function adresseListe(chemin: string, recherche: string): string {
  const params = new URLSearchParams(recherche).toString();
  return params ? `${chemin}?${params}` : chemin;
}

/** Valeur stockée : `heure|json`, pour trier les listes sans les décoder. */
function heureDe(valeur: string | null): number {
  const heure = Number.parseInt(valeur ?? "", 10);
  return Number.isFinite(heure) ? heure : 0;
}

export function heureGardee(stockage: Stockage, id: string): number {
  return heureDe(stockage.getItem(PREFIXE_STOCKAGE + id));
}

/**
 * Garde une liste, au plus LISTES_MAX, les plus récentes. `false` si le stockage refuse : la version précédente de cette liste
 * est alors retirée, une liste dépassée ne doit pas revenir.
 */
export function garderListe<T>(stockage: Stockage, { id, ...reste }: ListeGardee<T>, heure: number): boolean {
  const cle = PREFIXE_STOCKAGE + id;
  const autres: { cle: string; heure: number }[] = [];
  for (let i = 0; i < stockage.length; i++) {
    const k = stockage.key(i);
    if (k?.startsWith(PREFIXE_STOCKAGE) && k !== cle) autres.push({ cle: k, heure: heureDe(stockage.getItem(k)) });
  }
  autres.sort((a, b) => b.heure - a.heure);
  for (const a of autres.splice(LISTES_MAX - 1)) stockage.removeItem(a.cle);

  const valeur = `${heure}|${JSON.stringify(reste)}`;
  try {
    stockage.setItem(cle, valeur);
    return true;
  } catch {
    // Stockage plein : la liste qu'on quitte compte plus que les précédentes.
    for (const a of autres) stockage.removeItem(a.cle);
  }
  try {
    stockage.setItem(cle, valeur);
    return true;
  } catch {
    stockage.removeItem(cle);
    return false;
  }
}

/** `null` pour toute liste absente, périmée, d'une autre adresse ou illisible. */
export function relireListe<T>(
  stockage: Stockage,
  id: string,
  adresse: string,
  maintenant: number,
  valide: (donnees: unknown, adresse: string) => donnees is T
): ListeGardee<T> | null {
  const valeur = stockage.getItem(PREFIXE_STOCKAGE + id);
  if (!valeur) return null;
  const age = maintenant - heureDe(valeur);
  if (age < 0 || age > DUREE_LISTE_MS) return null;
  let lu: Partial<ListeGardee<unknown>> | null;
  try {
    lu = JSON.parse(valeur.slice(valeur.indexOf("|") + 1)) as typeof lu;
  } catch {
    return null;
  }
  if (!lu || lu.adresse !== adresse || !valide(lu.donnees, adresse)) return null;
  const repere = typeof lu.repere?.id === "string" && Number.isFinite(lu.repere.haut) ? lu.repere : null;
  return { id, adresse, repere, donnees: lu.donnees };
}

/** Liste paginée par curseur (fil, pages événement). */
export interface DonneesPaginees<D extends Deal = Deal> {
  deals: D[];
  curseur: string | null;
}

export function estListePaginee(d: unknown): d is DonneesPaginees {
  const { deals, curseur } = (d ?? {}) as Partial<DonneesPaginees>;
  return (
    (curseur === null || typeof curseur === "string") &&
    Array.isArray(deals) &&
    deals.length > 0 &&
    deals.every(
      (x: Partial<Deal> | null) =>
        typeof x?.publicId === "string" && typeof x.titre === "string" && typeof x.prixPromo === "number" && typeof x.score === "number"
    )
  );
}
