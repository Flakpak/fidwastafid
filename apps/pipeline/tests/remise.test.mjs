import {
  CATEGORIES_BAISSE_REELLE,
  evaluerRemise,
  MOTIFS_REMISE,
  pourcentageRemise,
  SEUIL_REMISE_MIN_PCT,
} from "../remise.mjs";
import { deciderOffre } from "../_lib/verifierDisparus.mjs";
import { deciderLigneActive } from "../_lib/ficheProduit.mjs";

/**
 * Tests unitaires — offline, aucun réseau ni base (job CI "quality").
 * Règle de remise UNIQUE (quarante-quatrième amendement, lot SEUIL-1) :
 * insertion, publication automatique et maintien à l'expiration.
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
const retenu = (prix, barre, categorie) => evaluerRemise(prix, barre, categorie).retenu;
const motif = (prix, barre, categorie) => evaluerRemise(prix, barre, categorie).motif;

console.log("pourcentageRemise — calcul (information)");
{
  check("100 → 50 vaut 50 %", pourcentageRemise(50, 100) === 50);
  check("750 → 630 vaut 16 %", Math.abs(pourcentageRemise(630, 750) - 16) < 0.001);
  check("prix normal null → null, jamais 0", pourcentageRemise(50, null) === null);
  check("prix normal 0 → null", pourcentageRemise(50, 0) === null);
}

console.log("\nCas du lot SEUIL-1 (phase 4.1)");
{
  check("iPhone 10 000 au lieu de 10 500, High-Tech → retenu", retenu(10000, 10500, "High-Tech"));
  check("même produit en Mode → écarté remise_insuffisante", motif(10000, 10500, "Mode") === "remise_insuffisante");
  check("frigo 8 000 au lieu de 8 240, Électroménager → retenu", retenu(8000, 8240, "Électroménager"));
  check("câble 49 au lieu de 50, High-Tech → écarté", motif(49, 50, "High-Tech") === "remise_insuffisante");
  check("20 au lieu de 40, Alimentaire → retenu (50 %)", retenu(20, 40, "Alimentaire"));
  check("900 au lieu de 1 000, Maison → retenu (10 %, 100 DH)", retenu(900, 1000, "Maison"));
  check("90 au lieu de 100, Maison → écarté", motif(90, 100, "Maison") === "remise_insuffisante");
  check("remise de 85 % → écarté remise_excessive", motif(15, 100, "Maison") === "remise_excessive");
  check("remise de 85 % en High-Tech, 850 DH → écarté remise_excessive", motif(150, 1000, "High-Tech") === "remise_excessive");
}

console.log("\nBornes incluses, sans arrondi flottant");
{
  check(`exactement ${SEUIL_REMISE_MIN_PCT} % → retenu, quelles que soient les décimales`,
    [[70, 100], [35, 50], [21, 30], [140, 200], [7, 10], [630, 900], [0.7, 1]].every(([p, b]) => retenu(p, b, "Mode")));
  check("29,99 % sans économie suffisante → écarté", motif(70.01, 100, "Mode") === "remise_insuffisante");
  check("exactement 80 % → retenu", retenu(20, 100, "Mode"));
  check("80,01 % → remise_excessive", motif(19.99, 100, "Mode") === "remise_excessive");
  check("10 % et 50 DH pile → retenu", retenu(450, 500, "Beauté"));
  check("10 % et 49,99 DH → écarté", motif(449.91, 499.9, "Beauté") === "remise_insuffisante");
  check("9,99 % et 999 DH hors High-Tech/Électroménager → écarté", motif(9001, 10000, "Maison") === "remise_insuffisante");
  check("High-Tech, 100 DH pile → retenu", retenu(9900, 10000, "High-Tech"));
  check("High-Tech, 99,99 DH → écarté", motif(9900.01, 10000, "High-Tech") === "remise_insuffisante");
  check("catégories de la baisse réelle : High-Tech et Électroménager", CATEGORIES_BAISSE_REELLE.join() === "High-Tech,Électroménager");
}

console.log("\nPrix barré absent ou non baissé");
{
  check("prix barré absent → prix_barre_absent (l'appelant décide)", motif(50, null, "High-Tech") === MOTIFS_REMISE.barreAbsent);
  check("prix barré nul → prix_barre_absent", motif(50, 0, "Mode") === MOTIFS_REMISE.barreAbsent);
  check("prix barré illisible → prix_barre_absent", motif(50, "abc", "Mode") === MOTIFS_REMISE.barreAbsent);
  check("prix barré égal au prix, High-Tech → écarté (pas de baisse réelle)", motif(500, 500, "High-Tech") === "remise_insuffisante");
  check("prix barré inférieur au prix → écarté", motif(600, 500, "Électroménager") === "remise_insuffisante");
  check("économie et remise rendues", (() => {
    const r = evaluerRemise(10000, 10500, "High-Tech");
    return r.economie === 500 && Math.abs(r.remise - 4.7619) < 0.001;
  })());
}

console.log("\nMaintien à l'expiration (SEO-2f, vérification des deals publiés)");
{
  // Deal publié en High-Tech à 8 % : prix changé, nouvelle offre lue sur la page.
  const offre = (prix, barre) => ({ disponible: true, prix, barre });
  check("8 % en High-Tech, 150 DH d'économie → maintenu (prix mis à jour)",
    deciderOffre({ prix: 1900, categorie: "High-Tech", offre: offre(1725, 1875) }) === "prix_mis_a_jour");
  check("même deal tombé à 60 DH d'économie → expiré (promo terminée)",
    deciderOffre({ prix: 1900, categorie: "High-Tech", offre: offre(1815, 1875) }) === "promo_terminee");
  check("même offre à 150 DH en Mode → expiré (catégorie du deal)",
    deciderOffre({ prix: 1900, categorie: "Mode", offre: offre(1725, 1875) }) === "promo_terminee");
  // Même règle à la réconciliation du pipeline (fiche publiée revue à un autre prix).
  const ligne = { statut: "publie", soumis: false, prix_promo: 1900, categorie: "High-Tech", created_at: "2026-12-01" };
  check("fiche publiée High-Tech, 150 DH → mise à jour",
    deciderLigneActive([ligne], { prix: 1725, prixNormal: 1875 }).action === "maj");
  check("fiche publiée High-Tech, 60 DH → expirée",
    deciderLigneActive([ligne], { prix: 1815, prixNormal: 1875 }).action === "expirer");
}

console.log(`\n${pass} ok, ${fail} échec(s)`);
if (fail > 0) process.exit(1);
