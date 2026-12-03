"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import {
  ACTIF,
  CADRE,
  CLASSE_FERMER,
  CLASSE_PANNEAU,
  IconeFermer,
  IconeReglages,
  NEUTRE,
  classeOption,
} from "../../app/stylesFiltres.js";

export interface OptionFiltre {
  cle: string;
  libelle: string;
  href: string;
}

/**
 * Bouton « Filtres » des pages événement (lot EV-1b, correctifs du 03/12) :
 * même bouton et même panneau que l'accueil (stylesFiltres.tsx), à toutes
 * les largeurs — la page n'a pas de colonne latérale. Le panneau est un
 * `<dialog>` natif rendu par le serveur, fermé : ses options restent des
 * liens `?filtre=` présents dans le HTML. Filtre actif (autre que
 * « Toutes ») : point --ev-or sur le bouton, option mise en évidence.
 */
export function FiltresEvenement({
  options,
  actif,
  idListe,
}: {
  options: readonly OptionFiltre[];
  actif: string;
  /** Liste filtrée : après un choix, si son début est passé sous la barre, il est ramené juste dessous. */
  idListe: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const boutonRef = useRef<HTMLButtonElement>(null);
  const premier = useRef(true);
  const filtrant = actif !== "toutes";

  useEffect(() => {
    if (premier.current) {
      premier.current = false;
      return;
    }
    const liste = document.getElementById(idListe);
    const barre = boutonRef.current?.closest(".sticky");
    if (!liste || !barre) return;
    const ecart = liste.getBoundingClientRect().top - barre.getBoundingClientRect().bottom;
    if (ecart < 0) window.scrollBy({ top: ecart });
  }, [actif, idListe]);

  const fermer = (rendreFocus: boolean) => {
    dialogRef.current?.close();
    if (rendreFocus) boutonRef.current?.focus();
  };

  return (
    <>
      <button
        ref={boutonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
        className={`${CADRE} ${filtrant ? ACTIF : NEUTRE} relative flex h-11 shrink-0 items-center gap-2 px-3 text-sm font-medium`}
      >
        <IconeReglages className="h-5 w-5 shrink-0" />
        Filtres
        {filtrant && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-(--ev-or)" />}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="filtres-evenement-titre"
        // Appui hors panneau : la cible est l'élément dialog lui-même.
        onClick={(e) => {
          if (e.target === dialogRef.current) fermer(true);
        }}
        // Échap : fermeture native annulée, focus rendu explicitement au bouton.
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            fermer(true);
          }
        }}
        className={CLASSE_PANNEAU}
      >
        <div className="flex max-h-[88vh] flex-col">
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
            <h2 id="filtres-evenement-titre" className="text-base font-extrabold">
              Filtres
            </h2>
            <button type="button" onClick={() => fermer(true)} aria-label="Fermer les filtres" className={`ml-auto ${CLASSE_FERMER}`}>
              <IconeFermer />
            </button>
          </header>
          <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
            {options.map((o) => (
              <li key={o.cle}>
                <Link
                  href={o.href}
                  // scroll={false} : la page ne remonte pas en haut, la barre collante reste à l'écran.
                  scroll={false}
                  onClick={() => fermer(false)}
                  aria-current={o.cle === actif ? "page" : undefined}
                  className={classeOption(o.cle === actif)}
                >
                  <span className="min-w-0 flex-1 truncate">{o.libelle}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
