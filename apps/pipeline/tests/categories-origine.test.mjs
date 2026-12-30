// Catégories d'origine et mots-clés du titre (lot CLS-1). Aucun réseau.
import { categorieSchema } from "@fidwastafid/schemas";
import { mapCategorie } from "../_lib/categoriser.mjs";
import {
  CATEGORIES_ORIGINE,
  compterOrigines,
  ligneAutre,
  messageOrigines,
  normaliserOrigine,
  origineASignaler,
} from "../_lib/categories-origine.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const classer = (source, titre, ...origines) => mapCategorie("", titre, origines.join(" "), { source, origines });

console.log("Les 30 exemples du relevé du 01/12/2026 (titre, origine, nombre)");
const EXEMPLES = [
  ["carrefour", "POMME FRITE DELAROCHE", "SURGELE", 2, "Alimentaire"],
  ["carrefour", "POMMES DE TERRE RISSOLEES FUNFRIES 1KGA", "SURGELE", 2, "Alimentaire"],
  ["carrefour", "TILDA PUR ORIGINAL 1 KGCLS", "EPICERIE", 2, "Alimentaire"],
  ["carrefour", "CREME UHT 18 PRESIDENT BOUTEILLE 50CL", "CREMERIE", 2, "Alimentaire"],
  ["carrefour", "RUBICON SPRING PINEAPPLE PASSION 500ML", "LIQUIDE", 2, "Alimentaire"],
  ["carrefour", 'LED 65" Smart', "Image et son", 5, "High-Tech"],
  ["carrefour", "PAPIER TOILETTE SELPAK 3 PLIES 12U  4U GRATUIT", "ENTRETIEN", 1, "Maison"],
  ["carrefour", "LOT 3NETT SOL CITRON VANILLE ROSE SANGO 1L 2 1 GRT", "ENTRETIEN", 2, "Maison"],
  ["carrefour", "SET POELES EFFET TEFLON VHOME 3PCS 18-22-26CM 3PCS", "MAISON", 2, "Maison"],
  ["carrefour", "Couverture en flanelle 200x220cm - 250g Divers coloris", "", 2, "Maison"],
  ["carrefour", "Fer à repasser Semelle ceramique LUCKY", "", 2, "Électroménager"],
  ["aswakassalam", "Pack de 5 surligneurs diverses couleurs – DOMS", "FOURNITURES SCOLAIRES", 1, "Fournitures scolaires"],
  ["bringo", "Drap de Bain Caramel TEX 100x150 cm", "draps-peignoirs-1", 1, "Maison"],
  ["bringo", "Couronne de Fleurs Argentée Carrefour 40cm", "guirlandes-couronnes-festives-1", 1, "Maison"],
  ["bringo", "Ampoules Suspendues Carrefour 8cm", "parures-accessoires-du-sapin-1", 1, "Maison"],
  ["bringo", "Sapin Artificiel Premium Carrefour 150cm", "sapins-enchantes-1", 1, "Maison"],
  ["bringo", "Boules de Noël Vert Argent Carrefour 50 pièces", "boules-eclats-de-noel-1", 1, "Maison"],
];
check("30 exemples", EXEMPLES.reduce((n, e) => n + e[3], 0) === 30);
for (const [source, titre, origine, , attendu] of EXEMPLES) {
  check(`${titre} → ${attendu}`, classer(source, titre, ...(origine ? [origine] : [])) === attendu);
}

