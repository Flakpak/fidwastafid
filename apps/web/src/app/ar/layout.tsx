import type { ReactNode } from "react";
import { CLASSES_POLICES_AR } from "./polices.js";
import "./ar.css";

/**
 * Gabarit de /ar (amendement 60) : charge la feuille de style de la page (préfixe « ar- ») et les
 * deux polices, seulement pour cette route. Le layout racine n'est pas touché.
 */
export default function LayoutArabe({ children }: { children: ReactNode }) {
  return <div className={CLASSES_POLICES_AR}>{children}</div>;
}
