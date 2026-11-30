import { finJourMaroc, type Deal } from "@fidwastafid/schemas";

export type Urgence = { mode: "expiree" } | { mode: "compte-a-rebours"; finUtc: string } | { mode: "lointaine" } | null;

/**
 * Classification stable (pas de tick) de l'urgence d'un deal selon sa
 * dateFin — partagée entre DealCard (feed) et la page deal, pour ne pas
 * dupliquer le calcul de date. Seul le mode "compte-a-rebours" a besoin
 * d'un composant client pour la valeur qui bouge (UrgenceCountdown).
 */
export function urgence(deal: Pick<Deal, "dateFin" | "statut">): Urgence {
  if (!deal.dateFin) return null;
  if (deal.statut === "expire") return { mode: "expiree" };
  // Instant UTC à décalage fixe : indépendant du fuseau de qui l'exécute (lot TZ-1).
  const finUtc = finJourMaroc(deal.dateFin);
  const finMs = Date.parse(finUtc) - Date.now();
  if (finMs <= 0) return { mode: "expiree" };
  if (finMs <= 48 * 3600 * 1000) return { mode: "compte-a-rebours", finUtc };
  return { mode: "lointaine" };
}
