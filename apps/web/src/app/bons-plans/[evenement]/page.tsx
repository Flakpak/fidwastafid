import { OG_IMAGES_DEFAUT } from "../../../lib/ogDefaut.js";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageEvenement } from "../../../components/evenement/PageEvenement.js";
import { SiteFooter } from "../../../components/SiteFooter.js";
import { SiteHeader } from "../../../components/SiteHeader.js";
import {
  evenementParSlug,
  etatEvenement,
  h1Evenement,
  noteEdition,
  LIMITE_DEALS_EVENEMENT_EN_COURS,
  LIMITE_DEALS_HORS_SAISON,
  textesEvenement,
} from "../../../lib/hubs.js";
import { maillonsEvenement } from "../../../lib/calendrier.js";
import {
  categoriesDesDeals,
  estBlackFriday,
  joursAvantAidElFitr,
  joursAvantProchainRendezVous,
  secondesRestantes,
} from "../../../lib/evenementVisuel.js";
import type { Deal } from "@fidwastafid/schemas";
import { lienWhatsApp } from "../../../lib/liens.js";
import { lireDateTest } from "../../../lib/dateTest.js";
import { resolveCurrentUser } from "../../../lib/currentUser.js";
import { fetchMesVotes } from "../../api/v1/_lib/votes.js";
import {
  categoriesIndexables,
  fetchCategoriesEvenement,
  fetchDealsAnnonces,
  fetchDealsEvenement,
  jourDeLaPage,
} from "../../api/v1/_lib/hubs.js";
import { CLASSE_ANTON } from "../../polices.js";

/**
 * /bons-plans/[evenement] — CONTRAT-V1 §3, vingt-deuxième amendement (lot
 * SEO-3). Liste fermée (content/hubs.ts) ; hors liste → 404. URL sans année,
 * réutilisée à chaque édition. Jamais de 404 hors saison :
 * - toujours : deals publiés actifs REVUS À LA SOURCE dans les 48 dernières
 *   heures, tous rayons, règle de remise SEUIL-1 (amendement 54) ;
 * - dans la fenêtre d'une édition : bloc des offres annoncées par les enseignes
 *   (masqué s'il est vide) puis 60 autres bons plans au plus ; sous 8 deals,
 *   une phrase l'annonce ;
 * - hors fenêtre : annonce de la prochaine édition, 12 max ;
 * - avec des textes validés : indexable et au sitemap, en ou hors saison ;
 *   sans textes : `noindex, follow` (et hors sitemap).
 * Le jour courant est le jour marocain (public.jour_maroc(), lot TZ-1), ou
 * `?date_test=` hors production (lot EV-1b).
 *
 * Refonte visuelle (lot EV-1b, quarante-et-unième amendement) : H1 = nom de
 * l'événement (soldes d'hiver : titre validé), en-tête « fête » ou Black Friday,
 * filtres `?filtre=` dont la canonical reste la page sans paramètre.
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
  const limite = edition ? LIMITE_DEALS_EVENEMENT_EN_COURS : LIMITE_DEALS_HORS_SAISON;
  const [deals, annonces, presentes, indexables, utilisateurCourant] = await Promise.all([
    fetchDealsEvenement(limite),
    edition ? fetchDealsAnnonces() : Promise.resolve([]),
    fetchCategoriesEvenement(),
    categoriesIndexables(),
    resolveCurrentUser(),
  ]);
  const categories = categoriesDesDeals(presentes.map((categorie) => ({ categorie: categorie as Deal["categorie"] })));
  // Filtre de catégorie : appliqué à tous les deals retenus, avant la limite d'affichage.
  const choisie = categories.find((c) => c.slug === brut.filtre);
  const dealsCategorie = choisie ? await fetchDealsEvenement(limite, choisie.categorie) : null;
  const mesVotes = utilisateurCourant
    ? await fetchMesVotes(
        utilisateurCourant.id,
        [...annonces, ...deals, ...(dealsCategorie ?? [])].map((d) => d.publicId)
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
          note={edition ? noteEdition(edition, new Set([...annonces, ...deals].map((d) => d.publicId)).size) : null}
          deals={deals}
          annonces={annonces}
          categories={categories}
          dealsCategorie={dealsCategorie}
          titrePrincipal={h1Evenement(evenement, jour)}
          filtreBrut={brut.filtre}
          dateTest={lireDateTest(brut.date_test, process.env.APP_ENV)}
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
