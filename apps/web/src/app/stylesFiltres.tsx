/**
 * Styles du bouton « Filtres », sans aucune dépendance : partagés par
 * l'accueil (controlesFiltres.tsx) et les pages événement (lot EV-1b,
 * FiltresEvenement.tsx), qui n'embarquent ainsi pas les modules de filtres
 * du feed.
 */
export const NEUTRE = "border-border-strong bg-surface text-ink-muted hover:border-accent-line hover:text-accent";
export const ACTIF = "border-accent bg-accent-soft text-accent";

/** Bordure + focus communs à tous les contrôles de la barre. */
export const CADRE =
  "rounded-[9px] border transition duration-[130ms] ease-out motion-reduce:transition-none " +
  "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Ligne d'option du panneau « Filtres » (cible tactile ≥ 44 px). */
export const classeOption = (choisi: boolean) =>
  `flex min-h-11 items-center gap-3 rounded-[9px] px-3 text-sm cursor-pointer ${
    choisi ? "bg-accent-soft font-bold text-accent" : "text-ink hover:bg-surface-subtle"
  } focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent`;

/** Panneau : feuille du bas en mobile, centré à partir de sm. */
export const CLASSE_PANNEAU =
  "mx-auto mb-0 mt-auto max-h-[88vh] w-full max-w-lg overflow-hidden rounded-t-2xl border border-border bg-surface p-0 text-ink backdrop:bg-ink/50 sm:my-auto sm:rounded-2xl";

export const CLASSE_FERMER =
  "flex h-11 w-11 items-center justify-center rounded-[9px] text-ink-muted hover:bg-surface-subtle focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function IconeReglages({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true" className={className}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" strokeLinecap="round" />
      <circle cx="16" cy="7" r="2.2" />
      <circle cx="10" cy="17" r="2.2" />
    </svg>
  );
}

export function IconeFermer() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true" className="h-5 w-5">
      <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
    </svg>
  );
}
