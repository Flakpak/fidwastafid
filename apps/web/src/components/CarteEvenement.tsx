import { buttonClasses } from "./Button.js";
import { LienEvenement } from "./LienEvenement.js";

/**
 * Carte d'événement de l'accueil (lot EV-1a), rendue par le serveur : présente
 * dès le premier octet, donc sans décalage. Toute la carte est le lien.
 */
export function CarteEvenement({ texte, href, evenement }: { texte: string; href: string; evenement: string }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-4">
      <LienEvenement
        href={href}
        evenement={evenement}
        emplacement="carte-accueil"
        className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-line bg-accent-soft px-5 py-3 text-ink hover:border-accent focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="text-lg font-black">{texte}</span>
        <span className={buttonClasses({ variant: "brand", size: "md" })}>Voir les promos</span>
      </LienEvenement>
    </div>
  );
}
