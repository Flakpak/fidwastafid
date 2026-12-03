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
  type Filtre,
} from "../../lib/evenementVisuel.js";
import type { MaillonAriane } from "../../lib/hubs.js";
import { DealCard } from "../DealCard.js";
import type { LienHub } from "../HubPage.js";
import { Cloche } from "./Decor.js";
import { EnteteBlackFriday, EnteteFete } from "./EnteteEvenement.js";
import { CarteDealGrille } from "./Vignettes.js";

/**
 * Corps d'une page /bons-plans/[evenement] (lot EV-1b, quarante-et-unième
 * amendement). Pendant une édition : filtres en liens `?filtre=`, sections,
 * liste complète. Hors édition : comportement EV-0 (promos du moment) sous le
 * nouvel en-tête. Textes visibles : annexe de l'amendement, plus les textes
 * existants de la page (intro, darija, note, liens de catégorie).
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
  secondesRestantes: number;
  whatsapp: string | null;
  classeAnton: string;
}

const FOCUS = "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2";

function BarreFiltres({
  chemin,
  filtre,
  categories,
  bf,
}: {
  chemin: string;
  filtre: Filtre;
  categories: { slug: string; categorie: string }[];
  bf: boolean;
}) {
  const actif = filtre.type === "categorie" ? filtre.slug : filtre.type;
  const entrees = [
    { cle: "toutes", libelle: "Toutes", href: hrefFiltre(chemin, null) },
    { cle: "meilleures-promos", libelle: "Meilleures promos", href: hrefFiltre(chemin, "meilleures-promos") },
    { cle: "moins-de-100", libelle: "Moins de 100 DH", href: hrefFiltre(chemin, "moins-de-100") },
    ...categories.map((c) => ({ cle: c.slug, libelle: c.categorie, href: hrefFiltre(chemin, c.slug) })),
  ];
  const forme = bf ? "rounded-[10px]" : "rounded-full";
  const fondActif = bf ? "bg-(--ev-vert)" : "bg-(--ev-vert-actif)";
  return (
    <nav className="ev sticky top-0 z-10 border-b border-border bg-white">
      <ul className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 py-2">
        {entrees.map((e) => {
          const estActif = e.cle === actif;
          return (
            <li key={e.cle} className="shrink-0">
              <Link
                href={e.href}
                aria-current={estActif ? "page" : undefined}
                className={`inline-flex min-h-11 items-center whitespace-nowrap px-4 text-sm font-bold ${forme} ${FOCUS} focus-visible:outline-(--ev-vert) ${
                  estActif ? `${fondActif} text-white` : "border border-[#DCDCE2] text-ink"
                }`}
              >
                {e.libelle}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function TitreSection({ titre, bf, classeAnton, toutVoir }: { titre: string; bf: boolean; classeAnton: string; toutVoir?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className={bf ? `${classeAnton} text-[28px] leading-tight text-(--ev-vert)` : "text-xl font-black"}>{titre}</h2>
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

  return (
    <>
      {bf ? (
        <EnteteBlackFriday
          evenement={p.evenement}
          maillons={p.maillons}
          edition={p.edition}
          deals={p.deals}
          secondesRestantes={p.secondesRestantes}
          classeAnton={p.classeAnton}
        />
      ) : (
        <EnteteFete
          evenement={p.evenement}
          maillons={p.maillons}
          edition={p.edition}
          deals={p.deals}
          joursAvantAid={p.joursAvantAid}
        />
      )}

      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-4">
        {p.edition?.darija && (
          <p lang="ar-MA" dir="rtl" className="font-arabic text-lg text-ink">
            {p.edition.darija}
          </p>
        )}
        <p className="leading-relaxed text-ink-muted lg:max-w-3xl">{p.intro}</p>
        {p.note && <p className="font-bold text-ink">{p.note}</p>}
      </div>

      {p.edition ? (
        <>
          <div className="mt-4">
            <BarreFiltres chemin={chemin} filtre={filtre} categories={categories} bf={bf} />
          </div>
          <div className="ev mx-auto flex max-w-6xl flex-col gap-8 p-4">
            {filtre.type === "toutes" ? (
              <>
                <section className="flex flex-col gap-3">
                  <TitreSection
                    titre={titres.meilleures}
                    bf={bf}
                    classeAnton={p.classeAnton}
                    toutVoir={bf ? undefined : hrefFiltre(chemin, "meilleures-promos")}
                  />
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {parRemise(p.deals)
                      .slice(0, 4)
                      .map((d) => (
                        <CarteDealGrille key={d.publicId} deal={d} bordure={bf ? "vert" : "fine"} />
                      ))}
                  </div>
                </section>
                {!bf && petitsPrix(p.deals).length > 0 && (
                  <section className="flex flex-col gap-3">
                    <TitreSection
                      titre="Moins de 100 DH"
                      bf={false}
                      classeAnton={p.classeAnton}
                      toutVoir={hrefFiltre(chemin, "moins-de-100")}
                    />
                    <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
                      {petitsPrix(p.deals).map((d) => (
                        <li key={d.publicId} className="flex w-[150px] shrink-0">
                          <CarteDealGrille deal={d} bordure="fine" />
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
        </>
      ) : (
        <div className="ev mx-auto flex max-w-6xl flex-col gap-3 p-4">
          {liste(p.deals)}
          {encart && <div className="mt-5">{encart}</div>}
        </div>
      )}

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
