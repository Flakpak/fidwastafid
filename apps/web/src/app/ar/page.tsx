import { OG_IMAGES_DEFAUT } from "../../lib/ogDefaut.js";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "../../components/SiteHeader.js";
import { resolveCurrentUser } from "../../lib/currentUser.js";
import { fetchMesVotes } from "../api/v1/_lib/votes.js";
import { SiteFooter } from "../../components/SiteFooter.js";
import { DealCard } from "../../components/DealCard.js";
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
import { CHEMIN_AR, LANGUES_ALTERNATES, NOMBRE_OFFRES_AR, evenementAr } from "../../lib/ar.js";
import { categoriesIndexables, fetchDealsAnnonces, fetchDealsEvenement, jourDeLaPage } from "../api/v1/_lib/hubs.js";

/**
 * /ar — CONTRAT-V1 amendement 59 : page unique en arabe, indexable, au sitemap,
 * reliée à l'accueil (hreflang réciproque). Rendu serveur complet. Le contenu
 * principal est en arabe (RTL) ; l'en-tête, le pied de page et les cartes
 * d'offres restent en français (les titres des offres gardent la langue de
 * l'enseigne). `?date_test=` accepté hors production, comme les pages événement.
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

type PageParams = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PageArabe({ searchParams }: PageParams) {
  const { jour } = await jourDeLaPage(await searchParams);
  const evenement = evenementAr(jour);
  const [annonces, selection, indexables] = await Promise.all([
    // Offres annoncées par l'enseigne : pendant une édition seulement, jamais d'offre ordinaire.
    evenement?.enEdition ? fetchDealsAnnonces() : Promise.resolve([]),
    fetchDealsEvenement(NOMBRE_OFFRES_AR * 2),
    categoriesIndexables(),
  ]);
  const dejaVus = new Set(annonces.map((d) => d.publicId));
  const meilleures = selection.filter((d) => !dejaVus.has(d.publicId)).slice(0, NOMBRE_OFFRES_AR);
  // État voté persistant (seizième amendement) : mêmes appels que la page événement.
  const utilisateurCourant = await resolveCurrentUser();
  const mesVotes = utilisateurCourant
    ? await fetchMesVotes(
        utilisateurCourant.id,
        [...annonces, ...meilleures].map((d) => d.publicId)
      )
    : {};
  const rayons = indexables.filter((c) => c.hub.darija !== null);

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader collant={false} jour={jour} />
      <main lang="ar" dir="rtl" className="font-arabic mx-auto flex max-w-2xl flex-col gap-8 p-4 text-lg leading-loose">
        <header className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold">{H1_AR}</h1>
          <p className="text-ink-muted">{PRESENTATION_AR}</p>
          <p>{LIGNE_DARIJA_AR}</p>
        </header>

        {evenement && (
          <section className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold">{H2_EVENEMENT_AR}</h2>
            <p>
              <Link href={evenement.chemin} className="font-bold underline">
                {evenement.nom}
              </Link>
            </p>
            {annonces.length > 0 && (
              <div className="flex flex-col gap-3">
                {annonces.map((deal) => (
                  <div key={deal.publicId} lang="fr" dir="ltr" className="font-sans text-base leading-normal">
                    <DealCard
                      deal={deal}
                      monVote={utilisateurCourant ? (mesVotes[deal.publicId] ?? null) : undefined}
                      variant="evenement"
                      vuLe={deal.vuLe}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {meilleures.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold">{H2_MEILLEURES_AR}</h2>
            <div className="flex flex-col gap-3">
              {meilleures.map((deal) => (
                <div key={deal.publicId} lang="fr" dir="ltr" className="font-sans text-base leading-normal">
                  <DealCard
                      deal={deal}
                      monVote={utilisateurCourant ? (mesVotes[deal.publicId] ?? null) : undefined}
                      variant="evenement"
                      vuLe={deal.vuLe}
                    />
                </div>
              ))}
            </div>
          </section>
        )}

        {rayons.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold">{H2_RAYONS_AR}</h2>
            <ul className="flex flex-col gap-2">
              {rayons.map((c) => (
                <li key={c.hub.slug}>
                  <Link href={`/categorie/${c.hub.slug}`} className="underline">
                    {c.hub.darija}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-2xl font-bold">{H2_FAQ_AR}</h2>
          {FAQ_AR.map((q) => (
            <div key={q.question}>
              <h3 className="font-bold">{q.question}</h3>
              <p className="text-ink-muted">{q.reponse}</p>
            </div>
          ))}
        </section>
      </main>
      <SiteFooter langue="ar" />
    </div>
  );
}
