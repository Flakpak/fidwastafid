import type { Deal } from "@fidwastafid/schemas";
import { CarteDealGrille } from "./Vignettes.js";

/** Fondu de 24 px sur les bords gauche et droit. */
const FONDU =
  "[mask-image:linear-gradient(to_right,transparent,#000_24px,#000_calc(100%-24px),transparent)]";

/**
 * Ligne défilante unique des meilleures promos (correctifs du 03/12 (2)) :
 * cartes de 180 px, défilement CSS continu sur la liste dupliquée (copie en
 * aria-hidden, liens hors tabulation), pause au survol et au focus, sans barre
 * de défilement. Sous prefers-reduced-motion : ni animation ni copie, une
 * grille statique des 4 premières cartes (2 colonnes, 4 dès 1024 px).
 * L'appelant passe 4 à 12 deals (ligneDefilante) ; rien sous 4.
 */
export function LigneMeilleures({
  deals,
  bordure,
  badgeDe,
}: {
  deals: readonly Deal[];
  bordure: "fine" | "vert";
  /** Badge d'une offre rattachée à l'événement (amendement 63). */
  badgeDe?: (d: Deal) => string | undefined;
}) {
  if (deals.length < 4) return null;
  const cartes = (copie: boolean) => (
    <ul aria-hidden={copie || undefined} className="flex shrink-0 gap-3 pr-3">
      {deals.map((d) => (
        <li key={d.publicId} className="flex w-[180px] shrink-0">
          <CarteDealGrille deal={d} bordure={bordure} horsTabulation={copie} badge={badgeDe?.(d)} />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <div className={`ev-ligne overflow-hidden motion-reduce:hidden ${FONDU}`}>
        <div className={`ev-ligne-piste ev-ligne-${deals.length} flex w-max`}>
          {cartes(false)}
          {cartes(true)}
        </div>
      </div>
      <ul className="hidden grid-cols-2 gap-3 motion-reduce:grid lg:grid-cols-4">
        {deals.slice(0, 4).map((d) => (
          <li key={d.publicId} className="flex">
            <CarteDealGrille deal={d} bordure={bordure} badge={badgeDe?.(d)} />
          </li>
        ))}
      </ul>
    </>
  );
}
