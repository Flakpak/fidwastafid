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
  hubParCategorie,
} from "../../../lib/hubs.js";
import { maillonsEvenement } from "../../../lib/calendrier.js";
import {
  estBlackFriday,
  joursAvantAidElFitr,
  joursAvantProchainRendezVous,
  secondesRestantes,
} from "../../../lib/evenementVisuel.js";
import { CATEGORIES } from "@fidwastafid/schemas";
import { lienWhatsApp } from "../../../lib/liens.js";
import { lireFiltresUrl } from "../../../lib/filtresFeed.js";
import { fetchFeed, fetchTotal, versSearchParams } from "../../../lib/feedServeur.js";
import { resolveCurrentUser } from "../../../lib/currentUser.js";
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
 * - liste : filtres et pagination du fil ; offres annoncées par les enseignes
 *   (pendant une édition), complétées jusqu'à 24 par les autres bons plans ;
 * - dans la fenêtre d'une édition, sous 8 deals, une phrase l'annonce ;
 * - hors fenêtre : annonce de la prochaine édition ;
 * - avec des textes validés : indexable et au sitemap, en ou hors saison ;
 *   sans textes : `noindex, follow` (et hors sitemap).
 * Le jour courant est le jour marocain (public.jour_maroc(), lot TZ-1), ou
 * `?date_test=` hors production (lot EV-1b).
 *
 * Refonte visuelle (lot EV-1b, quarante-et-unième amendement) : H1 = nom de
 * l'événement (soldes d'hiver : titre validé), en-tête « fête » ou Black Friday,
 * filtres du fil en paramètres d'URL, canonical sans paramètre.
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
  // La liste lit ses filtres dans l'URL, comme le fil de l'accueil.
  const filtres = lireFiltresUrl(versSearchParams(brut));
  const [deals, annonces, liste, total, presentes, indexables, utilisateurCourant] = await Promise.all([
    fetchDealsEvenement(limite),
    edition ? fetchDealsAnnonces() : Promise.resolve([]),
    fetchFeed(filtres, evenement.slug),
    fetchTotal(filtres, evenement.slug),
    fetchCategoriesEvenement(),
    categoriesIndexables(),
    resolveCurrentUser(),
  ]);
  const liensCategories = CATEGORIES.filter((c) => presentes.includes(c))
    .map((c) => hubParCategorie(c))
    .filter((h): h is NonNullable<typeof h> => h !== null)
    .map((h) => ({ categorie: h.categorie, slug: h.slug }));

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader collant={false} jour={jour} />
      <div>
        <PageEvenement
          evenement={evenement}
          maillons={maillonsEvenement(evenement.nom)}
          edition={edition}
          intro={intro}
          note={edition ? noteEdition(edition, new Set([...annonces, ...deals].map((d) => d.publicId)).size) : null}
          deals={deals}
          annonces={annonces}
          liste={liste}
          filtres={filtres}
          total={total}
          liensCategories={liensCategories}
          titrePrincipal={h1Evenement(evenement, jour)}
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
      </div>
      <SiteFooter />
    </div>
  );
}
