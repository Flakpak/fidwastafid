import Link from "next/link";
import type { Deal, VoteSens } from "@fidwastafid/schemas";
import type { EditionEvenement, HubEvenement } from "../../../content/hubs.js";
import {
  categoriesDesDeals,
  estBlackFriday,
  filtrerDeals,
  hrefFiltre,
  lireFiltre,
  parRemise,
  petitsPrix,
  remisesBandeau,
  type Filtre,
} from "../../lib/evenementVisuel.js";
import type { MaillonAriane } from "../../lib/hubs.js";
import { DealCard } from "../DealCard.js";
import type { LienHub } from "../HubPage.js";
import { Cloche } from "./Decor.js";
import { EnteteBlackFriday, EnteteFete } from "./EnteteEvenement.js";
import { FiltresEvenement, type OptionFiltre } from "./FiltresEvenement.js";
import { BandeauRemises, CarteDealGrille } from "./Vignettes.js";

/**
 * Corps d'une page /bons-plans/[evenement] (lot EV-1b, quarante-et-unième
 * amendement, correctifs du 03/12). UNE seule mise en page, pendant et hors
 * édition, centrée dans le conteneur du site : en-tête thématique, bandeau
 * défilant des remises, textes existants, barre collante « Filtres », 4
 * meilleures remises, « Moins de 100 DH », encart WhatsApp (Ramadan), liste
 * complète. Données : deals de l'édition, sinon promos du moment (EV-0).
 * Textes visibles : annexe de l'amendement, plus les textes existants de la
 * page (intro, darija, note, liens de catégorie).
 */
export interface PageEvenementProps {
  evenement: HubEvenement;
  maillons: readonly MaillonAriane[];
  edition: EditionEvenement | null;
  intro: string;
  note: string | null;
  deals: (Deal & { vuLe?: string | null })[];
  filtreBrut: unknown;
  mesVotes: Record<string, VoteSens>;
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

/** Options du panneau « Filtres », dans l'ordre : Toutes, Meilleures promos, Moins de 100 DH, catégories présentes. */
function optionsFiltre(chemin: string, categories: { slug: string; categorie: string }[]): OptionFiltre[] {
  return [
    { cle: "toutes", libelle: "Toutes", href: hrefFiltre(chemin, null) },
    { cle: "meilleures-promos", libelle: "Meilleures promos", href: hrefFiltre(chemin, "meilleures-promos") },
    { cle: "moins-de-100", libelle: "Moins de 100 DH", href: hrefFiltre(chemin, "moins-de-100") },
    ...categories.map((c) => ({ cle: c.slug, libelle: c.categorie, href: hrefFiltre(chemin, c.slug) })),
  ];
}

function TitreSection({ titre, bf, classeAnton, toutVoir }: { titre: string; bf: boolean; classeAnton: string; toutVoir?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className={bf ? `${classeAnton} text-[28px] leading-tight text-(--ev-vert)` : "text-[22px] font-bold leading-tight"}>{titre}</h2>
      {toutVoir && (
        <Link href={toutVoir} className={`inline-flex min-h-11 items-center font-bold text-(--ev-vert-fonce) hover:underline ${FOCUS}`}>
          Tout voir
        </Link>
      )}
    </div>
  );
}

export function PageEvenement(p: PageEvenementProps) {
  const bf = estBlackFriday(p.evenement.slug);
  const chemin = `/bons-plans/${p.evenement.slug}`;
  const categories = categoriesDesDeals(p.deals);
  const filtre = lireFiltre(p.filtreBrut, categories);
  const carte = (d: Deal & { vuLe?: string | null }) => (
    <DealCard
      key={d.publicId}
      deal={d}
      variant="evenement"
      vuLe={d.vuLe}
      monVote={p.connecte ? (p.mesVotes[d.publicId] ?? null) : undefined}
    />
  );
  const liste = (deals: typeof p.deals) =>
    deals.length === 0 ? (
      <p className="py-16 text-center text-ink-muted">{p.vide}</p>
    ) : (
      <div className="flex flex-col gap-3 lg:max-w-3xl">{deals.map(carte)}</div>
    );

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

  const titres = {
    meilleures: bf ? "TOP REMISES" : "Les meilleures promos",
    toutes: bf ? "TOUTES LES PROMOS" : "Toutes les promos",
  };

  const actif = filtre.type === "categorie" ? filtre.slug : filtre.type;
  const meilleures = parRemise(p.deals).slice(0, 4);
  const petits = petitsPrix(p.deals);
  const bordure = bf ? "vert" : "fine";

  return (
    <>
      {bf ? (
        <EnteteBlackFriday
          evenement={p.evenement}
          maillons={p.maillons}
          edition={p.edition}
          deals={p.deals}
          secondesRestantes={p.secondesRestantes}
          joursAvantDebut={p.joursAvantDebut}
          classeAnton={p.classeAnton}
        />
      ) : (
        <EnteteFete
          evenement={p.evenement}
          maillons={p.maillons}
          edition={p.edition}
          deals={p.deals}
          joursAvantAid={p.joursAvantAid}
          joursAvantDebut={p.joursAvantDebut}
        />
      )}
      <BandeauRemises remises={remisesBandeau(p.deals)} commerce={bf} classeAnton={p.classeAnton} />

      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 pt-4 text-center">
        {p.edition?.darija && (
          <p lang="ar-MA" dir="rtl" className="font-arabic text-lg text-ink">
            {p.edition.darija}
          </p>
        )}
        <p className="leading-relaxed text-ink-muted lg:max-w-3xl">{p.intro}</p>
        {p.note && <p className="font-bold text-ink">{p.note}</p>}
      </div>

      <div className="ev sticky top-0 z-10 mt-4 border-b border-border bg-white">
        <div className="mx-auto flex max-w-6xl px-4 py-2">
          <FiltresEvenement options={optionsFiltre(chemin, categories)} actif={actif} />
        </div>
      </div>

      <div className="ev mx-auto flex max-w-6xl flex-col gap-8 p-4">
        {filtre.type === "toutes" ? (
          <>
            {meilleures.length > 0 && (
              <section className="flex flex-col gap-3">
                <TitreSection
                  titre={titres.meilleures}
                  bf={bf}
                  classeAnton={p.classeAnton}
                  toutVoir={hrefFiltre(chemin, "meilleures-promos")}
                />
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {meilleures.map((d) => (
                    <CarteDealGrille key={d.publicId} deal={d} bordure={bordure} />
                  ))}
                </div>
              </section>
            )}
            {petits.length > 0 && (
              <section className="flex flex-col gap-3">
                <TitreSection
                  titre="Moins de 100 DH"
                  bf={bf}
                  classeAnton={p.classeAnton}
                  toutVoir={hrefFiltre(chemin, "moins-de-100")}
                />
                <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
                  {petits.map((d) => (
                    <li key={d.publicId} className="flex w-[150px] shrink-0">
                      <CarteDealGrille deal={d} bordure={bordure} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {encart}
            <section className="flex flex-col gap-3">
              <TitreSection titre={titres.toutes} bf={bf} classeAnton={p.classeAnton} />
              {liste(filtrerDeals(p.deals, filtre))}
            </section>
          </>
        ) : (
          <section className="flex flex-col gap-3">
            <TitreSection
              titre={
                filtre.type === "meilleures-promos"
                  ? titres.meilleures
                  : filtre.type === "moins-de-100"
                    ? "Moins de 100 DH"
                    : titres.toutes
              }
              bf={bf}
              classeAnton={p.classeAnton}
            />
            {liste(filtrerDeals(p.deals, filtre))}
          </section>
        )}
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
