import { Alexandria, IBM_Plex_Sans_Arabic } from "next/font/google";

/**
 * Polices de /ar (amendement 60) : next/font les auto-héberge au build (aucune requête externe,
 * compatible font-src 'self') et ne les charge que sur cette page, qui est seule à importer ce
 * module. Sous-ensembles arabe et latin. Sans préchargement : ces 350 Ko de polices ne concurrencent plus le
 * HTML et les scripts au premier affichage (le texte s'affiche d'abord en police de repli, puis swap).
 */
const alexandria = Alexandria({
  subsets: ["arabic", "latin"],
  weight: ["600", "700", "800"],
  display: "swap",
  preload: false,
  variable: "--ar-police-titre",
});

const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700"],
  display: "swap",
  preload: false,
  variable: "--ar-police-texte",
});

export const CLASSES_POLICES_AR = `${alexandria.variable} ${plex.variable}`;
