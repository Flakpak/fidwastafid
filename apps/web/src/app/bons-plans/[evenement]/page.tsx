import { OG_IMAGES_DEFAUT } from "../../../lib/ogDefaut.js";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageEvenement } from "../../../components/evenement/PageEvenement.js";
import { SiteFooter } from "../../../components/SiteFooter.js";
import { SiteHeader } from "../../../components/SiteHeader.js";
import {
  evenementParSlug,
  etatEvenement,
  noteEdition,
  LIMITE_DEALS_EVENEMENT_EN_COURS,
  LIMITE_DEALS_HORS_SAISON,
  textesEvenement,
} from "../../../lib/hubs.js";
import { maillonsEvenement } from "../../../lib/calendrier.js";
import { estBlackFriday, joursAvantAidElFitr, joursAvantProchainRendezVous, secondesRestantes } from "../../../lib/evenementVisuel.js";
import { lienWhatsApp } from "../../../lib/liens.js";
import { lireDateTest } from "../../../lib/dateTest.js";
import { resolveCurrentUser } from "../../../lib/currentUser.js";
import { fetchMesVotes } from "../../api/v1/_lib/votes.js";
import { categoriesIndexables, fetchDealsEvenement, jourDeLaPage } from "../../api/v1/_lib/hubs.js";
import { CLASSE_ANTON } from "../../polices.js";

/**
 * /bons-plans/[evenement] — CONTRAT-V1 §3, vingt-deuxième amendement (lot
 * SEO-3). Liste fermée (content/hubs.ts) ; hors liste → 404. URL sans année,
 * réutilisée à chaque édition. Jamais de 404 hors saison :
 * - toujours : deals publiés actifs REVUS À LA SOURCE dans les 48 dernières
 *   heures, remise de 20 à 80 % (vingt-septième amendement, lot EV-0) ;
 * - dans la fenêtre d'une édition : 60 max ; sous 8 deals, une phrase
 *   l'annonce (page toujours indexable) ;
 * - hors fenêtre : annonce de la prochaine édition, 12 max ;
 * - aucune édition configurée : idem, mais `noindex, follow` (et hors sitemap).
 * Le jour courant est le jour marocain (public.jour_maroc(), lot TZ-1), ou
 * `?date_test=` hors production (lot EV-1b).
 *
 * Refonte visuelle (lot EV-1b, quarante-et-unième amendement) : H1 = nom de
 * l'événement, en-tête « fête » ou Black Friday, filtres `?filtre=` dont la
 * canonical reste la page sans paramètre. Title, meta description et JSON-LD
 * inchangés.
 */
export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ evenement: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: PageParams): Promise<Metadata> {
  const { evenement: slug } = await params;
  const evenement = evenementParSlug(slug);
  if (!evenement) return { title: "Événement introuvable" };

  const { jour } = await jourDeLaPage(await searchParams);
  const { indexable } = etatEvenement(evenement, jour);
  const { titre: title, intro: description } = textesEvenement(evenement, jour);
  const canonical = `/bons-plans/${evenement.slug}`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title, description, url: canonical, type: "website", images: OG_IMAGES_DEFAUT },
  };
}

export default async function EvenementPage({ params, searchParams }: PageParams) {
  const { evenement: slug } = await params;
  const evenement = evenementParSlug(slug);
  if (!evenement) notFound();

  const brut = await searchParams;
  const { jour, maintenant } = await jourDeLaPage(brut);
  const { edition } = etatEvenement(evenement, jour);
  const { intro } = textesEvenement(evenement, jour);
  const [deals, indexables, utilisateurCourant] = await Promise.all([
    fetchDealsEvenement(edition ? LIMITE_DEALS_EVENEMENT_EN_COURS : LIMITE_DEALS_HORS_SAISON),
    categoriesIndexables(),
    resolveCurrentUser(),
  ]);
  const mesVotes = utilisateurCourant
    ? await fetchMesVotes(
        utilisateurCourant.id,
        deals.map((d) => d.publicId)
      )
    : {};

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader collant={false} jour={jour} />
      <main>
        <PageEvenement
          evenement={evenement}
          maillons={maillonsEvenement(evenement.nom)}
          edition={edition}
          intro={intro}
          note={edition ? noteEdition(edition, deals.length) : null}
          deals={deals}
          filtreBrut={brut.filtre}
          dateTest={lireDateTest(brut.date_test, process.env.VERCEL_ENV)}
          mesVotes={mesVotes}
          connecte={Boolean(utilisateurCourant)}
          vide="Aucune promotion à afficher pour l'instant."
          titreLiens="Parcourir par catégorie"
          liens={indexables.map((c) => ({ href: `/categorie/${c.hub.slug}`, libelle: c.hub.categorie, nombre: c.nombre }))}
          joursAvantAid={edition && evenement.slug === "ramadan" ? joursAvantAidElFitr(jour) : null}
          joursAvantDebut={edition ? null : joursAvantProchainRendezVous(evenement.slug, jour)}
          secondesRestantes={edition && estBlackFriday(evenement.slug) ? secondesRestantes(edition.fin, maintenant) : 0}
          whatsapp={lienWhatsApp()}
          classeAnton={CLASSE_ANTON}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
