import { Alexandria, IBM_Plex_Sans_Arabic } from "next/font/google";

/**
 * Polices de /ar (amendement 60) : next/font les auto-héberge au build (aucune requête externe,
 * compatible font-src 'self') et ne les charge que sur cette page, qui est seule à importer ce
 * module. Sous-ensembles arabe et latin.
 */
const alexandria = Alexandria({
  subsets: ["arabic", "latin"],
  weight: ["600", "700", "800"],
  display: "swap",
  variable: "--ar-police-titre",
});

const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700"],
  display: "swap",
  variable: "--ar-police-texte",
});

export const CLASSES_POLICES_AR = `${alexandria.variable} ${plex.variable}`;
