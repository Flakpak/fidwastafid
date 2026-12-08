import { renderToStaticMarkup } from "react-dom/server";
import { calculerHistorique, formatJourMois, joursEntre, type Releve } from "../src/lib/historiquePrix.js";
import { EncadreHistoriquePrix } from "../src/app/deal/[slugAndId]/EncadreHistoriquePrix.js";

/**
 * Encadré « Historique du prix » (lot SEO-5b, CONTRAT-V1 §3, quarante-huitième
 * amendement) : calcul et HTML serveur. Textes validés mot pour mot, aucun autre.
 */

let pass = 0;
let fail = 0;

function check(label: string, condition: boolean) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

/** Jour `YYYY-MM-DD`, `d` jours après le 03/12/2026. */
function j(d: number): string {
  return new Date(Date.UTC(2026, 11, 3 + d)).toISOString().slice(0, 10);
}
function serie(...points: [number, number][]): Releve[] {
  return points.map(([d, prix]) => ({ jour: j(d), prix }));
}
function texte(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
}

console.log("Historique du prix — seuils d'affichage");
check("aucun relevé (deal sans produit) → pas d'encadré", calculerHistorique([]) === null);
check("2 relevés sur 20 jours → pas d'encadré", calculerHistorique(serie([0, 100], [20, 90])) === null);
check("3 relevés sur 10 jours → pas d'encadré", calculerHistorique(serie([0, 100], [5, 90], [10, 95])) === null);
check("3 relevés sur 13 jours → pas d'encadré", calculerHistorique(serie([0, 100], [5, 90], [13, 95])) === null);
const quatorze = calculerHistorique(serie([0, 100], [7, 90], [14, 95]));
check(
  "3 relevés sur 14 jours → encadré sans badge",
  quatorze !== null && quatorze.prixMin === 90 && quatorze.jourMin === j(7) && quatorze.premierJour === j(0) && quatorze.badgeJours === null
);

console.log("\nHistorique du prix — badge");
const trente5 = calculerHistorique(serie([0, 120], [10, 110], [20, 105], [35, 99]));
check("prix actuel le plus bas depuis le premier relevé, 35 jours → badge 35", trente5?.badgeJours === 35);
const strict = calculerHistorique(serie([0, 90], [5, 120], [40, 120], [75, 99]));
check("n compté depuis le dernier relevé strictement inférieur (jour 0 → 75 jours)", strict?.badgeJours === 75);
const recent = calculerHistorique(serie([0, 100], [30, 90], [50, 95]));
check("relevé inférieur il y a 20 jours → pas de badge", recent !== null && recent.badgeJours === null);
const egal = calculerHistorique(serie([0, 120], [10, 99], [45, 99]));
check("prix égal au minimum, aucun strictement inférieur → badge depuis le premier relevé (45)", egal?.badgeJours === 45);
const vingt9 = calculerHistorique(serie([0, 100], [1, 70], [30, 80]));
check("29 jours → pas de badge", vingt9 !== null && vingt9.badgeJours === null);
const trente = calculerHistorique(serie([0, 100], [1, 70], [31, 80]));
check("30 jours → badge 30", trente?.badgeJours === 30);
check("fiche expirée → jamais de badge", calculerHistorique(serie([0, 120], [10, 110], [35, 99]), false)?.badgeJours === null);

console.log("\nHistorique du prix — minimum");
const egalite = calculerHistorique(serie([0, 100], [3, 80], [9, 120], [12, 80], [16, 110]));
check("égalité du prix minimum → date la plus récente", egalite?.prixMin === 80 && egalite.jourMin === j(12));
const desordre = calculerHistorique([...serie([16, 110], [0, 100], [12, 80])]);
check("relevés non triés → même résultat", desordre?.premierJour === j(0) && desordre.jourMin === j(12));

console.log("\nHistorique du prix — formats");
check("formatJourMois : « 3 décembre » (jour sans zéro)", formatJourMois("2026-12-03") === "3 décembre");
check("formatJourMois : « 17 août »", formatJourMois("2027-08-17") === "17 août");
check("formatJourMois : « 1 janvier »", formatJourMois("2027-01-01") === "1 janvier");
check("joursEntre traverse les mois et l'année", joursEntre("2026-12-20", "2027-01-19") === 30);

console.log("\nEncadré — HTML serveur, textes validés");
const sansBadge = texte(
  renderToStaticMarkup(
    <EncadreHistoriquePrix historique={{ prixMin: 2079.9, jourMin: "2026-12-03", premierJour: "2026-12-01", badgeJours: null }} />
  )
);
check("titre « Historique du prix »", sansBadge.includes("Historique du prix"));
check(
  "ligne principale « Prix le plus bas relevé : 2 079,90 DH, le 3 décembre »",
  sansBadge.includes("Prix le plus bas relevé : 2 079,90 DH, le 3 décembre")
);
check("mention « Suivi depuis le 1 décembre »", sansBadge.includes("Suivi depuis le 1 décembre"));
check("sans badge → aucun « depuis … jours »", !/depuis \d+ jours/.test(sansBadge));
check(
  "aucun autre texte",
  sansBadge === "Historique du prixPrix le plus bas relevé : 2 079,90 DH, le 3 décembreSuivi depuis le 1 décembre"
);
const avecBadge = texte(
  renderToStaticMarkup(
    <EncadreHistoriquePrix historique={{ prixMin: 99, jourMin: "2027-01-07", premierJour: "2026-12-03", badgeJours: 35 }} />
  )
);
check("badge « Prix le plus bas depuis 35 jours »", avecBadge.includes("Prix le plus bas depuis 35 jours"));
check("prix entier sans décimales : « 99 DH, le 7 janvier »", avecBadge.includes("Prix le plus bas relevé : 99 DH, le 7 janvier"));

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
