import type { Deal } from "@fidwastafid/schemas";
import type { EditionEvenement, HubEvenement } from "../../../content/hubs.js";
import { jourMois } from "../../lib/calendrier.js";
import {
  estLunaire,
  etiquettesBlackFriday,
  parRemise,
  remisePct,
  texteJ,
  texteRemise,
} from "../../lib/evenementVisuel.js";
import type { MaillonAriane } from "../../lib/hubs.js";
import { FilAriane } from "../FilAriane.js";
import { CompteARebours } from "./CompteARebours.js";
import { Etoiles, Lanterne, Lune } from "./Decor.js";

/**
 * En-têtes pleine largeur des pages événement (lot EV-1b). Contenu centré
 * dans le conteneur du site ; décor à droite du conteneur, en aria-hidden.
 * Correctifs du 03/12 : en-tête aussi hors édition, remises de décor issues
 * des promos affichées sur la page (édition, sinon promos du moment).
 */

const ETOILES_ENTETE = [
  "left-[6%] top-[22%] h-[4px] w-[4px]",
  "left-[30%] top-[12%] h-[3px] w-[3px]",
  "left-[52%] top-[34%] h-[5px] w-[5px]",
  "right-[34%] top-[16%] h-[3px] w-[3px]",
  "right-[18%] top-[58%] h-[4px] w-[4px]",
];

const PASTILLE_REPERE = "flex flex-1 flex-col rounded-[14px] px-3 py-2.5 lg:min-w-[160px] lg:flex-none";

function Repere({ valeur, libelle }: { valeur: string; libelle: string }) {
  return (
    // Fond blanc sous le voile fort : posé directement sur le voile de l'en-tête,
    // le double voile tomberait à 3,5:1 avec --ev-texte (AA non atteint).
    <div className="flex flex-1 overflow-hidden rounded-[14px] bg-white lg:flex-none">
      <div className={`${PASTILLE_REPERE} bg-(--ev-voile-fort)`}>
        <span className="text-2xl font-black leading-tight tabular-nums">{valeur}</span>
        <span className="text-sm font-bold">{libelle}</span>
      </div>
    </div>
  );
}

/** Repère du Black Friday : --ev-vert-fonce sur l'en-tête vert, texte blanc. */
function RepereCommerce({ valeur, libelle }: { valeur: string; libelle: string }) {
  return (
    <div className={`${PASTILLE_REPERE} bg-(--ev-vert-fonce) text-white`}>
      <span className="text-2xl font-black leading-tight tabular-nums">{valeur}</span>
      <span className="text-sm font-bold">{libelle}</span>
    </div>
  );
}

const RANGEE_REPERES = "relative mt-4 flex justify-start gap-2";

export function EnteteFete({
  evenement,
  titrePrincipal,
  maillons,
  edition,
  deals,
  nombre,
  joursAvantAid,
  joursAvantDebut,
}: {
  evenement: HubEvenement;
  titrePrincipal?: string;
  maillons: readonly MaillonAriane[];
  edition: EditionEvenement | null;
  deals: readonly Deal[];
  /** Offres de la page, filtre actif compris. */
  nombre: number;
  /** J-{n} avant l'Aïd el-Fitr : page Ramadan pendant une édition seulement, null ailleurs. */
  joursAvantAid: number | null;
  /** Hors édition : J-{n} avant le prochain rendez-vous (content/hubs.ts), null s'il n'est pas daté. */
  joursAvantDebut: number | null;
}) {
  const meilleure = parRemise(deals)[0];
  const remise = meilleure ? remisePct(meilleure) : null;
  return (
    <header className="ev relative overflow-hidden bg-(--ev-voile) text-(--ev-texte)">
      <div className="relative mx-auto max-w-6xl px-4 pb-6 pt-4">
        <Etoiles positions={ETOILES_ENTETE} />
        {estLunaire(evenement.slug) && (
          <>
            <Lune className="absolute right-4 top-6 h-[78px] w-[78px]" />
            <Lanterne className="absolute right-[110px] top-0 h-[70px] w-[28px]" />
          </>
        )}
        <div className="relative">
          <FilAriane maillons={maillons} teinte="ev-texte" />
        </div>
        <div aria-hidden="true" className="h-[70px]" />
        <h1 className="relative font-arabic text-[44px] font-bold leading-tight">{titrePrincipal ?? evenement.nom}</h1>
        {edition?.fin && <p className="relative font-bold">{`Jusqu'au ${jourMois(edition.fin)}`}</p>}
        <div className={RANGEE_REPERES}>
          <Repere valeur={String(nombre)} libelle="promos en cours" />
          {remise !== null && <Repere valeur={texteRemise(remise)} libelle="meilleure remise" />}
          {edition
            ? joursAvantAid !== null && <Repere valeur={texteJ(joursAvantAid)} libelle="avant l'Aïd" />
            : joursAvantDebut !== null && <Repere valeur={texteJ(joursAvantDebut)} libelle="avant le début" />}
        </div>
      </div>
    </header>
  );
}