console.log("Table");
for (const [source, table] of Object.entries(CATEGORIES_ORIGINE)) {
  check(`${source} : catégories de l'enum, jamais « Autre »`, Object.values(table).every((c) => c === null || (c !== "Autre" && categorieSchema.safeParse(c).success)));
  check(`${source} : clés normalisées`, Object.keys(table).every((k) => k && normaliserOrigine(k) === k));
}
check("accessoires pour chiens → Autre", classer("bringo", "Brosse Pet en Bambou 22x2x4cm", "accessoires-pour-chiens-1") === "Autre");
check("bagagerie → Mode", classer("bringo", "Set Worldline 626", "bagagerie-25") === "Mode");
check("déodorants → Beauté", classer("bringo", "Atomiseur Anti-Transpirant Nivea Men 200ml", "deodorants-hommes-12") === "Beauté");
check("coiffure → Électroménager", classer("bringo", "Rasoir 3 Side Shave Taurus", "appareils-de-coiffure-1") === "Électroménager");
check("gâteaux → Alimentaire", classer("bringo", "Bûche Framboise 8 personnes", "gateaux-tartes-1") === "Alimentaire");
check("PEM → Électroménager", classer("carrefour", "SOLAC X200", "PEM") === "Électroménager");
check("libellé du fil d'Ariane = slug du rayon", classer("bringo", "Objet", "Boîtes alimentaires") === "Maison" && classer("bringo", "Objet", "boites-alimentaires-28") === "Maison");
check("une table par source", classer("carrefour", "Objet", "PEM") === "Électroménager" && classer("bringo", "Objet", "PEM") === "Autre");
check("surgelé : rayon de Carrefour et de Bringo", classer("carrefour", "Objet", "SURGELE") === "Alimentaire" && classer("bringo", "Objet", "surgele") === "Alimentaire");
check("le titre prime sur l'origine", classer("carrefour", "Fer à repasser", "SURGELE") === "Électroménager");
check("l'origine prime sur le motif du rayon", classer("bringo", "Objet", "glacieres-conteneurs-isothermes-5") === "Maison");
check("petit déjeuner Bringo, ambigu : pas dans la table", !("petit dejeuner" in CATEGORIES_ORIGINE.bringo));
check("sans origine : comportement inchangé", mapCategorie("", "Objet", "boucherie") === "Alimentaire" && mapCategorie("", "Objet") === "Autre");

check("origines contradictoires : le motif du rayon tranche, comme avant",
  classer("aswakassalam", "PRESSE AGRUMES PC300B", "PETIT DÉJEUNER", "PETIT ÉLECTROMÉNAGER") === "Électroménager" &&
    classer("aswakassalam", "PESE-PERSONNE SBS 5050BK", "HYGIÈNE & BEAUTÉ", "PETIT ÉLECTROMÉNAGER") === "Électroménager");
check("crèmes, rasage, couches, eaux, piles (Bringo)",
  classer("bringo", "X", "mousse-gel-a-raser-1") === "Beauté" && classer("bringo", "X", "pampers") === "Enfants & Jouets" &&
    classer("bringo", "X", "eaux-gazeuses-4") === "Alimentaire" && classer("bringo", "X", "piles-alcalines-12") === "Bricolage & Jardin");

console.log("Rayons Bringo ajoutés le 27/12/2026 (OFFRES-1), titres du jour");
for (const [titre, rayon, attendu] of [
  ["Tote bag - Sac tissu ville Rabat 38x32cm", "sacs-de-courses-1", "Maison"],
  ["Sacs de Congélation Use It 10L 10 unités", "sacs-de-congelation-8", "Maison"],
  ["Tondeuse sans Fil Sencor.", "tondeuses-rasoirs-electriques-5", "Électroménager"],
  ["Rasoir Jetable Blue 3 Gillette 3 Unités.", "rasoirs-5", "Beauté"],
  ["Puzzle Dinos Safari Zoko-Puzzles 20x16 cm 60 pièces", "zoko-exclusive-3", "Enfants & Jouets"],
  ["Ciboule Botte à la pièce.", "salades-herbes-1", "Alimentaire"],
  ["Baume à Lèvres Care Labello 4,8g.", "soins-des-levres-5", "Beauté"],
  ["Coffret Chocolat Ferrero Rocher 375g", "coffrets-et-calendriers-de-lavent-1", "Alimentaire"],
  ["T-shirt Fille Manches Longues Blanc TEX 2 pièces", "t-shirt-11", "Mode"],
  ["Navigator 500F/Laser A4 80g", "papeterie-11", "Fournitures scolaires"],
]) check(`${rayon} → ${attendu}`, classer("bringo", titre, rayon) === attendu);
check("rayons mélangés : pas dans la table", ["monde bebe", "piscine et spa", "librairie jouets", "sac a dos trousses", "soins hydratants", "preparation culinaire"].every((r) => !(r in CATEGORIES_ORIGINE.bringo)));

