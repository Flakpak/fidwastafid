import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HubPage } from "../../../components/HubPage.js";
import {
  evenementParSlug,
  etatEvenement,
  noteEdition,
  LIMITE_DEALS_EVENEMENT_EN_COURS,
  LIMITE_DEALS_HORS_SAISON,
  textesEvenement,
} from "../../../lib/hubs.js";
import { maillonsEvenement } from "../../../lib/calendrier.js";
import {
  aujourdhuiMaroc,
  categoriesIndexables,
  fetchDealsEvenement,
} from "../../api/v1/_lib/hubs.js";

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
 * Le jour courant est le jour marocain (public.jour_maroc(), lot TZ-1).
 */
export const dynamic = "force-dynamic";

type PageParams = { params: Promise<{ evenement: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { evenement: slug } = await params;
  const evenement = evenementParSlug(slug);
  if (!evenement) return { title: "Événement introuvable" };

  const aujourdhui = await aujourdhuiMaroc();
  const { indexable } = etatEvenement(evenement, aujourdhui);
  const { titre: title, intro: description } = textesEvenement(evenement, aujourdhui);
  const canonical = `/bons-plans/${evenement.slug}`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title, description, url: canonical, type: "website" },
  };
}

export default async function EvenementPage({ params }: PageParams) {
  const { evenement: slug } = await params;
  const evenement = evenementParSlug(slug);
  if (!evenement) notFound();

  const aujourdhui = await aujourdhuiMaroc();
  const { edition } = etatEvenement(evenement, aujourdhui);
  const { titre, intro } = textesEvenement(evenement, aujourdhui);
  const [deals, indexables] = await Promise.all([
    fetchDealsEvenement(edition ? LIMITE_DEALS_EVENEMENT_EN_COURS : LIMITE_DEALS_HORS_SAISON),
    categoriesIndexables(),
  ]);

  return (
    <HubPage
      maillons={maillonsEvenement(evenement.nom)}
      h1={titre}
      intro={intro}
      darija={edition ? edition.darija : null}
      note={edition ? noteEdition(edition, deals.length) : null}
      deals={deals}
      varianteCarte="evenement"
      vide="Aucune promotion à afficher pour l'instant."
      titreLiens="Parcourir par catégorie"
      liens={indexables.map((c) => ({ href: `/categorie/${c.hub.slug}`, libelle: c.hub.categorie, nombre: c.nombre }))}
    />
  );
}
