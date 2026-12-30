import { mapCategorie } from "../_lib/categoriser.mjs";
import { categorieSchema } from "@fidwastafid/schemas";

/**
 * Tests unitaires — offline (job CI "quality"). Taxonomie v3 (CONTRAT-V1 §3,
 * vingt-deuxième amendement) : titres RÉELS des deals publiés classés
 * « Autre » relevés à l'audit SEO-2 (22/11/2026), et la catégorie que le
 * reclassement manuel leur attribue (migration 0026).
 */

let pass = 0;
let fail = 0;

function check(label, condition) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

const FOURNITURES = [
  "12 CRAYONS DE CIRE TRIANGULAIRES FATIH",
  "12 CRAYONS DE COULEUR EN TUBE SHINY SILKA",
  "6 CRAYONS DE CIRE COULEURS NEON FATIH",
  "CRAYON NOIR HB MOTIF DINAUSORE FATIH",
  "ENSEMBLE DE PEINTURE AUX DOIGTS 6 COULEURS 17ML SILKA",
  "PRESSE-PAPIERS MOTIF PANDA 32*21,5*1,5CM VUKI",
  "PUNAISE 35 PIECES",
  "PUZZLE PEINTURE A L’AQUARELLE 12 COULEURS FATIH",
  "RUBAN ADHESIF AVEC DEVIDOIR",
  "SET AGRAFEUSE + AGRAFES 5,5*11 CM",
  "TROUSSE A CRAYONS A FERMETURE ECLAIR TRANSPARENTE EAU PAILLETEE 24*17*0,2CM MOTIF ASTRONAUTE VUKI",
  "TROUSSE A CRAYONS A FERMETURE ECLAIR TRANSPARENTE MOTIF LICORNE 18,5*9*6CM VUKI",
];

const ENFANTS_JOUETS = [
  "BLOCS DE CONSTRUCTION 120 PIECES",
  "BOUEE DESIGN LUNETTES DE SOLEIL 76CM BESTWAY",
  "COFFRET CREATIF BRACELETS ET COLLIERS",
  "CUBE EDUCATIF TRIEUR DE FORMES",
  "GILET DE SAUVETAGE MULTICOLORE FISHER-PRICE",
  "PISCINE FAMILY PLAY POOL 200*146*48CM SPIDER-MAN",
  "ARMOIRE DRESSING POUR POUPEE AVEC VETEMENTS & ACCESSOIRES",
];

console.log("mapCategorie — Fournitures scolaires (titres réels de l'annexe SEO-2)");
for (const titre of FOURNITURES) {
  check(titre, mapCategorie("", titre, "") === "Fournitures scolaires");
}

console.log("mapCategorie — Enfants & Jouets (titres réels de l'annexe SEO-2)");
for (const titre of ENFANTS_JOUETS) {
  check(titre, mapCategorie("", titre, "") === "Enfants & Jouets");
}

console.log("mapCategorie — valeurs acceptées par l'enum canonique");
{
  check("« Fournitures scolaires » est dans categorieSchema", categorieSchema.safeParse("Fournitures scolaires").success);
  check("« Enfants & Jouets » est dans categorieSchema", categorieSchema.safeParse("Enfants & Jouets").success);
  check("plus jamais « Enfants » (hors enum)", mapCategorie("", "JOUET EN BOIS BEBE", "") !== "Enfants");
}

console.log("mapCategorie — non-régression");
{
  check("électroménager inchangé", mapCategorie("", "CUISEUR VAPEUR MIXEUR 400W", "") === "Électroménager");
  check("repli « Autre » toujours possible", mapCategorie("", "PRODUIT SANS MOT-CLE", "") === "Autre");
}

console.log("mapCategorie — OFFRES-1 : mots entiers, meubles TV, laits de soin, rayons et titres (titres réels)");
{
  const cas = (titre, attendu, rayon = "", source = null) =>
    check(`${titre}${rayon ? ` [${rayon}]` : ""} → ${attendu}`, mapCategorie("", titre, rayon, source ? { source, origines: rayon ? [rayon] : [] } : null) === attendu);
  for (const t of ["Commode RÉTRO", "Chaise moderne BELIN - Beige clair", "PLAY-DOH - Pâte à modeler Cerf", "BAC MOBILY BLEU PETIT MODELE"]) check(`${t} : jamais « Mode »`, mapCategorie("", t, "") !== "Mode");
  cas("Mode homme : chemise", "Mode");
  cas("Console en bois 1 tiroir avec Miroir", "Maison");
  cas("Table TV ZITANO 160cm", "Maison");
  cas("Console de jeux PS5 Slim", "High-Tech");
  cas("Console Nintendo Switch avec support en bois", "High-Tech");
  cas("TV LED 55 pouces 4K", "High-Tech");
  cas("Lait Corps Hydratant Douceur NIVEA 400ml.", "Beauté");
  cas("Lait démaquillant Bleuet", "Beauté");
  cas("Lait Protecteur Invisible SPF50+", "Beauté");
  cas("Lait UHT demi-écrémé 1L", "Alimentaire");
  cas("Salade Laitue Frisée à La Pièce.", "Alimentaire");
  check("tire-lait : jamais « Alimentaire »", mapCategorie("", "NUBY - Tire-lait manuel Simple", "") !== "Alimentaire");
  for (const [rayon, titre, attendu] of [
    ["poulet", "Coquelets 2 pièces", "Alimentaire"],
    ["mexicain", "Wraps de Maïs Deli Sun 360g 6 feuilles.", "Alimentaire"],
    ["fromages-a-la-coupe", "Brie Président 100g", "Alimentaire"],
    ["produits-festifs", "Confit de Canard Labeyrie 825g", "Alimentaire"],
    ["emmental-comte-gouda", "Emmental Or Blanc 200g", "Alimentaire"],
    ["pulls", "Sweat pour Homme Col Rond TEX", "Mode"],
    ["puericultures", "Siège Auto Maxi-Cosi Rouge 42x31x65cm", "Enfants & Jouets"],
    ["pese-personne", "Pèse Personne Kröhler.", "Électroménager"],
    ["piscine-et-spa", "Bâche pour Piscine 4 Saisons 3,96m", "Bricolage & Jardin"],
  ]) cas(titre, attendu, rayon, "bringo");
  check("piscine-et-spa sans bâche : jamais « Bricolage & Jardin »", mapCategorie("", "Bouée Flamant Rose", "piscine-et-spa", { source: "bringo", origines: ["piscine-et-spa"] }) !== "Bricolage & Jardin");
  cas("CUISINIERE 4 FEUX 60*60CM INOX DGLIDIN KROHLER", "Électroménager", "", "aswakassalam");
  cas("Chauffage halogène Mini S tubes 2000WLxae20 M Q KUMTEL", "Électroménager", "", "carrefour");
  cas("Smart Watch HSW-N' Black Hammer", "High-Tech", "", "carrefour");
  cas("NUGGETS SEARA 300G", "Alimentaire", "", "carrefour");
}

console.log(`\n${pass} ok, ${fail} échec(s)`);
if (fail > 0) process.exit(1);
