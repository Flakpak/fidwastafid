import { SITE_URL } from "./siteUrl.js";

/**
 * Image Open Graph par défaut (lot SEO-8) : l'image générique du site
 * (app/opengraph-image.tsx, 1200×630), déjà servie sur l'accueil. Les pages
 * qui déclarent leur propre `openGraph` perdent l'image héritée du fichier
 * racine : elles la reprennent ici. Les fiches deal gardent leur image propre.
 */
export const OG_IMAGES_DEFAUT = [
  { url: new URL("/opengraph-image", SITE_URL).toString(), width: 1200, height: 630, type: "image/png" },
];
