import { OG_IMAGES_DEFAUT } from "../../lib/ogDefaut.js";
import type { Metadata } from "next";
import { FilAriane } from "../../components/FilAriane.js";
import { ListeCalendrier } from "../../components/ListeCalendrier.js";
import { SiteFooter } from "../../components/SiteFooter.js";
import { SiteHeader } from "../../components/SiteHeader.js";
import {
  anneeCalendrier,
  CHEMIN_CALENDRIER,
  DESCRIPTION_CALENDRIER,
  h1Calendrier,
  NOM_CALENDRIER,
  titreCalendrier,
} from "../../lib/calendrier.js";
import { parRemise, rubriquesCalendrier } from "../../lib/evenementVisuel.js";
import { lienWhatsApp } from "../../lib/liens.js";
import { evenementsDuSite, vitrineEvenement } from "../api/v1/_lib/evenements.js";
import { jourDeLaPage } from "../api/v1/_lib/hubs.js";
import { CLASSE_ANTON } from "../polices.js";

/**
 * /bons-plans — « Calendrier des promos » (lot EV-1a, trente-quatrième
 * amendement ; refonte visuelle EV-1b, quarante-et-unième). Toujours
 * indexable. `?date_test=` hors production (lib/dateTest.ts).
 */
export const dynamic = "force-dynamic";

type PageParams = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: PageParams): Promise<Metadata> {
  const { jour } = await jourDeLaPage(await searchParams);
  const title = titreCalendrier(anneeCalendrier(jour, await evenementsDuSite()));
  return {
    title: { absolute: title },
    description: DESCRIPTION_CALENDRIER,
    alternates: { canonical: CHEMIN_CALENDRIER },
    openGraph: { title, description: DESCRIPTION_CALENDRIER, url: CHEMIN_CALENDRIER, type: "website", images: OG_IMAGES_DEFAUT },
  };
}

export default async function CalendrierPage({ searchParams }: PageParams) {
  const { jour } = await jourDeLaPage(await searchParams);
  const evenements = await evenementsDuSite();
  const rubriques = rubriquesCalendrier(jour, evenements);
  const { deals, nombre } =
    rubriques?.vedette.etat === "en-cours"
      ? await vitrineEvenement(rubriques.vedette.ligne.slug, jour, evenements)
      : { deals: [], nombre: 0 };

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader jour={jour} />
      <main className="mx-auto flex max-w-6xl flex-col gap-5 p-4">
        <FilAriane maillons={[{ nom: "Accueil", chemin: "/" }, { nom: NOM_CALENDRIER }]} />
        <h1 className="text-2xl font-black">{h1Calendrier(anneeCalendrier(jour, evenements))}</h1>
        <ListeCalendrier
          rubriques={rubriques}
          aujourdhui={jour}
          nombre={nombre}
          vignettes={parRemise(deals).slice(0, 3)}
          whatsapp={lienWhatsApp()}
          classeAnton={CLASSE_ANTON}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
