import Link from "next/link";
import type { Deal } from "@fidwastafid/schemas";
import { dateEnCours, dateProchaine } from "../lib/calendrier.js";
import {
  afficherEncadreLunaire,
  estBlackFriday, estLunaire,
  joursAvant,
  texteJ,
  type CarteCalendrier,
  type RubriquesCalendrier,
} from "../lib/evenementVisuel.js";
import { Cloche, Etoiles, Lanterne, Lune } from "./evenement/Decor.js";
import { Vignette } from "./evenement/Vignettes.js";

/**
 * Contenu de /bons-plans (lots EV-1a puis EV-1b, quarante-et-unième
 * amendement) : grande carte « En ce moment » / « Prochain rendez-vous »,
 * rubrique « Ensuite », encadré des dates lunaires. Toute carte est un lien
 * vers la page de l'événement ; le bouton WhatsApp est un lien distinct, hors
 * de la carte-lien (deux zones, jamais de lien imbriqué).
 */

const dateCarte = (c: CarteCalendrier) => (c.etat === "en-cours" ? dateEnCours(c.ligne) : dateProchaine(c.ligne));

const ETOILES_GRANDE = [
  "left-[8%] top-[18%] h-[4px] w-[4px]",
  "left-[24%] top-[9%] h-[3px] w-[3px]",
  "left-[40%] top-[30%] h-[5px] w-[5px]",
  "left-[57%] top-[14%] h-[3px] w-[3px]",
  "right-[30%] top-[46%] h-[4px] w-[4px]",
];

const BOUTON_OR =
  "inline-flex min-h-11 shrink-0 items-center rounded-full bg-(--ev-or) px-5 font-bold text-(--ev-texte)";

function BoutonWhatsApp({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-(--ev-texte) px-4 font-bold text-(--ev-texte) focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ev-texte)"
    >
      <Cloche />
      Être prévenu sur WhatsApp
    </a>
  );
}

