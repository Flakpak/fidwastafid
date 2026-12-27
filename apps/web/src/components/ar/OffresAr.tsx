import Link from "next/link";
import { dealUrlSlug, type Deal } from "@fidwastafid/schemas";
import { formatPrix } from "../../lib/format.js";
import { attributsClic } from "../../lib/mesureClics.js";
import { remiseAr } from "../../lib/selectionAr.js";
import { nettoyerTitre } from "../../lib/titre.js";

/**
 * Éléments d'offre de la page /ar (amendement 60) : étoile de remise, carte verticale sans vote,
 * offre flottante et ligne du bandeau défilant. Styles : src/app/ar/ar.css (préfixe « ar- »).
 * Textes : uniquement ceux déjà présents sur le site (libellé du bouton de DealCard, « DH »).
 */

type OffreAffichee = Pick<
  Deal,
  "publicId" | "titre" | "enseigneNom" | "prixPromo" | "prixNormal" | "imageKey" | "lien"
>;

const pctOffre = (d: OffreAffichee) => remiseAr({ prixPromo: d.prixPromo, prixNormal: d.prixNormal ?? 0 });

/** Étoile à huit branches : deux carrés dont l'un tourne à l'envers ; rien si la remise est nulle. */
export function EtoileRemise({ pct }: { pct: number }) {
  if (pct <= 0) return null;
  return (
    <span className="ar-etoile">
      <i />
      <i />
      <b dir="ltr">{`-${pct}%`}</b>
    </span>
  );
}

/** Photo de l'offre ; emplacement neutre si elle manque. Dimensions réservées (CSS + attributs). */
function Photo({ deal, chargement }: { deal: OffreAffichee; chargement: "lazy" | "eager" }) {
  if (!deal.imageKey) {
    return (
      <span className="ar-vide" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="9" cy="9" r="2" />
          <path d="m21 15-3.5-3.5-4.5 4.5-2-2L3 19" />
        </svg>
      </span>
    );
  }
  return (
    <img
      src={`/img/deals/${deal.publicId}`}
      alt=""
      width={240}
      height={170}
      loading={chargement}
      decoding="async"
      fetchPriority={chargement === "eager" ? "low" : undefined}
    />
  );
}

const lienDeal = (d: OffreAffichee) => `/deal/${dealUrlSlug(d.titre, d.publicId)}`;

/** Carte verticale : photo, étoile de remise, titre nettoyé sur 2 lignes, enseigne, prix, prix barré, bouton. */
export function CarteOffreAr({ deal, chargement = "lazy" }: { deal: OffreAffichee; chargement?: "lazy" | "eager" }) {
  const titre = nettoyerTitre(deal.titre, deal.enseigneNom);
  const href = lienDeal(deal);
  const pct = pctOffre(deal);
  return (
    <article className="ar-carte" data-offre={deal.publicId}>
      <Link className="ar-photo" href={href} aria-label={titre}>
        <Photo deal={deal} chargement={chargement} />
        <EtoileRemise pct={pct} />
      </Link>
      <div className="ar-cb">
        <h3 dir="ltr" lang="fr" className="line-clamp-2">
          {titre}
        </h3>
        {deal.enseigneNom && (
          <p className="ar-en" dir="ltr">
            {deal.enseigneNom}
          </p>
        )}
        <p className="ar-px" dir="ltr">
          <strong>
            {formatPrix(deal.prixPromo)}
            <small> DH</small>
          </strong>
          {deal.prixNormal ? <s>{formatPrix(deal.prixNormal)} DH</s> : null}
        </p>
        {/* Même règle de lien et de libellé que DealCard : lien de l'enseigne s'il existe, sinon la fiche. */}
        {deal.lien ? (
          <a className="ar-btn" href={deal.lien} target="_blank" rel="noopener noreferrer" {...attributsClic("arabe", deal.publicId)}>
            شوف الدييل ↗
          </a>
        ) : (
          <Link className="ar-btn" href={href} lang="fr">
            Voir le deal
          </Link>
        )}
      </div>
    </article>
  );
}

/** Offre flottante du haut de page : décorative, aucun élément focalisable. */
export function OffreFlottante({ deal, classe }: { deal: OffreAffichee; classe: string }) {
  return (
    <div className={`ar-fl ${classe}`}>
      <Photo deal={deal} chargement="eager" />
      <b dir="ltr">{formatPrix(deal.prixPromo)} DH</b>
      <EtoileRemise pct={pctOffre(deal)} />
    </div>
  );
}

/** Ligne du bandeau défilant : titre, prix, remise ; décorative. */
export function LigneBandeau({ deal }: { deal: OffreAffichee }) {
  const pct = pctOffre(deal);
  return (
    <span className="ar-mi" dir="ltr">
      {nettoyerTitre(deal.titre, deal.enseigneNom)}
      <b>{formatPrix(deal.prixPromo)} DH</b>
      {pct > 0 && <em>{`-${pct}%`}</em>}
    </span>
  );
}
