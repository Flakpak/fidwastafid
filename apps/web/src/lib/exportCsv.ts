/**
 * Format CSV de l'export admin (lot DATA-1, trente-huitième amendement) — PUR,
 * testé dans tests/unit.ts. UTF-8 avec BOM (Excel le lit sans mojibake),
 * séparateur « ; », virgule décimale, dates JJ/MM/AAAA (mises en forme par
 * Postgres), en-têtes en français.
 */

export const BOM = "﻿";
export const SEPARATEUR = ";";
export const FIN_DE_LIGNE = "\r\n";

/** texte : tel quel ; nombre : virgule décimale ; booleen : oui/non ; date : déjà JJ/MM/AAAA. */
export type TypeColonne = "texte" | "nombre" | "booleen" | "date";

export interface ColonneExport {
  /** Alias de la colonne dans la requête SQL. */
  cle: string;
  entete: string;
  type: TypeColonne;
}

/** Échappe une cellule : guillemets si elle contient « ; », « " » ou un retour à la ligne. */
export function cellule(texte: string): string {
  return /[;"\r\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

export function formaterValeur(valeur: unknown, type: TypeColonne): string {
  if (valeur === null || valeur === undefined) return "";
  switch (type) {
    case "nombre":
      return String(valeur).replace(".", ",");
    case "booleen":
      return valeur === true ? "oui" : valeur === false ? "non" : "";
    default:
      return String(valeur);
  }
}

export function ligneEntetes(colonnes: readonly ColonneExport[]): string {
  return colonnes.map((c) => cellule(c.entete)).join(SEPARATEUR) + FIN_DE_LIGNE;
}

export function ligneCsv(ligne: Record<string, unknown>, colonnes: readonly ColonneExport[]): string {
  return colonnes.map((c) => cellule(formaterValeur(ligne[c.cle], c.type))).join(SEPARATEUR) + FIN_DE_LIGNE;
}
