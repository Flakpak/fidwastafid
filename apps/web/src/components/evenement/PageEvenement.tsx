import Link from "next/link";
import type { Deal, VoteSens } from "@fidwastafid/schemas";
import { TITRE_BLOC_ANNONCES, TITRE_BLOC_AUTRES, TITRE_BLOC_FAQ, type EditionEvenement, type HubEvenement } from "../../../content/hubs.js";
import {
  estBlackFriday,
  estLunaire,
  hrefFiltre,
  ligneDefilante,
  lireFiltre,
  remisesBandeau,
  type CategorieFiltre,
} from "../../lib/evenementVisuel.js";
import type { MaillonAriane } from "../../lib/hubs.js";
import { DealCard } from "../DealCard.js";
import type { LienHub } from "../HubPage.js";
import { Cloche } from "./Decor.js";
import { EnteteBlackFriday, EnteteFete } from "./EnteteEvenement.js";
import { FiltresEvenement, type OptionFiltre } from "./FiltresEvenement.js";
import { LigneMeilleures } from "./LigneMeilleures.js";
import { ListeAnnonces } from "./ListeAnnonces.js";
import { BandeauRemises } from "./Vignettes.js";

/**
 * Corps d'une page /bons-plans/[evenement] (lot EV-1b, quarante-et-unième
 * amendement, correctifs du 03/12). UNE seule mise en page, pendant et hors
 * édition, centrée dans le conteneur du site : en-tête thématique, bandeau
 * défilant des remises, textes existants, ligne défilante des meilleures
 * promos, encart WhatsApp (Ramadan), puis les deux blocs (amendement 54) :
 * offres annoncées par les enseignes (pendant une édition, masqué s'il est
 * vide) et autres bons plans du moment. La barre collante porte le bouton
 * « Filtres », qui agit sur les deux blocs.
 * Textes visibles : annexe de l'amendement, plus les textes existants de la
 * page (intro, darija, note, liens de catégorie).
 * Sous la liste, les questions fréquentes de l'événement quand il en a
 * (lot EV-CONTENU-a), sans données structurées.
 */
export interface PageEvenementProps {
  evenement: HubEvenement;
  maillons: readonly MaillonAriane[];
  edition: EditionEvenement | null;
  intro: string;
  note: string | null;
  deals: (Deal & { vuLe?: string | null })[];
  /** Offres que l'enseigne rattache à l'événement ; ignorées hors édition. */
  annonces?: (Deal & { vuLe?: string | null })[];
  /** Enseignes des offres rattachées (amendement 63) : bloc affiché à partir de deux, pendant une édition. */
  enseignes?: readonly { slug: string; nom: string }[];
  /** Première page de la liste, déjà filtrée (lib/listeEvenement). */
  liste: {
    data: (Deal & { vuLe?: string | null })[];
    nextCursor: string | null;
    complement: (Deal & { vuLe?: string | null })[];
    categories: CategorieFiltre[];
    petitPrix: boolean;
    /** Offres de la page pour le filtre actif : repère « promos en cours ». */
    total: number;
  };
  /** Titre principal ; par défaut le nom de l'événement. */
  titrePrincipal?: string;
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

/** Bloc des enseignes : jamais pour une seule. */
const MIN_ENSEIGNES_BLOC = 2;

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
  // Bloc 1 : pendant une édition seulement. Un deal du bloc 1 n'est jamais répété dans le bloc 2.
  const annonces = p.edition ? (p.annonces ?? []) : [];
  const idsAnnonces = new Set(annonces.map((d) => d.publicId));
  const horsAnnonces = (deals: typeof p.deals) => deals.filter((d) => !idsAnnonces.has(d.publicId));
  const autres = horsAnnonces(p.deals);
  const textesRattachement = p.edition ? p.evenement.rattachement : undefined;
  const enseignes = p.enseignes ?? [];
  const tous = [...annonces, ...autres];
  const { categories, petitPrix: aPetitPrix } = p.liste;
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

  const actif = filtre.type === "categorie" ? filtre.slug : filtre.type;
  // Frise et bandeau : indépendants du filtre ; les offres rattachées d'abord.
  const ligne = ligneDefilante(annonces, autres);
  const { data: rattachees, complement } = p.liste;
  const boutonFiltres = (
    <FiltresEvenement options={optionsFiltre(chemin, categories, aPetitPrix, p.dateTest)} actif={actif} idListe="liste-evenement-deals" />
  );
  const titreAutres = <TitreSection titre={TITRE_BLOC_AUTRES} bf={bf} classeAnton={p.classeAnton} />;

