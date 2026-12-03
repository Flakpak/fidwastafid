import Link from "next/link";
import type { Deal, VoteSens } from "@fidwastafid/schemas";
import type { EditionEvenement, HubEvenement } from "../../../content/hubs.js";
import {
  categoriesDesDeals,
  estBlackFriday,
  filtrerDeals,
  hrefFiltre,
  ligneDefilante,
  lireFiltre,
  petitsPrix,
  remisesBandeau,
} from "../../lib/evenementVisuel.js";
import type { MaillonAriane } from "../../lib/hubs.js";
import { DealCard } from "../DealCard.js";
import type { LienHub } from "../HubPage.js";
import { Cloche } from "./Decor.js";
import { EnteteBlackFriday, EnteteFete } from "./EnteteEvenement.js";
import { FiltresEvenement, type OptionFiltre } from "./FiltresEvenement.js";
import { LigneMeilleures } from "./LigneMeilleures.js";
import { BandeauRemises } from "./Vignettes.js";

/**
 * Corps d'une page /bons-plans/[evenement] (lot EV-1b, quarante-et-unième
 * amendement, correctifs du 03/12). UNE seule mise en page, pendant et hors
 * édition, centrée dans le conteneur du site : en-tête thématique, bandeau
 * défilant des remises, textes existants, ligne défilante des meilleures
 * promos, encart WhatsApp (Ramadan), puis la liste complète : sa ligne de
 * titre porte le bouton « Filtres » et devient la barre collante. Données : deals de l'édition, sinon promos du moment (EV-0).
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
  /** Jour simulé (?date_test=, hors production seulement), conservé dans les liens des filtres. */
  dateTest: string | null;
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
function optionsFiltre(
  chemin: string,
  categories: { slug: string; categorie: string }[],
  petitPrix: boolean,
  dateTest: string | null
): OptionFiltre[] {
  return [
    { cle: "toutes", libelle: "Toutes", href: hrefFiltre(chemin, null, dateTest) },
    { cle: "meilleures-promos", libelle: "Meilleures promos", href: hrefFiltre(chemin, "meilleures-promos", dateTest) },
    // Sans aucun deal à moins de 100 DH, le choix n'apparaît pas.
    ...(petitPrix ? [{ cle: "moins-de-100", libelle: "Moins de 100 DH", href: hrefFiltre(chemin, "moins-de-100", dateTest) }] : []),
    ...categories.map((c) => ({ cle: c.slug, libelle: c.categorie, href: hrefFiltre(chemin, c.slug, dateTest) })),
  ];
}

function TitreSection({ titre, bf, classeAnton }: { titre: string; bf: boolean; classeAnton: string }) {
  return (
    <h2 className={bf ? `${classeAnton} text-[28px] leading-tight text-(--ev-vert)` : "text-[22px] font-bold leading-tight"}>{titre}</h2>
  );
}

export function PageEvenement(p: PageEvenementProps) {
  const bf = estBlackFriday(p.evenement.slug);
  const chemin = `/bons-plans/${p.evenement.slug}`;
  const categories = categoriesDesDeals(p.deals);
  const aPetitPrix = petitsPrix(p.deals).length > 0;
  // Filtre réellement appliqué : c'est lui que reflètent la pastille et l'option en évidence.
  const filtre = lireFiltre(p.filtreBrut, categories, aPetitPrix);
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
      // Toute la largeur du conteneur : bords alignés sur la ligne défilante et la ligne de titre.
      <div className="flex flex-col gap-3">{deals.map(carte)}</div>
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
  // Ligne défilante : indépendante du filtre, elle ne change pas.
  const ligne = ligneDefilante(p.deals);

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

      <div className="ev mx-auto flex max-w-6xl flex-col gap-8 p-4">
        {ligne.length > 0 && (
          <section className="flex flex-col gap-3">
            <TitreSection titre={titres.meilleures} bf={bf} classeAnton={p.classeAnton} />
            <LigneMeilleures deals={ligne} bordure={bf ? "vert" : "fine"} />
          </section>
        )}
        {encart}
        {/* Les filtres n'agissent que sur cette liste. Sa ligne de titre est la barre collante :
            elle ne colle qu'une fois atteinte, jamais au-dessus de la ligne défilante. L'en-tête
            du site n'est pas collant sur ces pages (SiteHeader collant={false}) : top-0. */}
        <section id="liste-evenement" className="flex flex-col gap-3">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface-base py-2">
            <TitreSection titre={titres.toutes} bf={bf} classeAnton={p.classeAnton} />
            <FiltresEvenement options={optionsFiltre(chemin, categories, aPetitPrix, p.dateTest)} actif={actif} idListe="liste-evenement-deals" />
          </div>
          <div id="liste-evenement-deals">{liste(filtrerDeals(p.deals, filtre))}</div>
        </section>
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