/** Étiquettes : 40 px tournée de 8°, 26 px de -10°, 30 px de -4° ; flottement décalé. */
const ETIQUETTES = [
  "right-1 top-2 rotate-[8deg] text-[40px]",
  "left-0 top-[74px] -rotate-[10deg] text-[26px] ev-flotte-2",
  "right-3 bottom-0 -rotate-[4deg] text-[30px] ev-flotte-3",
];

export function EnteteBlackFriday({
  evenement,
  maillons,
  edition,
  deals,
  nombre,
  secondesRestantes,
  joursAvantDebut,
  classeAnton,
}: {
  evenement: HubEvenement;
  maillons: readonly MaillonAriane[];
  edition: EditionEvenement | null;
  deals: readonly Deal[];
  /** Offres de la page, filtre actif compris. */
  nombre: number;
  secondesRestantes: number;
  /** Hors édition : J-{n} avant le prochain Black Friday daté, sinon null. */
  joursAvantDebut: number | null;
  classeAnton: string;
}) {
  // Étiquettes : 3 meilleures remises distinctes des promos de la page (édition, sinon promos du moment).
  const etiquettes = etiquettesBlackFriday(deals);
  const mots = evenement.nom.split(" ");
  return (
      <header className="ev relative overflow-hidden bg-(--ev-vert) text-white">
        <div className="relative mx-auto max-w-6xl px-4 pb-6 pt-4">
          <FilAriane maillons={maillons} teinte="blanc" />
          <div className="mt-5 flex items-start justify-between gap-2">
            <h1 className={`${classeAnton} min-w-0 text-[64px] uppercase leading-[0.95]`}>
              {mots.map((m, i) => (
                <span key={m}>
                  {i > 0 && " "}
                  <span className="block">{m}</span>
                </span>
              ))}
            </h1>
            {etiquettes && (
              <div aria-hidden="true" className="relative h-[160px] w-[170px] shrink-0 max-[360px]:[zoom:0.8]">
                {etiquettes.map((r, i) => (
                  <span
                    key={r}
                    className={`ev-flotte absolute rounded-[10px] bg-(--ev-or) px-2.5 py-0.5 text-(--ev-texte) shadow-[0_6px_14px_rgba(15,61,44,.25)] ${classeAnton} ${ETIQUETTES[i]}`}
                  >
                    {texteRemise(r)}
                  </span>
                ))}
              </div>
            )}
          </div>
          {!edition && joursAvantDebut !== null && (
            <div className={RANGEE_REPERES}>
              <RepereCommerce valeur={texteJ(joursAvantDebut)} libelle="avant le début" />
            </div>
          )}
          {edition && (
            <div className="mt-4 flex flex-col gap-3">
              <p className="flex flex-wrap items-center gap-2 font-bold">
                <span className="ev-pouls inline-block rounded-full bg-white px-2.5 py-0.5 text-xs font-black uppercase text-(--ev-vert)">
                  En cours
                </span>
                <span>{edition.fin ? `${nombre} promos · jusqu'au ${jourMois(edition.fin)}` : `${nombre} promos`}</span>
              </p>
              {secondesRestantes > 0 && <CompteARebours secondesInitiales={secondesRestantes} taille="page" libelle />}
            </div>
          )}
        </div>
      </header>
  );
}