function GrandeCarte({
  carte,
  aujourdhui,
  nombre,
  vignettes,
  whatsapp,
  classeAnton,
}: {
  carte: CarteCalendrier;
  aujourdhui: string;
  nombre: number;
  vignettes: readonly Deal[];
  whatsapp: string | null;
  classeAnton: string;
}) {
  const bf = estBlackFriday(carte.ligne.slug);
  const enCours = carte.etat === "en-cours";
  const encre = bf ? "text-white" : "text-(--ev-texte)";
  const trois = enCours && vignettes.length >= 3 ? vignettes.slice(0, 3) : null;

  return (
    <div className={`ev overflow-hidden rounded-[24px] ${bf ? "bg-(--ev-vert)" : "bg-white"}`}>
      <Link
        href={carte.ligne.chemin}
        className={`block focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-4 ${
          bf ? "focus-visible:outline-white" : "focus-visible:outline-(--ev-texte)"
        }`}
      >
        <div className={`relative h-[210px] overflow-hidden ${bf ? "" : "bg-(--ev-voile)"}`}>
          {!bf && (
            <>
              <Etoiles positions={ETOILES_GRANDE} />
              {estLunaire(carte.ligne.slug) && (
                <>
                  <Lune className="absolute right-5 top-4 h-[86px] w-[86px] lg:right-10" />
                  <Lanterne className="absolute right-[124px] top-0 h-[84px] w-[34px] lg:right-[160px]" />
                </>
              )}
            </>
          )}
          <div className={`absolute bottom-4 left-5 right-5 ${encre}`}>
            <p
              className={
                bf
                  ? `${classeAnton} text-[40px] uppercase leading-none`
                  : "font-arabic text-[40px] font-bold leading-tight"
              }
            >
              {carte.ligne.nom}
            </p>
            {dateCarte(carte) && <p className="font-bold">{dateCarte(carte)}</p>}
          </div>
        </div>
        <div className={`flex flex-col gap-3 p-5 ${bf ? "" : "bg-(--ev-voile-fort)"} ${encre}`}>
          {trois && (
            <div aria-hidden="true" className="flex gap-2">
              {trois.map((d) => (
                <Vignette key={d.publicId} deal={d} largeur="flex-1 min-w-0" />
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {enCours ? (
              <p className="flex items-baseline gap-2">
                <span className="text-[34px] font-black leading-none tabular-nums">{nombre}</span>
                <span className="font-bold">promos en ce moment</span>
              </p>
            ) : (
              <p className="flex items-baseline gap-2">
                <span className="text-[34px] font-black leading-none tabular-nums">
                  {texteJ(joursAvant(aujourdhui, carte.ligne))}
                </span>
                <span className="font-bold">avant le début</span>
              </p>
            )}
            <span className={BOUTON_OR}>Voir les promos</span>
          </div>
        </div>
      </Link>
      {!enCours && whatsapp && (
        <div className={`px-5 pb-5 ${bf ? "" : "bg-(--ev-voile-fort)"}`}>
          <BoutonWhatsApp href={whatsapp} />
        </div>
      )}
    </div>
  );
}

function PetiteCarte({ carte, aujourdhui, classeAnton }: { carte: CarteCalendrier; aujourdhui: string; classeAnton: string }) {
  const bf = estBlackFriday(carte.ligne.slug);
  const j = carte.etat === "bientot" ? texteJ(joursAvant(aujourdhui, carte.ligne)) : null;
  const encre = bf ? "text-white" : "text-(--ev-texte)";
  return (
    <li>
      <Link
        href={carte.ligne.chemin}
        className={`ev block overflow-hidden rounded-[18px] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ev-texte) ${
          bf ? "bg-(--ev-vert)" : "bg-white"
        }`}
      >
        <div className={`flex h-[88px] items-center gap-4 px-4 ${bf ? "" : "bg-(--ev-voile)"} ${encre}`}>
          {!bf && (
            <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-(--ev-voile-fort)">
              {estLunaire(carte.ligne.slug) ? <Lune lueur={false} className="h-8 w-8" /> : <span className="text-2xl text-(--ev-vert)">★</span>}
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col">
            <span
              className={
                bf ? `${classeAnton} truncate text-[28px] uppercase leading-none` : "truncate font-arabic text-2xl font-bold leading-tight"
              }
            >
              {carte.ligne.nom}
            </span>
            {dateCarte(carte) && <span className="text-sm font-bold">{dateCarte(carte)}</span>}
          </span>
          {j && <span className="shrink-0 text-xl font-black tabular-nums">{j}</span>}
        </div>
      </Link>
    </li>
  );
}

export function ListeCalendrier({
  rubriques,
  aujourdhui,
  nombre,
  vignettes,
  whatsapp,
  classeAnton,
}: {
  rubriques: RubriquesCalendrier | null;
  aujourdhui: string;
  /** Deals affichés sur la page de l'événement en cours. */
  nombre: number;
  /** Meilleures remises de l'édition en cours (vignettes de la grande carte). */
  vignettes: readonly Deal[];
  whatsapp: string | null;
  classeAnton: string;
}) {
  if (!rubriques) return null;
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="scroll-mt-[60px] text-lg font-black">{rubriques.titre}</h2>
        <GrandeCarte
          carte={rubriques.vedette}
          aujourdhui={aujourdhui}
          nombre={nombre}
          vignettes={vignettes}
          whatsapp={whatsapp}
          classeAnton={classeAnton}
        />
      </section>
      {rubriques.ensuite.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="scroll-mt-[60px] text-lg font-black">Ensuite</h2>
          <ul className="flex w-full flex-col gap-3">
            {rubriques.ensuite.map((c) => (
              <PetiteCarte key={`${c.ligne.chemin}-${c.ligne.nom}`} carte={c} aujourdhui={aujourdhui} classeAnton={classeAnton} />
            ))}
          </ul>
        </section>
      )}
      {afficherEncadreLunaire(rubriques) && (
        <section className="rounded-[16px] border border-border bg-surface p-4">
          <h2 className="scroll-mt-[60px] font-black">Dates du Ramadan et de l&apos;Aïd</h2>
          <p className="mt-1 text-ink-muted">
            Elles dépendent de l&apos;observation de la lune et sont confirmées la veille. Le calendrier se met à jour dès
            l&apos;annonce officielle.
          </p>
        </section>
      )}
    </>
  );
}
