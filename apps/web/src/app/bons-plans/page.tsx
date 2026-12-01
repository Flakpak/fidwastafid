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
  lignesEnCours,
  lignesProchaines,
  NOM_CALENDRIER,
  titreCalendrier,
} from "../../lib/calendrier.js";
import { LIMITE_DEALS_EVENEMENT_EN_COURS } from "../../lib/hubs.js";
import { aujourdhuiMaroc, fetchDealsEvenement } from "../api/v1/_lib/hubs.js";

/** /bons-plans — « Calendrier des promos » (lot EV-1a, trente-quatrième amendement). Toujours indexable. */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const title = titreCalendrier(anneeCalendrier(await aujourdhuiMaroc()));
  return {
    title: { absolute: title },
    description: DESCRIPTION_CALENDRIER,
    alternates: { canonical: CHEMIN_CALENDRIER },
    openGraph: { title, description: DESCRIPTION_CALENDRIER, url: CHEMIN_CALENDRIER, type: "website" },
  };
}

export default async function CalendrierPage() {
  const aujourdhui = await aujourdhuiMaroc();
  const enCours = lignesEnCours(aujourdhui);
  const nombre = enCours.length > 0 ? (await fetchDealsEvenement(LIMITE_DEALS_EVENEMENT_EN_COURS)).length : 0;

  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader />
      <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <FilAriane maillons={[{ nom: "Accueil", chemin: "/" }, { nom: NOM_CALENDRIER }]} />
        <h1 className="text-2xl font-black">{h1Calendrier(anneeCalendrier(aujourdhui))}</h1>
        <ListeCalendrier enCours={enCours} prochaines={lignesProchaines(aujourdhui)} nombre={nombre} />
      </main>
      <SiteFooter />
    </div>
  );
}
