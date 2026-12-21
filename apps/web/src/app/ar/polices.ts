import localFont from "next/font/local";

/**
 * Polices de /ar (amendement 60, POLICES-1) : fichiers woff2 dans le dépôt (src/fonts), aucune requête externe, compatible
 * font-src 'self' ; ne sont chargées que sur cette page, qui est seule à importer ce module. Sans préchargement : ces 350 Ko de
 * polices ne concurrencent plus le HTML et les scripts au premier affichage (le texte s'affiche d'abord en police de repli,
 * puis swap). Alexandria : graisses 600, 700, 800 (un fichier à axe de graisse par sous-ensemble) ; IBM Plex Sans Arabic : 400, 600, 700.
 * Une famille par sous-ensemble, plages Unicode recopiées par script (littéraux exigés par next/font) ; la classe `ar-polices`
 * (ar.css) définit `--ar-police-titre` et `--ar-police-texte` en les réunissant, du dernier au premier, suivies de la police de repli.
 */
const alexandriaArabe = localFont({
  src: [
    { path: "../../fonts/alexandria-arabic.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/alexandria-arabic.woff2", weight: "700", style: "normal" },
    { path: "../../fonts/alexandria-arabic.woff2", weight: "800", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+06??,u+0750-077f,u+0870-0891,u+0897-08e1,u+08e3-08ff,u+200c-200e,u+2010-2011,u+204f,u+2e41,u+fb50-fdff,u+fe70-fe74,u+fe76-fefc,u+102e0-102fb,u+10e60-10e7e,u+10ec2-10ec7,u+10ec9-10eee,u+10ef?,u+1ee00-1ee03,u+1ee05-1ee1f,u+1ee21-1ee22,u+1ee24,u+1ee27,u+1ee29-1ee32,u+1ee34-1ee37,u+1ee39,u+1ee3b,u+1ee42,u+1ee47,u+1ee49,u+1ee4b,u+1ee4d-1ee4f,u+1ee51-1ee52,u+1ee54,u+1ee57,u+1ee59,u+1ee5b,u+1ee5d,u+1ee5f,u+1ee61-1ee62,u+1ee64,u+1ee67-1ee6a,u+1ee6c-1ee72,u+1ee74-1ee77,u+1ee79-1ee7c,u+1ee7e,u+1ee80-1ee89,u+1ee8b-1ee9b,u+1eea1-1eea3,u+1eea5-1eea9,u+1eeab-1eebb,u+1eef0-1eef1" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-alexandria-arabe",
});

const alexandriaVietnamien = localFont({
  src: [
    { path: "../../fonts/alexandria-vietnamese.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/alexandria-vietnamese.woff2", weight: "700", style: "normal" },
    { path: "../../fonts/alexandria-vietnamese.woff2", weight: "800", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+0102-0103,u+0110-0111,u+0128-0129,u+0168-0169,u+01a0-01a1,u+01af-01b0,u+0300-0301,u+0303-0304,u+0308-0309,u+0323,u+0329,u+1ea0-1ef9,u+20ab" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-alexandria-viet",
});

const alexandriaLatinEtendu = localFont({
  src: [
    { path: "../../fonts/alexandria-latin-ext.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/alexandria-latin-ext.woff2", weight: "700", style: "normal" },
    { path: "../../fonts/alexandria-latin-ext.woff2", weight: "800", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+0100-02ba,u+02bd-02c5,u+02c7-02cc,u+02ce-02d7,u+02dd-02ff,u+0304,u+0308,u+0329,u+1d00-1dbf,u+1e00-1e9f,u+1ef2-1eff,u+2020,u+20a0-20ab,u+20ad-20c4,u+2113,u+2c60-2c7f,u+a720-a7ff" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-alexandria-latext",
});

const alexandriaLatin = localFont({
  src: [
    { path: "../../fonts/alexandria-latin.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/alexandria-latin.woff2", weight: "700", style: "normal" },
    { path: "../../fonts/alexandria-latin.woff2", weight: "800", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+00??,u+0131,u+0152-0153,u+02bb-02bc,u+02c6,u+02da,u+02dc,u+0304,u+0308,u+0329,u+2000-206f,u+20ac,u+2122,u+2191,u+2193,u+2212,u+2215,u+feff,u+fffd" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-alexandria-latin",
});

const plexArabe = localFont({
  src: [
    { path: "../../fonts/ibm-plex-sans-arabic-arabic-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-arabic-600.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-arabic-700.woff2", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+06??,u+0750-077f,u+0870-0891,u+0897-08e1,u+08e3-08ff,u+200c-200e,u+2010-2011,u+204f,u+2e41,u+fb50-fdff,u+fe70-fe74,u+fe76-fefc,u+102e0-102fb,u+10e60-10e7e,u+10ec2-10ec7,u+10ec9-10eee,u+10ef?,u+1ee00-1ee03,u+1ee05-1ee1f,u+1ee21-1ee22,u+1ee24,u+1ee27,u+1ee29-1ee32,u+1ee34-1ee37,u+1ee39,u+1ee3b,u+1ee42,u+1ee47,u+1ee49,u+1ee4b,u+1ee4d-1ee4f,u+1ee51-1ee52,u+1ee54,u+1ee57,u+1ee59,u+1ee5b,u+1ee5d,u+1ee5f,u+1ee61-1ee62,u+1ee64,u+1ee67-1ee6a,u+1ee6c-1ee72,u+1ee74-1ee77,u+1ee79-1ee7c,u+1ee7e,u+1ee80-1ee89,u+1ee8b-1ee9b,u+1eea1-1eea3,u+1eea5-1eea9,u+1eeab-1eebb,u+1eef0-1eef1" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-plex-arabe",
});

const plexCyrillique = localFont({
  src: [
    { path: "../../fonts/ibm-plex-sans-arabic-cyrillic-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-cyrillic-600.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-cyrillic-700.woff2", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+0460-052f,u+1c80-1c8a,u+20b4,u+2de0-2dff,u+a640-a69f,u+fe2e-fe2f" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-plex-cyr",
});

const plexLatinEtendu = localFont({
  src: [
    { path: "../../fonts/ibm-plex-sans-arabic-latin-ext-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-latin-ext-600.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-latin-ext-700.woff2", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+0100-02ba,u+02bd-02c5,u+02c7-02cc,u+02ce-02d7,u+02dd-02ff,u+0304,u+0308,u+0329,u+1d00-1dbf,u+1e00-1e9f,u+1ef2-1eff,u+2020,u+20a0-20ab,u+20ad-20c4,u+2113,u+2c60-2c7f,u+a720-a7ff" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-plex-latext",
});

const plexLatin = localFont({
  src: [
    { path: "../../fonts/ibm-plex-sans-arabic-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-arabic-latin-700.woff2", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+00??,u+0131,u+0152-0153,u+02bb-02bc,u+02c6,u+02da,u+02dc,u+0304,u+0308,u+0329,u+2000-206f,u+20ac,u+2122,u+2191,u+2193,u+2212,u+2215,u+feff,u+fffd" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-plex-latin",
});

export const CLASSES_POLICES_AR = [
  alexandriaArabe, alexandriaVietnamien, alexandriaLatinEtendu, alexandriaLatin,
  plexArabe, plexCyrillique, plexLatinEtendu, plexLatin,
].map((p) => p.variable).concat("ar-polices").join(" ");
