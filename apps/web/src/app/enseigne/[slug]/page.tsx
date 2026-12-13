import { OG_IMAGES_DEFAUT } from "../../../lib/ogDefaut.js";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Deal, Enseigne } from "@fidwastafid/schemas";
import { GET as getDealsHandler } from "../../api/v1/deals/route.js";
import { GET as getEnseignesHandler } from "../../api/v1/enseignes/route.js";
import { SiteHeader } from "../../../components/SiteHeader.js";
import { SiteFooter } from "../../../components/SiteFooter.js";
import { DealCard } from "../../../components/DealCard.js";
import { resolveCurrentUser } from "../../../lib/currentUser.js";
import { fetchMesVotes } from "../../api/v1/_lib/votes.js";
import { compterEnseignes } from "../../api/v1/_lib/hubs.js";
import { breadcrumbJsonLd, robotsEnseigne } from "../../../lib/hubs.js";
import { JsonLd } from "../../../components/JsonLd.js";
import { avecSuffixe } from "../../../lib/titre.js";
import { DUREE_FICHE, NonMisEnCache, TAGS, enCache } from "../../../lib/cacheDonnees.js";

/** SSR par requête — mêmes raisons que le feed (voir app/page.tsx). */
export const dynamic = "force-dynamic";

type PageParams = { params: Promise<{ slug: string }> };

/** Liste des enseignes en Data Cache 1 h, tag enseignes (lot CPU-1). */
const lireEnseignes = enCache(
  async (): Promise<Enseigne[]> => {
    const response = await getEnseignesHandler();
    const body = (await response.json()) as { data: Enseigne[] };
    if (!response.ok) throw new NonMisEnCache(body.data);
    return body.data;
  },
  "enseignes",
  { revalidate: DUREE_FICHE, tags: () => [TAGS.enseignes] }
);

async function fetchEnseigne(slug: string): Promise<Enseigne | null> {
  const enseignes = await lireEnseignes();
  return enseignes.find((e) => e.slug === slug) ?? null;
}

/** Pas de `?statut=` : `lireFiltres()` retombe sur `publie` par défaut
 *  (`_lib/dealsFilters.ts`) — cette page ne peut donc jamais lier vers un
 *  deal `noindex` (CONTRAT-V1 §1, dix-huitième amendement conscient) : un
 *  lien interne vers une page non indexable gaspillerait le signal.
 *  Data Cache 1 h, tag de l'enseigne (lot CPU-1). */
const fetchDeals = enCache(
  async (slug: string): Promise<Deal[]> => {
    const response = await getDealsHandler(
      new Request(`http://localhost/api/v1/deals?enseigne=${encodeURIComponent(slug)}&limit=24`)
    );
    const body = (await response.json()) as { data: Deal[] };
    if (!response.ok) throw new NonMisEnCache(body.data);
    return body.data;
  },
  "deals-enseigne",
  { revalidate: DUREE_FICHE, tags: (slug) => [TAGS.enseigne(slug)] }
);

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { slug } = await params;
  const enseigne = await fetchEnseigne(slug);
  if (!enseigne) return { title: "Enseigne introuvable" };

  // Même seuil que les catégories (lot SEO-3, vingt-deuxième amendement) :
  // sous 8 deals publiés actifs, `noindex, follow` et hors sitemap-hubs.
  const comptes = await compterEnseignes();
  const nombre = comptes.find((c) => c.slug === enseigne.slug)?.nombre ?? 0;

  const titre = `Promos ${enseigne.nom} Maroc : les bons plans du moment`;
  const description = `Les promos ${enseigne.nom} du moment au Maroc : ${nombre} bons plans repérés chez l'enseigne, mis à jour chaque jour.`;
  const canonical = `/enseigne/${enseigne.slug}`;

  return {
    title: { absolute: avecSuffixe(titre) },
    description,
    alternates: { canonical },
    ...robotsEnseigne(nombre),
    openGraph: { title: titre, description, url: canonical, type: "website", images: OG_IMAGES_DEFAUT },
  };
}

export default async function EnseignePage({ params }: PageParams) {
  const { slug } = await params;
  const enseigne = await fetchEnseigne(slug);
  if (!enseigne) notFound();

  // État voté persistant (CONTRAT-V1 §4, seizième amendement conscient) —
  // page non paginée (limit=24, pas de « charger plus ») : SSR direct comme
  // la fiche deal, aucun appel client. Coût nul pour un visiteur anonyme.
  const [deals, utilisateurCourant] = await Promise.all([fetchDeals(slug), resolveCurrentUser()]);
  const mesVotes = utilisateurCourant
    ? await fetchMesVotes(
        utilisateurCourant.id,
        deals.map((d) => d.publicId)
      )
    : {};

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <JsonLd donnees={breadcrumbJsonLd([{ nom: "Accueil", chemin: "/" }, { nom: `Promos ${enseigne.nom}` }])} />
      <SiteHeader />

      <main className="max-w-2xl mx-auto p-4 flex flex-col gap-3">
        <h1 className="text-xl font-black">{`Promos ${enseigne.nom}`}</h1>
        {deals.length === 0 && (
          <p className="text-center text-ink-muted py-16">Aucun bon plan pour {enseigne.nom} pour l&apos;instant.</p>
        )}
        {deals.map((deal) => (
          <DealCard
            key={deal.publicId}
            deal={deal}
            monVote={utilisateurCourant ? (mesVotes[deal.publicId] ?? null) : undefined}
          />
        ))}
      </main>
      <SiteFooter />
    </div>
  );
}
