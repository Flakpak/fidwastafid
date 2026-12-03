import { debutJourMaroc, jourMaroc } from "@fidwastafid/schemas";

/**
 * Paramètre de preview `?date_test=AAAA-MM-JJ` (lot EV-1b) : remplace
 * « aujourd'hui » pour les calculs d'événement de la page. Ignoré en
 * production (VERCEL_ENV === "production") ; toute valeur mal formée ou
 * impossible (2027-02-30) est ignorée aussi. Règle pure, testée.
 */
export function lireDateTest(valeur: unknown, vercelEnv: string | undefined): string | null {
  if (vercelEnv === "production") return null;
  if (typeof valeur !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return null;
  const t = Date.parse(`${valeur}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === valeur ? valeur : null;
}

/**
 * Instant simulé d'un jour de test : même heure marocaine qu'à l'instant réel,
 * reportée sur le jour de test (compte à rebours de la preview).
 */
export function maintenantDuJour(jourTest: string, maintenantReel: number = Date.now()): number {
  const ecoule = maintenantReel - Date.parse(debutJourMaroc(jourMaroc(new Date(maintenantReel))));
  return Date.parse(debutJourMaroc(jourTest)) + ecoule;
}
