import Link from "next/link";
import { dealUrlSlug } from "@fidwastafid/schemas";
import type { OffrePrix } from "../../app/api/v1/_lib/pagesPrix.js";
import { formatPrix } from "../../lib/format.js";
import { attributsClic } from "../../lib/mesureClics.js";
import { nettoyerTitre } from "../../lib/titre.js";
import { buttonClasses } from "../Button.js";

/** Photo par la route du site (CONTRAT-V1 §6), place réservée ; même pictogramme que DealCard sans photo. */
export function PhotoPrix({ offre, alt, cote }: { offre: OffrePrix; alt: string; cote: number }) {
  if (!offre.photo) {
    return (
      <span className="px-vide" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="9" cy="9" r="2" />
          <path d="m21 15-3.5-3.5-4.5 4.5-2-2L3 19" />
        </svg>
      </span>
    );
  }
  return <img src={`/img/deals/${offre.publicId}`} alt={alt} width={cote} height={cote} loading="lazy" decoding="async" />;
}

export function CartePrix({ offre }: { offre: OffrePrix }) {
  const titre = nettoyerTitre(offre.titre, offre.enseigneNom);
  const fiche = `/deal/${dealUrlSlug(offre.titre, offre.publicId)}`;
  const barre = offre.prixNormal !== null && offre.prixNormal > offre.prixPromo ? offre.prixNormal : null;
  const bouton = "w-full min-h-11";
  return (
    <article className="px-carte" data-offre={offre.publicId}>
      <Link href={fiche} prefetch={false} className="px-fiche">
        <div className="px-photo">
          {/* alt vide : le titre, dans le même lien, dit déjà ce que montre la photo. */}
          <PhotoPrix offre={offre} alt="" cote={190} />
          {barre !== null && <span className="px-remise">-{Math.round((1 - offre.prixPromo / barre) * 100)}%</span>}
        </div>
        <div className="px-infos">
          <h3 className="line-clamp-3 sm:line-clamp-2">{titre}</h3>
          <div className="px-prix">
            <strong>{formatPrix(offre.prixPromo)} DH</strong>
            {barre !== null && <s>{formatPrix(barre)} DH</s>}
          </div>
          {offre.enseigneNom && (
            <span className="px-chez">
              Chez <strong>{offre.enseigneNom}</strong>
            </span>
          )}
        </div>
      </Link>
      <div className="px-bouton">
        {offre.lien ? (
          <a
            href={offre.lien}
            target="_blank"
            rel="noopener noreferrer"
            {...attributsClic("prix", offre.publicId)}
            lang="ar-MA"
            className={buttonClasses({ variant: "primary", size: "sm", arabic: true, className: bouton })}
          >
            شوف الدييل ↗
          </a>
        ) : (
          <Link href={fiche} prefetch={false} className={buttonClasses({ variant: "primary", size: "sm", className: bouton })}>
            Voir le deal
          </Link>
        )}
      </div>
    </article>
  );
}
