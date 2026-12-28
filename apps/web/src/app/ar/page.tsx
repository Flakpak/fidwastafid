import { OG_IMAGES_DEFAUT } from "../../lib/ogDefaut.js";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "../../components/SiteHeader.js";
import { SiteFooter } from "../../components/SiteFooter.js";
import { CarteOffreAr, LigneBandeau, OffreFlottante } from "../../components/ar/OffresAr.js";
import { DecorEvenementAr, ZelligeAr } from "../../components/ar/DecorsAr.js";
import { RayonsAr } from "../../components/ar/RayonsAr.js";
import {
  DESCRIPTION_AR,
  FAQ_AR,
  H1_AR,
  H2_EVENEMENT_AR,
  H2_FAQ_AR,
  H2_MEILLEURES_AR,
  H2_RAYONS_AR,
  LIGNE_DARIJA_AR,
  PRESENTATION_AR,
  TITRE_AR,
} from "../../../content/ar.js";
import { CHEMIN_AR, LANGUES_ALTERNATES, evenementAr, visuelEvenementAr } from "../../lib/ar.js";
import { etatEvenement, evenementParSlug } from "../../lib/hubs.js";
import { offresBandeau, offresFlottantes } from "../../lib/selectionAr.js";
import { evenementsDuSite } from "../api/v1/_lib/evenements.js";
import { categoriesIndexables, fetchDealsAnnonces, fetchDealsAr, jourDeLaPage } from "../api/v1/_lib/hubs.js";

/**
 * /ar — CONTRAT-V1 amendements 59 et 60 : page unique en arabe, indexable, au sitemap, reliée à
 * l'accueil (hreflang réciproque). Rendu serveur complet, lisible sans JavaScript. Le contenu
 * principal est en arabe (RTL) ; l'en-tête, le pied de page et les titres d'offres restent en
 * français (langue de l'enseigne). Cartes verticales, sans vote. `?date_test=` accepté hors
 * production, comme les pages événement.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: TITRE_AR },
  description: DESCRIPTION_AR,
  alternates: { canonical: CHEMIN_AR, languages: LANGUES_ALTERNATES },
  openGraph: {
    title: TITRE_AR,
    description: DESCRIPTION_AR,
    url: CHEMIN_AR,
    type: "website",
    locale: "ar_MA",
    images: OG_IMAGES_DEFAUT,
  },
};

/** Offres annoncées affichées au plus, comme le bloc des meilleures offres. */
const MAX_ANNONCES_AR = 12;

type PageParams = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const FLECHE = (
  <svg className="ar-fleche" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);

export default async function PageArabe({ searchParams }: PageParams) {
  const { jour } = await jourDeLaPage(await searchParams);
  const evenements = await evenementsDuSite();
  const evenement = evenementAr(jour, evenements);
  // Offres annoncées par l'enseigne : pendant une édition seulement, jamais d'offre ordinaire.
  const hub = evenement?.enEdition ? evenementParSlug(evenement.slug, evenements) : null;
  const annonces = hub ? await fetchDealsAnnonces(hub.slug, etatEvenement(hub, jour).edition, MAX_ANNONCES_AR) : [];
  const [meilleures, indexables] = await Promise.all([
    fetchDealsAr(annonces.map((d) => d.publicId).sort().join(",")),
    categoriesIndexables(),
  ]);
  const offres = meilleures.map((deal) => ({
    deal,
    publicId: deal.publicId,
    categorie: deal.categorie,
    enseigne: deal.enseigneSlug ?? null,
    prixPromo: deal.prixPromo,
    prixNormal: deal.prixNormal ?? 0,
  }));
  const flottantes = offresFlottantes(offres);
  const bandeau = offresBandeau(offres, flottantes);
  // Le défilement boucle sur deux moitiés identiques : chacune porte au moins six lignes.
  const moitie = bandeau.length === 0 ? [] : Array.from({ length: Math.max(bandeau.length, 6) }, (_, i) => bandeau[i % bandeau.length]!);
  const rayons = indexables.filter((c) => c.hub.darija !== null).map((c) => ({ slug: c.hub.slug, libelle: c.hub.darija! }));
  const [premier, deuxieme, ...reste] = H1_AR.split(" ");

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader collant={false} jour={jour} />
      <main lang="ar" dir="rtl" className="ar-page">
        <section className="ar-hero">
          <ZelligeAr />
          <div className="ar-in">
            <div>
              <h1>
                <span>{premier}</span> <span className="ar-o">{deuxieme}</span> <span className="ar-x">{reste.join(" ")}</span>
              </h1>
              <p className="ar-lead">{PRESENTATION_AR}</p>
              <p className="ar-dj">{LIGNE_DARIJA_AR}</p>
              {meilleures.length > 0 && (
                <a className="ar-go" href="#offres">
                  {H2_MEILLEURES_AR}
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 5v14M6 13l6 6 6-6" />
                  </svg>
                </a>
              )}
            </div>
            {flottantes.length > 0 && (
              <div className="ar-stage" aria-hidden="true">
                {flottantes.map((o, i) => (
                  <OffreFlottante key={o.publicId} deal={o.deal} classe={`ar-f${i + 1}`} />
                ))}
              </div>
            )}
          </div>
        </section>

        {moitie.length > 0 && (
          <div className="ar-mq" aria-hidden="true">
            <div>
              {[0, 1].flatMap((copie) => moitie.map((o, i) => <LigneBandeau key={`${copie}-${i}`} deal={o.deal} />))}
            </div>
          </div>
        )}

        {evenement && (
          <section className="ar-in ar-sec">
            <h2>{H2_EVENEMENT_AR}</h2>
            <Link href={evenement.chemin} className={`ar-ev ev ar-ev--${visuelEvenementAr(evenement.slug)}`}>
              <DecorEvenementAr visuel={visuelEvenementAr(evenement.slug)} />
              <strong>{evenement.nom}</strong>
              {FLECHE}
            </Link>
            {annonces.length > 0 && (
              <ul className="ar-grid">
                {annonces.map((deal) => (
                  <li key={deal.publicId}>
                    <CarteOffreAr deal={deal} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {meilleures.length > 0 && (
          <section className="ar-in ar-sec" id="offres">
            <h2>{H2_MEILLEURES_AR}</h2>
            <ul className="ar-grid">
              {meilleures.map((deal) => (
                <li key={deal.publicId}>
                  <CarteOffreAr deal={deal} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {rayons.length > 0 && (
          <section className="ar-in ar-sec">
            <h2>{H2_RAYONS_AR}</h2>
            <RayonsAr rayons={rayons} />
          </section>
        )}

        <section className="ar-in ar-sec ar-faq">
          <h2>{H2_FAQ_AR}</h2>
          <div>
            {FAQ_AR.map((q, i) => (
              <details key={q.question} open={i === 0}>
                <summary>
                  {q.question}
                  <i aria-hidden="true" />
                </summary>
                <p>{q.reponse}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter langue="ar" />
    </div>
  );
}
