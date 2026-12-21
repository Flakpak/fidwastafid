import localFont from "next/font/local";

/**
 * Scheherazade New, police arabe de base (POLICES-1) : les fichiers woff2 sont dans le dépôt (src/fonts, voir le README
 * qui en donne la source, la version et le condensat SHA-256) ; plus aucun téléchargement à la construction.
 * Mêmes réglages que l'ancien chargement depuis Google (graisses 400 et 700, display swap, préchargement du seul sous-ensemble
 * arabe, variable `--font-scheherazade`, police de repli ajustée) : voir src/fonts/README.md, section « Montage ».
 * Une famille par sous-ensemble (arabe, latin étendu, latin), chacune avec la plage Unicode que Google lui donnait ; la variable
 * `--font-scheherazade` les réunit dans globals.css, du dernier au premier (le dernier @font-face déclaré l'emportait).
 * Les plages sont recopiées par un script (next/font exige des littéraux) : ne pas les modifier à la main.
 */
const scheherazadeArabe = localFont({
  src: [
    { path: "../fonts/scheherazade-new-arabic-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/scheherazade-new-arabic-700.woff2", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+06??,u+0750-077f,u+0870-0891,u+0897-08e1,u+08e3-08ff,u+200c-200e,u+2010-2011,u+204f,u+2e41,u+fb50-fdff,u+fe70-fe74,u+fe76-fefc,u+102e0-102fb,u+10e60-10e7e,u+10ec2-10ec7,u+10ec9-10eee,u+10ef?,u+1ee00-1ee03,u+1ee05-1ee1f,u+1ee21-1ee22,u+1ee24,u+1ee27,u+1ee29-1ee32,u+1ee34-1ee37,u+1ee39,u+1ee3b,u+1ee42,u+1ee47,u+1ee49,u+1ee4b,u+1ee4d-1ee4f,u+1ee51-1ee52,u+1ee54,u+1ee57,u+1ee59,u+1ee5b,u+1ee5d,u+1ee5f,u+1ee61-1ee62,u+1ee64,u+1ee67-1ee6a,u+1ee6c-1ee72,u+1ee74-1ee77,u+1ee79-1ee7c,u+1ee7e,u+1ee80-1ee89,u+1ee8b-1ee9b,u+1eea1-1eea3,u+1eea5-1eea9,u+1eeab-1eebb,u+1eef0-1eef1" }],
  display: "swap",
  preload: true,
  adjustFontFallback: false,
  variable: "--pol-sch-arabe",
});

const scheherazadeLatinEtendu = localFont({
  src: [
    { path: "../fonts/scheherazade-new-latin-ext-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/scheherazade-new-latin-ext-700.woff2", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+0100-02ba,u+02bd-02c5,u+02c7-02cc,u+02ce-02d7,u+02dd-02ff,u+0304,u+0308,u+0329,u+1d00-1dbf,u+1e00-1e9f,u+1ef2-1eff,u+2020,u+20a0-20ab,u+20ad-20c4,u+2113,u+2c60-2c7f,u+a720-a7ff" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-sch-latext",
});

const scheherazadeLatin = localFont({
  src: [
    { path: "../fonts/scheherazade-new-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/scheherazade-new-latin-700.woff2", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "u+00??,u+0131,u+0152-0153,u+02bb-02bc,u+02c6,u+02da,u+02dc,u+0304,u+0308,u+0329,u+2000-206f,u+20ac,u+2122,u+2191,u+2193,u+2212,u+2215,u+feff,u+fffd" }],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--pol-sch-latin",
});

export const CLASSES_POLICE_BASE = `${scheherazadeArabe.variable} ${scheherazadeLatinEtendu.variable} ${scheherazadeLatin.variable}`;