  return (
    <>
      {bf ? (
        <EnteteBlackFriday
          evenement={p.evenement}
          maillons={p.maillons}
          edition={p.edition}
          deals={tous}
          nombre={p.liste.total}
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
          nombre={p.liste.total}
          joursAvantAid={p.joursAvantAid}
          joursAvantDebut={p.joursAvantDebut}
        />
      )}
      <BandeauRemises
        remises={remisesBandeau(annonces, autres)}
        nombreRattachees={remisesBandeau(annonces, [], 8, 0).length}
        badge={textesRattachement?.badge}
        commerce={bf}
        lunaire={estLunaire(p.evenement.slug)}
        classeAnton={p.classeAnton}
      />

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
            <TitreSection titre={titreMeilleures} bf={bf} classeAnton={p.classeAnton} />
            <LigneMeilleures
              deals={ligne}
              bordure={bf ? "vert" : "fine"}
              badgeDe={(d) => (idsAnnonces.has(d.publicId) ? textesRattachement?.badge : undefined)}
            />
          </section>
        )}
        {textesRattachement && enseignes.length >= MIN_ENSEIGNES_BLOC && (
          <section id="bloc-enseignes" className="flex flex-col gap-3">
            <TitreSection titre={textesRattachement.titreEnseignes} bf={bf} classeAnton={p.classeAnton} />
            <ul className="flex flex-wrap gap-2">
              {enseignes.map((e) => (
                <li key={e.slug}>
                  <Link
                    href={`/enseigne/${e.slug}`}
                    className={`inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-bold hover:border-border-strong ${FOCUS} focus-visible:outline-(--ev-texte)`}
                  >
                    {e.nom}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {encart}
        {/* Les filtres agissent sur les deux blocs. La barre qui les porte est collante :
            elle ne colle qu'une fois atteinte, jamais au-dessus de la ligne défilante. L'en-tête
            du site n'est pas collant sur ces pages (SiteHeader collant={false}) : top-0. */}
        <section id="liste-evenement" className="flex flex-col gap-3">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface-base py-2">
            {/* Sans bloc 1, la barre porte le titre du bloc 2 ; avec, chaque bloc a son titre sous la barre. */}
            {rattachees.length === 0 ? titreAutres : <span />}
            {boutonFiltres}
          </div>
          <div id="liste-evenement-deals" className="flex flex-col gap-3">
            {rattachees.length === 0 && complement.length === 0 && <p className="py-16 text-center text-ink-muted">{p.vide}</p>}
            {rattachees.length > 0 && (
              <div id="bloc-annonces" className="flex flex-col gap-3">
                <TitreSection titre={TITRE_BLOC_ANNONCES} bf={bf} classeAnton={p.classeAnton} />
                <ListeAnnonces
                  key={actif}
                  slug={p.evenement.slug}
                  filtre={actif}
                  initial={rattachees}
                  curseurInitial={p.liste.nextCursor}
                  mesVotes={p.mesVotes}
                  connecte={p.connecte}
                  badge={textesRattachement?.badge}
                />
              </div>
            )}
            {complement.length > 0 && (
              <div id="bloc-autres" className="flex flex-col gap-3">
                {/* Sans offre rattachée, le titre est déjà dans la barre collante. */}
                {rattachees.length > 0 && titreAutres}
                {complement.map(carte)}
              </div>
            )}
          </div>
        </section>
      </div>

      {p.evenement.faq && (
        <section aria-labelledby="questions-frequentes" className="ev mx-auto flex max-w-6xl flex-col gap-4 px-4 pt-4 pb-8">
          <h2
            id="questions-frequentes"
            className={bf ? `${p.classeAnton} text-[28px] leading-tight text-(--ev-vert)` : "text-[22px] font-bold leading-tight"}
          >
            {TITRE_BLOC_FAQ}
          </h2>
          {p.evenement.faq.map((q) => (
            <div key={q.question} className="flex flex-col gap-1 lg:max-w-3xl">
              <h3 className="font-bold">{q.question}</h3>
              <p className="leading-relaxed text-ink-muted">{q.reponse}</p>
            </div>
          ))}
        </section>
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
