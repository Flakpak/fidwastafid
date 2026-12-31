import { CarteEvenement, type CarteEvenementProps } from "./CarteEvenement.js";
import { HeroBand } from "./HeroBand.js";
import { FACES } from "../lib/textesAccueil.js";

/**
 * Haut de la colonne de contenu de l'accueil (lot EV-1b, correctifs du
 * 03/12) : pendant la période d'un événement (J-21 jusqu'à la fin de
 * l'édition, `carte` non nulle), la carte d'événement remplace le bloc en 3
 * étapes, au même endroit et à la même largeur ; hors période, le bloc
 * revient. Le titre du bloc reste le H1 de la page, pour lecteur d'écran
 * seulement.
 */
export function HeroAccueil({ carte }: { carte: CarteEvenementProps | null }) {
  if (!carte) return <HeroBand />;
  return (
    <>
      <h1 className="sr-only">{`${FACES.fr.titre} ${FACES.fr.titreAccent}`}</h1>
      <CarteEvenement {...carte} />
    </>
  );
}
