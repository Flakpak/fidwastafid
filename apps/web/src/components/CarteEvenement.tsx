import Link from "next/link";
import { buttonClasses } from "./Button.js";

/**
 * Carte d'événement de l'accueil (lot EV-1a), rendue par le serveur : présente
 * dès le premier octet, donc sans décalage. Toute la carte est le lien.
 */
export function CarteEvenement({ texte, href }: { texte: string; href: string }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-4">
      <Link
        href={href}
        className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-line bg-accent-soft px-5 py-3 text-ink hover:border-accent focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="text-lg font-black">{texte}</span>
        <span className={buttonClasses({ variant: "brand", size: "md" })}>Voir les promos</span>
      </Link>
    </div>
  );
}