console.log("Normalisation");
for (const [brut, attendu] of [
  ["  ÉPICERIE ", "epicerie"],
  ["Beauté-Santé", "beaute sante"],
  ["LAVAGE - SÉCHAGE", "lavage sechage"],
  ["BEURRE &amp; MARGARINE", "beurre margarine"],
  ["draps-peignoirs-1", "draps peignoirs"],
  ["Lessive   &  soin", "lessive soin"],
  [null, ""],
]) {
  check(`« ${brut} »`, normaliserOrigine(brut) === attendu);
}

console.log("Mots-clés du titre");
for (const [titre, attendu] of [
  ["Guirlande de Sapin 2m", "Maison"],
  ["Serviette de Bain Coton Bio", "Maison"],
  ["papier hygiénique PANDOO 3 plis", "Maison"],
  ["ROGE CAVAILLES DEODORANT STICK", "Beauté"],
  ["SECHE CHEVEUX 2200W", "Électroménager"],
  ["Brosse Sèche-cheveux 3 en 1", "Électroménager"],
  ["Fers à repasser vapeur", "Électroménager"],
  ["Lisseur céramique", "Électroménager"],
  ["Valise ABS Moyen", "Mode"],
  ["Bagage cabine", "Mode"],
  ['Haier LED 43" Smart', "High-Tech"],
  ["SURLIGNEUR TRANSPARENT ROSE", "Fournitures scolaires"],
  ["Cahier 200 pages", "Fournitures scolaires"],
  ["Stylo bleu", "Fournitures scolaires"],
  // Homonymes : restent « Autre » (ou leur catégorie d'avant).
  ["VALISE DE COLORIAGE 47 PIECES SILKA", "Autre"],
  ["Valisette de naissance", "Autre"],
  ["Porte-bagages vélo", "Autre"],
  ["Poêlée campagnarde 750g", "Autre"],
  ["Poêle à granulés 8kW", "Autre"],
  ["Serviettes hygiéniques x12", "Autre"],
  ["Drapeau du Maroc", "Autre"],
  ["Couverture de survie", "Autre"],
  ["Ampoule LED E27", "Autre"],
]) {
  check(`${titre} → ${attendu}`, mapCategorie("", titre) === attendu);
}

console.log("Signalement des origines inconnues");
check("origine inconnue → signalée", origineASignaler("carrefour", "NOUVEAU RAYON") === "NOUVEAU RAYON");
check("sans origine → signalé", origineASignaler("carrefour", null) === "(sans origine)");
check("origine connue sans catégorie → non signalée", origineASignaler("bringo-casablanca", "accessoires-pour-chiens-1") === null);
const autres = [...Array(8).fill({ source: "carrefour", rayon: "X" }), ...Array(3).fill({ source: "aswakassalam", rayon: "Y" }), { source: "bringo-casablanca", rayon: "chiens-36" }];
const comptes = compterOrigines(autres);
check("comptés par source et libellé", comptes.length === 2 && comptes[0].nombre === 8);
check("11 → résumé", /: 11\./.test(messageOrigines(comptes)) && messageOrigines(comptes).includes("X (carrefour) 8"));
check("10 → rien", messageOrigines(compterOrigines(autres.slice(1))) === null);

console.log("Log du run : un « Autre » inséré porte sa vraie source et son origine");
check("Bringo : source et rayon d'origine", ligneAutre("bringo-casablanca", { titre: "Gamelle", rayon: "accessoires-pour-chiens-1" }) === "   - Gamelle — bringo-casablanca, origine « accessoires-pour-chiens-1 »");
check("Aswak sans origine : dit « (sans origine) »", ligneAutre("aswakassalam", { titre: "Fer", rayon: null }).endsWith("aswakassalam, origine « (sans origine) »"));
check("origine absente de la table : attribuée à la source du run, jamais à une autre",
  compterOrigines([{ source: "aswakassalam", rayon: null }, { source: "bringo-casablanca", rayon: "rayon-inconnu-3" }]).every((o) => (o.source === "aswakassalam") === (o.libelle === "(sans origine)")));

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
