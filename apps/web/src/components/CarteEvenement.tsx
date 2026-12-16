import Link from "next/link";
import type { Deal } from "@fidwastafid/schemas";
import type { EvenementEnVue } from "../lib/calendrier.js";
import { estBlackFriday, estLunaire, texteJ, texteRemise } from "../lib/evenementVisuel.js";
import { CompteARebours } from "./evenement/CompteARebours.js";
import { Cloche, Etoiles, Lune } from "./evenement/Decor.js";
import { BandeDefilante, Vignette } from "./evenement/Vignettes.js";

/**
 * Carte d'événement de l'accueil (lot EV-1a, refonte EV-1b) : rendue par le
 * serveur, présente dès le premier octet (J-21 à J-1, ou pendant une
 * édition ; sinon rien). Toute la carte est cliquable par le lien « Voir les
 * promos », étiré sur la carte ; le lien WhatsApp est posé au-dessus, distinct
 * (jamais de lien imbriqué) et absent sans URL de chaîne.
 */
export interface CarteEvenementProps {
  evenement: EvenementEnVue;
  /** Texte EV-1a (texteCarte). */
  texte: string;
  joursAvant: number;
  /** Vignettes des meilleures remises, null si moins de 3 (bande masquée). */
  vignettes: readonly Deal[] | null;
  /** Remises réelles de la bande Black Friday (vide = bande masquée). */
  remises: readonly number[];
  nombre: number;
  /** Compte à rebours Black Friday ; null ou 0 = pas de compte à rebours. */
  secondesRestantes: number | null;
  whatsapp: string | null;
  classeAnton: string;
}

const LIEN_ETIRE = "after:absolute after:inset-0 after:content-[''] after:rounded-[22px]";
const FOCUS = "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2";

function BoutonPrevenir({ href, clair }: { href: string; clair: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={`relative z-[1] inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 font-bold ${FOCUS} ${
        clair ? "border-white text-white focus-visible:outline-white" : "border-(--ev-texte) text-(--ev-texte) focus-visible:outline-(--ev-texte)"
      }`}
    >
      <Cloche />
      Être prévenu
    </a>
  );
}

export function CarteEvenement(p: CarteEvenementProps) {
  return (
    // Dans la colonne de contenu de l'accueil, à la place du bloc en 3 étapes (même marge basse).
    // contain:inline-size : la bande défilante (w-max) n'élargit pas la colonne du feed (débordement à 1440 px).
    <div className="mb-4 [contain:inline-size]">{estBlackFriday(p.evenement.slug) ? <CarteBlackFriday {...p} /> : <CarteFete {...p} />}</div>
  );
}

function CarteFete({ evenement, texte, joursAvant, vignettes, whatsapp }: CarteEvenementProps) {
  const avant = evenement.etat === "bientot";
  return (
    <div className="ev relative overflow-hidden rounded-[22px] bg-white">
      <div className="relative flex flex-col gap-3 bg-(--ev-voile) p-5 text-(--ev-texte)">
        <Etoiles positions={["left-[46%] top-4 h-[4px] w-[4px]", "left-[62%] top-9 h-[3px] w-[3px]", "right-28 top-[60%] h-[5px] w-[5px]"]} />
        {estLunaire(evenement.slug) && <Lune className="absolute right-5 top-4 h-16 w-16" />}
        <div className="relative pr-20">
          {avant && <p className="text-[30px] font-black leading-none tabular-nums">{texteJ(joursAvant)}</p>}
          <p className="font-arabic text-[26px] font-bold leading-tight">{texte}</p>
        </div>
        {vignettes && (
          <BandeDefilante className="-mx-5">
            {vignettes.map((d) => (
              <span key={d.publicId} className="pl-2">
                <Vignette deal={d} />
              </span>
            ))}
          </BandeDefilante>
        )}
        <div className="flex flex-wrap gap-2">
          <Link
            href={evenement.chemin}
            className={`inline-flex min-h-11 items-center rounded-full bg-(--ev-or) px-5 font-bold text-(--ev-texte) ${FOCUS} focus-visible:outline-(--ev-texte) ${LIEN_ETIRE}`}
          >
            Voir les promos
          </Link>
          {avant && whatsapp && <BoutonPrevenir href={whatsapp} clair={false} />}
        </div>
      </div>
    </div>
  );
}

function CarteBlackFriday({
  evenement,
  texte,
  joursAvant,
  remises,
  nombre,
  secondesRestantes,
  whatsapp,
  classeAnton,
}: CarteEvenementProps) {
  const avant = evenement.etat === "bientot";
  return (
    <div className="ev relative overflow-hidden rounded-[22px] bg-(--ev-vert) text-white">
      {!avant && remises.length > 0 && (
        <BandeDefilante className="bg-white py-1.5">
          {remises.map((r) => (
            <span key={r} className={`${classeAnton} flex items-center gap-4 pr-4 text-lg text-(--ev-vert)`}>
              <span className="tabular-nums">{texteRemise(r)}</span>
              <span>BLACK FRIDAY</span>
            </span>
          ))}
        </BandeDefilante>
      )}
      <div className="flex flex-col gap-3 p-5">
        {avant ? (
          <div>
            <p className="text-[30px] font-black leading-none tabular-nums">{texteJ(joursAvant)}</p>
            <p className="text-lg font-black">{texte}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className={`${classeAnton} text-[38px] uppercase leading-none`}>{evenement.nom}</p>
            <p className="font-bold tabular-nums">{`${nombre} promos en ce moment`}</p>
            {secondesRestantes ? <CompteARebours secondesInitiales={secondesRestantes} taille="carte" /> : null}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Link
            href={evenement.chemin}
            className={`inline-flex min-h-11 items-center justify-center rounded-full bg-white px-5 font-bold text-(--ev-vert) ${FOCUS} focus-visible:outline-white ${LIEN_ETIRE} ${
              avant ? "" : "w-full"
            }`}
          >
            Voir les promos
          </Link>
          {avant && whatsapp && <BoutonPrevenir href={whatsapp} clair />}
        </div>
      </div>
    </div>
  );
}
