import { Etoiles, Lanterne, Lune } from "../evenement/Decor.js";
import type { VisuelEvenementAr } from "../../lib/ar.js";

/**
 * Éléments décoratifs de la page /ar (amendement 60), tous en aria-hidden et sans élément
 * focalisable : motif zellige du haut de page et décor du bandeau événement.
 */

/** Motif zellige : carré, carré à 45° (étoile à huit branches), cercle, rayons d'angle. */
export function ZelligeAr() {
  return (
    <svg className="ar-zel" aria-hidden="true">
      <defs>
        <pattern id="ar-zellige" width="96" height="96" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="#f2c14e" strokeWidth="1.4" opacity=".2">
            <rect x="26" y="26" width="44" height="44" />
            <rect x="26" y="26" width="44" height="44" transform="rotate(45 48 48)" />
            <path d="M0 0 17 17M96 0 79 17M0 96l17-17M96 96 79 79M48 0v17M48 96V79M0 48h17M96 48H79" />
            <circle cx="48" cy="48" r="11" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#ar-zellige)" />
    </svg>
  );
}

const ETOILES_LUNAIRE = [
  "left-[6%] top-[22%] h-[4px] w-[4px]",
  "left-[40%] top-[12%] h-[3px] w-[3px]",
  "left-[52%] top-[70%] h-[5px] w-[5px]",
  "left-[14%] top-[78%] h-[3px] w-[3px]",
  "left-[30%] top-[40%] h-[4px] w-[4px]",
];

export function DecorEvenementAr({ visuel }: { visuel: VisuelEvenementAr }) {
  if (visuel === "hiver") {
    return (
      <span className="ar-ev-deco" aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <i key={i} className={`ar-flocon ar-flocon-${i + 1}`} />
        ))}
      </span>
    );
  }
  if (visuel === "lunaire") {
    return (
      <span className="ar-ev-deco" aria-hidden="true">
        <Etoiles positions={ETOILES_LUNAIRE} />
        <Lune className="absolute left-[14%] top-[16%] h-[84px] w-[84px] max-sm:h-[56px] max-sm:w-[56px]" />
        <Lanterne className="absolute left-[30%] top-0 h-[78px] w-[32px] max-sm:left-[36%] max-sm:h-[52px] max-sm:w-[21px]" />
      </span>
    );
  }
  // Black Friday (vert) et visuel neutre (terre cuite) : étoile à huit branches.
  return (
    <span className="ar-ev-deco" aria-hidden="true">
      <span className="ar-grande-etoile">
        <i />
        <i />
      </span>
    </span>
  );
}
