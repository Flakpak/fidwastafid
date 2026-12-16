import Link from "next/link";
import type { Deal } from "@fidwastafid/schemas";
import { TITRE_BLOC_ANNONCES, TITRE_BLOC_AUTRES, type EditionEvenement, type HubEvenement } from "../../../content/hubs.js";
import { estBlackFriday, ligneDefilante, parRemise, remisesBandeau } from "../../lib/evenementVisuel.js";
import type { MaillonAriane } from "../../lib/hubs.js";
import type { EtatFiltres, LienCategorieFiltre } from "../../lib/filtresFeed.js";
import { Feed } from "../../app/Feed.js";
import type { LienHub } from "../HubPage.js";
import { Cloche } from "./Decor.js";
import { EnteteBlackFriday, EnteteFete } from "./EnteteEvenement.js";
import { LigneMeilleures } from "./LigneMeilleures.js";
import { BandeauRemises } from "./Vignettes.js";

type DealCarte = Deal & { vuLe?: string | null };

/**
 * Corps d'une page /bons-plans/[evenement] (lot EV-1b, quarante-et-unième
 * amendement, correctifs du 03/12). UNE seule mise en page, pendant et hors
 * édition : en-tête thématique, bandeau défilant des remises, textes existants,
 * frise des meilleures remises (offres rattachées seulement, masquée sous 4),
 * encart WhatsApp (Ramadan), puis la liste avec les filtres et la pagination du
 * fil habituel (amendement 54) : offres annoncées par les enseignes, puis, sous
 * leur séparateur, le complément d'offres non rattachées jusqu'à 24.
 * Textes visibles : annexe de l'amendement, plus les textes existants de la
 * page (intro, darija, note, liens de catégorie) et ceux du fil.
 */
export interface PageEvenementProps {
  evenement: HubEvenement;
  maillons: readonly MaillonAriane[];
  edition: EditionEvenement | null;
  intro: string;
  note: string | null;
  /** Sélection de l'événement, pour le décor (en-tête, bandeau) seulement. */
  deals: DealCarte[];
  /** Offres que l'enseigne rattache à l'événement ; ignorées hors édition. */
  annonces?: DealCarte[];
  /** Titre principal ; par défaut le nom de l'événement. */
  titrePrincipal?: string;
  /** Première page de la liste, telle que rendue par GET /api/v1/deals?evenement=. */
  liste: { data: DealCarte[]; nextCursor: string | null; complement?: DealCarte[] };
  filtres: EtatFiltres;
  total: number | null;
  /** Catégories ayant au moins une offre retenue : les choix du filtre. */
  liensCategories: LienCategorieFiltre[];
  connecte: boolean;
  liens: LienHub[];
  vide: string;
  titreLiens: string;
  joursAvantAid: number | null;
  /** Hors édition : J-{n} avant le prochain rendez-vous daté, sinon null. */
  joursAvantDebut: number | null;
  secondesRestantes: number;
  whatsapp: string | null;
  classeAnton: string;
}

const FOCUS = "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2";

function TitreSection({ titre, bf, classeAnton }: { titre: string; bf: boolean; classeAnton: string }) {
  return (
    <h2 className={bf ? `${classeAnton} text-[28px] leading-tight text-(--ev-vert)` : "text-[22px] font-bold leading-tight"}>{titre}</h2>
  );
}

