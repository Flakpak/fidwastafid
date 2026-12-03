/**
 * Décomposition du compte à rebours (lot EV-1b). Module SANS DÉPENDANCE : il
 * est importé par le composant client CompteARebours. Le faire passer par
 * evenementVisuel.ts tirait @fidwastafid/schemas, donc zod entier (58 ko),
 * dans le bundle client de la page Black Friday (−8 points Lighthouse mesurés).
 */
export interface Decompte {
  jours: number;
  heures: number;
  minutes: number;
  secondes: number;
}

export function decomposer(total: number): Decompte {
  const s = Math.max(0, Math.floor(total));
  return {
    jours: Math.floor(s / 86_400),
    heures: Math.floor((s % 86_400) / 3_600),
    minutes: Math.floor((s % 3_600) / 60),
    secondes: s % 60,
  };
}

/** Texte pour lecteur d'écran (non affiché), à la minute. */
export function texteLecteurDecompte(total: number): string {
  const d = decomposer(total);
  return `Fin dans ${d.jours} jours ${d.heures} heures ${d.minutes} min`;
}
