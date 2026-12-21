import localFont from "next/font/local";

/**
 * Anton, titres Black Friday seulement (lot EV-1b, POLICES-1) : fichiers woff2 dans le dépôt (src/fonts), aucune requête
 * externe, compatible font-src 'self'. Importé uniquement par les pages qui affichent un composant Black Friday ; la classe est
 * passée aux composants en prop, ce qui les garde rendables hors de Next (tests).
 */
// preload: false — l'accueil et le calendrier importent ce module mais n'affichent un titre Black Friday que pendant sa
// fenêtre : pas de préchargement payé toute l'année. La police de repli ajustée (« Anton Fallback », définie dans globals.css
// avec les valeurs que next/font calculait) borne le décalage au chargement.
// Une famille par sous-ensemble (vietnamien, latin étendu, latin), plages Unicode recopiées par script (littéraux exigés par next/font) ;
// la classe `police-anton` (globals.css) les réunit, du dernier au premier.
const antonVietnamien = localFont({
  src: [
    { path: "../fonts/anton-vietnamese-400.woff2", weight: "400", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+0102-0103,u+0110-0111,u+0128-0129,u+0168-0169,u+01a0-01a1,u+01af-01b0,u+0300-0301,u+0303-0304,u+0308-0309,u+0323,u+0329,u+1ea0-1ef9,u+20ab" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-anton-viet",
});

const antonLatinEtendu = localFont({
  src: [
    { path: "../fonts/anton-latin-ext-400.woff2", weight: "400", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+0100-02ba,u+02bd-02c5,u+02c7-02cc,u+02ce-02d7,u+02dd-02ff,u+0304,u+0308,u+0329,u+1d00-1dbf,u+1e00-1e9f,u+1ef2-1eff,u+2020,u+20a0-20ab,u+20ad-20c4,u+2113,u+2c60-2c7f,u+a720-a7ff" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-anton-latext",
});

const antonLatin = localFont({
  src: [
    { path: "../fonts/anton-latin-400.woff2", weight: "400", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+00??,u+0131,u+0152-0153,u+02bb-02bc,u+02c6,u+02da,u+02dc,u+0304,u+0308,u+0329,u+2000-206f,u+20ac,u+2122,u+2191,u+2193,u+2212,u+2215,u+feff,u+fffd" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-anton-latin",
});

export const CLASSE_ANTON = `${antonLatin.variable} ${antonLatinEtendu.variable} ${antonVietnamien.variable} police-anton`;
