import Link from "next/link";
import { LIENS_PRIX, TITRE_VOIR_AUSSI, cheminPrix, type ProduitPrix } from "../../content/prixLiens.js";

/**
 * « Voir aussi » vers les pages prix (amendement 66), sur les autres pages : Électroménager, fiches des
 * appareils concernés, recherche correspondante. Rien si aucun produit. Sans accès aux données.
 */
export function VoirAussiPrix({ produits, className = "" }: { produits: readonly ProduitPrix[]; className?: string }) {
  if (produits.length === 0) return null;
  return (
    <nav aria-label={TITRE_VOIR_AUSSI} className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}>
      <strong className="text-sm font-black text-ink">{TITRE_VOIR_AUSSI}</strong>
      {produits.map((p) => (
        <Link
          key={p}
          href={cheminPrix(p)}
          prefetch={false}
          className="inline-flex min-h-11 items-center rounded-[9px] border border-border-strong bg-surface px-4 text-sm font-semibold text-accent hover:bg-surface-subtle"
        >
          {LIENS_PRIX[p]}
        </Link>
      ))}
    </nav>
  );
}