export function PageEvenement(p: PageEvenementProps) {
  const bf = estBlackFriday(p.evenement.slug);
  // Offres rattachées : pendant une édition seulement. Elles seules composent la frise.
  const annonces = p.edition ? (p.annonces ?? []) : [];
  const idsAnnonces = new Set(annonces.map((d) => d.publicId));
  const tous = [...annonces, ...p.deals.filter((d) => !idsAnnonces.has(d.publicId))];

  // Encart WhatsApp : page Ramadan seulement, EN PERMANENCE (pendant une édition comme hors édition)
  // dès que le lien de la chaîne est renseigné — quarante-et-unième amendement, complété le 03/12/2026.
  // Texte et icône en --ev-texte : --ev-lien n'atteignait que 4,50:1 sur --ev-encart.
  const encart =
    p.evenement.slug === "ramadan" && p.whatsapp ? (
      <a
        href={p.whatsapp}
        target="_blank"
        rel="noopener"
        className={`flex min-h-11 items-center gap-3 rounded-[14px] bg-(--ev-encart) px-4 py-3 font-bold text-(--ev-texte) ${FOCUS} focus-visible:outline-(--ev-texte)`}
      >
        <Cloche />
        Recevoir les meilleures promos du Ramadan sur WhatsApp
      </a>
    ) : null;

  const titreMeilleures = bf ? "TOP REMISES" : "Les meilleures promos";

  const ligne = ligneDefilante(parRemise(annonces));

  return (
    <>
      {bf ? (
        <EnteteBlackFriday
          evenement={p.evenement}
          maillons={p.maillons}
          edition={p.edition}
          deals={tous}
          secondesRestantes={p.secondesRestantes}
          joursAvantDebut={p.joursAvantDebut}
          classeAnton={p.classeAnton}
        />
      ) : (
        <EnteteFete
          evenement={p.evenement}
          maillons={p.maillons}
          edition={p.edition}
          titrePrincipal={p.titrePrincipal}
          deals={tous}
          joursAvantAid={p.joursAvantAid}
          joursAvantDebut={p.joursAvantDebut}
        />
      )}
      <BandeauRemises remises={remisesBandeau(tous)} commerce={bf} classeAnton={p.classeAnton} />

      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 pt-4 text-center">
        {p.edition?.darija && (
          <p lang="ar-MA" dir="rtl" className="font-arabic text-lg text-ink">
            {p.edition.darija}
          </p>
        )}
        <p className="leading-relaxed text-ink-muted lg:max-w-3xl">{p.intro}</p>
        {p.note && <p className="font-bold text-ink">{p.note}</p>}
      </div>

      {(ligne.length > 0 || encart) && (
        <div className="ev mx-auto flex max-w-6xl flex-col gap-8 p-4">
          {ligne.length > 0 && (
            <section className="flex flex-col gap-3">
              <TitreSection titre={titreMeilleures} bf={bf} classeAnton={p.classeAnton} />
              <LigneMeilleures deals={ligne} bordure={bf ? "vert" : "fine"} />
            </section>
          )}
          {encart}
        </div>
      )}

      {/* La barre de recherche du fil est collante ; l'en-tête du site ne
          l'est pas sur ces pages (SiteHeader collant={false}) : top-0. */}
      <div id="liste-evenement" className="ev">
        <Feed
          hero={null}
          liensCategories={p.liensCategories}
          initialDeals={p.liste.data}
          initialCursor={p.liste.nextCursor}
          initialComplement={p.liste.complement ?? []}
          initialFiltres={p.filtres}
          initialTotal={p.total}
          estConnecte={p.connecte}
          evenement={{
            slug: p.evenement.slug,
            titreAnnonces: <TitreSection titre={TITRE_BLOC_ANNONCES} bf={bf} classeAnton={p.classeAnton} />,
            titreAutres: <TitreSection titre={TITRE_BLOC_AUTRES} bf={bf} classeAnton={p.classeAnton} />,
            vide: p.vide,
          }}
        />
      </div>

      {p.liens.length > 0 && (
        <section aria-labelledby="hub-liens" className="mx-auto flex max-w-6xl flex-col gap-2 px-4 pb-6">
          <h2 id="hub-liens" className="text-lg font-black">
            {p.titreLiens}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {p.liens.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="inline-block rounded-full border border-border bg-surface px-3 py-1 text-sm font-bold hover:border-border-strong"
                >
                  {l.libelle}
                  {l.nombre !== undefined && <span className="ml-1 font-normal text-ink-muted">({l.nombre})</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
