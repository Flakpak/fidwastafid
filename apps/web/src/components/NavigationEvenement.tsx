import { LienEvenement } from "./LienEvenement.js";

/**
 * Ligne de navigation sous l'en-tête, sous 1024 px (lot EV-1a) : 44 px, pleine
 * largeur, un seul lien. Hors de l'en-tête, donc jamais collante et
 * indépendante de la longueur du pseudo.
 */
export function NavigationEvenement({ href, libelle, evenement }: { href: string; libelle: string; evenement: string }) {
  return (
    <div data-navigation-evenement className="h-11 border-b border-border bg-surface lg:hidden">
      <LienEvenement
        href={href}
        evenement={evenement}
        emplacement="ligne-mobile"
        className="flex h-full w-full items-center justify-center px-4 text-sm font-bold text-accent hover:text-accent-hi"
      >
        <span className="truncate">{libelle}</span>
      </LienEvenement>
    </div>
  );
}
