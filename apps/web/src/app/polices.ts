import { Anton } from "next/font/google";

/**
 * Anton, titres Black Friday seulement (lot EV-1b) : next/font l'auto-héberge
 * au build (aucune requête vers fonts.googleapis.com, compatible font-src
 * 'self'). Importé uniquement par les pages qui affichent un composant Black
 * Friday ; la classe est passée aux composants en prop, ce qui les garde
 * rendables hors de Next (tests).
 */
// preload: false — l'accueil et le calendrier importent ce module mais
// n'affichent un titre Black Friday que pendant sa fenêtre : pas de
// préchargement payé toute l'année. La police de repli ajustée par next/font
// (adjustFontFallback) borne le décalage au chargement.
const anton = Anton({ subsets: ["latin"], weight: "400", display: "swap", preload: false });

export const CLASSE_ANTON = anton.className;
