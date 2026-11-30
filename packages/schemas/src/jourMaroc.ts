/**
 * Jour marocain à décalage fixe (lot TZ-1, CONTRAT-V1 §3, vingt-huitième
 * amendement) : GMT (UTC+0) permanent depuis le 20/09/2026, décret
 * n° 2.26.530. Aucune dépendance au tzdata, périmé dans une partie des
 * environnements. Jumelle SQL : public.jour_maroc() (migration 0035).
 */
export const MAROC_UTC_OFFSET_MIN = 0;

const decale = (date: Date) => new Date(date.getTime() + MAROC_UTC_OFFSET_MIN * 60_000);

/** Jour marocain d'un instant, AAAA-MM-JJ. */
export function jourMaroc(date: Date = new Date()): string {
  return decale(date).toISOString().slice(0, 10);
}

const instant = (jour: string, heure: string) =>
  new Date(Date.parse(`${jour}T${heure}Z`) - MAROC_UTC_OFFSET_MIN * 60_000).toISOString();

/** Début d'un jour marocain (AAAA-MM-JJ), en instant UTC. */
export function debutJourMaroc(jour: string): string {
  return instant(jour, "00:00:00.000");
}

/** Fin d'un jour marocain (AAAA-MM-JJ), en instant UTC. */
export function finJourMaroc(jour: string): string {
  return instant(jour, "23:59:59.999");
}

/** Date et heure marocaines affichées, quel que soit le fuseau du navigateur. */
export function dateHeureMaroc(iso: string): string {
  return decale(new Date(iso)).toLocaleString("fr-FR", { timeZone: "UTC" });
}
