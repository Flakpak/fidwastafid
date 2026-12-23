import { JsonLd } from "../components/JsonLd.js";
import type { Metadata } from "next";
import { SiteHeader } from "../components/SiteHeader.js";
import { SiteFooter } from "../components/SiteFooter.js";
import { Ticker } from "../components/Ticker.js";
import { Feed } from "./Feed.js";
import { lireFiltresUrl } from "../lib/filtresFeed.js";
import { resolveCurrentUser } from "../lib/currentUser.js";
import { fetchFeed, fetchTotal, versSearchParams } from "../lib/feedServeur.js";
import { evenementParSlug, etatEvenement, TITRE_ACCUEIL } from "../lib/hubs.js";
import { LANGUES_ALTERNATES } from "../lib/ar.js";
import { HeroAccueil } from "../components/HeroAccueil.js";
import { evenementEnVue, jours, texteCarte } from "../lib/calendrier.js";
import { estBlackFriday, remisesDistinctes, secondesRestantes, vignettesBande } from "../lib/evenementVisuel.js";
import { lienWhatsApp } from "../lib/liens.js";
import { evenementsDuSite, vitrineEvenement } from "./api/v1/_lib/evenements.js";
import { categoriesFiltre, jourDeLaPage } from "./api/v1/_lib/hubs.js";
import { CLASSE_ANTON } from "./polices.js";


const DESCRIPTION = "Les meilleurs bons plans et promotions au Maroc, votés par la communauté : alimentaire, high-tech, mode et plus.";

export const metadata: Metadata = {
  // absolute : contourne le template "%s — Fidwastafid" du layout, ce
  // titre porte déjà le nom du site.
  title: { absolute: TITRE_ACCUEIL },
  description: DESCRIPTION,
  // Une vue filtrée reste une vue de l'accueil : canonique unique, jamais
  // une page indexable par combinaison de filtres.
  // hreflang réciproque avec /ar (amendement 59).
  alternates: { canonical: "/", languages: LANGUES_ALTERNATES },
  openGraph: { title: TITRE_ACCUEIL, description: DESCRIPTION, url: "/" },
};

/**
 * SSR par requête, pas de pré-rendu statique au build (plan v2 : "Feed en
 * SSR — rendu serveur, HTML complet pour Google", donc bien par requête).
 * Sans ça, `next build` tente de générer cette page statiquement et échoue
 * faute de DATABASE_URL à l'étape de build Docker (elle n'existe qu'au
 * runtime, via docker-compose).
 */
export const dynamic = "force-dynamic";

/** Données structurées WebSite (lot SEO-4a) : contenu fixe, aucune donnée utilisateur. */
const WEBSITE_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Fidwastafid",
  url: "https://fidwastafid.com/",
});

/** Données structurées Organization (lot SEO-8) : contenu fixe, aucune description. */
const ORGANIZATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Fidwastafid",
  url: "https://fidwastafid.com",
  logo: "https://fidwastafid.com/brand/mark.svg",
  sameAs: ["https://whatsapp.com/channel/0029VbEYKXcHrDZfGcCNI12L"],
};

type PageParams = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Entrée Black Friday du filtre (lot SEO-3b) : présente uniquement pendant la
 * fenêtre de l'édition, jour fourni par Postgres. Remplace le bloc séparé du
 * lot SEO-3.
 */
function lienBlackFriday(jour: string) {
  const evenement = evenementParSlug("black-friday");
  if (!evenement) return null;
  const { edition } = etatEvenement(evenement, jour);
  return edition ? { href: `/bons-plans/${evenement.slug}`, libelle: evenement.nom } : null;
}

/**
 * Carte d'événement (lot EV-1a, refonte EV-1b) : null hors de ses fenêtres,
 * rien n'est alors rendu. Vignettes et remises de décor : deals de la
 * sélection événement (mêmes règles que sa page), jamais des valeurs fixes.
 */
async function carteEvenement(jour: string, maintenant: number) {
  const evenements = await evenementsDuSite();
  const e = evenementEnVue(jour, evenements);
  if (!e) return null;
  const { deals, nombre: affichees } = await vitrineEvenement(e.slug, jour, evenements);
  const enCours = e.etat === "en-cours";
  const nombre = enCours ? affichees : 0;
  return {
    evenement: e,
    texte: texteCarte(e, nombre),
    joursAvant: enCours ? 0 : jours(jour, e.debut),
    vignettes: vignettesBande(deals),
    remises: remisesDistinctes(deals, 6),
    nombre,
    secondesRestantes: enCours && e.fin && estBlackFriday(e.slug) ? secondesRestantes(e.fin, maintenant) : null,
    whatsapp: lienWhatsApp(),
    classeAnton: CLASSE_ANTON,
  };
}

export default async function Home({ searchParams }: PageParams) {
  const brut = await searchParams;
  // Les DEUX appels (liste et compteur) partent des mêmes filtres, lus dans
  // l'URL : un feed filtré partagé s'ouvre déjà filtré (src/lib/feedServeur.ts).
  const filtres = lireFiltresUrl(versSearchParams(brut));
  const { jour, maintenant } = await jourDeLaPage(brut);
  // `resolveCurrentUser()` est déjà appelé par SiteHeader ci-dessous —
  // dédupliqué par requête (cache(), React) : ce troisième appel ne coûte
  // rien de plus. Seul un booléen part vers Feed (CONTRAT-V1 §4, seizième
  // amendement conscient) — jamais l'identité elle-même.
  const [premierePage, total, utilisateurCourant, liensCategories, lienEvenement, carte] = await Promise.all([
    fetchFeed(filtres),
    fetchTotal(filtres),
    resolveCurrentUser(),
    categoriesFiltre(),
    lienBlackFriday(jour),
    carteEvenement(jour, maintenant),
  ]);

  const compte = typeof brut.compte === "string" ? brut.compte : undefined;
  const motdepasse = typeof brut.motdepasse === "string" ? brut.motdepasse : undefined;
  const message =
    compte === "supprime"
      ? "Ton compte a bien été supprimé. Merci d'avoir fait partie de la communauté."
      : motdepasse === "reinitialise"
        ? "Ton mot de passe a bien été mis à jour."
        : null;

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      {/* Ordre de page identique à celui d'avant le lot 7 : en-tête, bandeau
          de message, ticker, hero. Seule la barre de filtres est collante
          (Feed.tsx) — l'en-tête défile normalement, ce qui rend sa hauteur au
          contenu pendant la navigation. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: WEBSITE_JSON_LD }} />
      <JsonLd donnees={ORGANIZATION_JSON_LD} />
      <SiteHeader collant={false} jour={jour} />
      {message && (
        <div className="mx-auto mt-4 max-w-2xl px-4">
          <div className="rounded-xl border border-accent/30 bg-surface p-4 text-center text-sm font-bold text-accent">
            {message}
          </div>
        </div>
      )}
      <Ticker />
      <Feed
        hero={<HeroAccueil carte={carte} />}
        liensCategories={liensCategories}
        lienEvenement={lienEvenement}
        initialDeals={premierePage.data}
        initialCursor={premierePage.nextCursor}
        initialFiltres={filtres}
        initialTotal={total}
        estConnecte={Boolean(utilisateurCourant)}
      />
      <SiteFooter />
    </div>
  );
}
