// Dates de fin des promotions, lues sur la fiche déjà ouverte pour le stock (SRC-6). Pages réelles réduites au nécessaire.
import { readFileSync } from "node:fs";
import { dateAffichee, dateFinPrestashop, dateFinWoo, rapprocherDates } from "../_lib/dateFinFiche.mjs";
import { dateFinDolidol, lireDolidol, lireLeMobilier, lirePlaystore } from "../_lib/lecteursProduit.mjs";
import { promoTerminee, retirerPromosTerminees } from "@fidwastafid/ingestion/lib/promoTerminee.mjs";
import { evaluer, REGLES, verifierDeal } from "../_lib/verifierDisparus.mjs";
import { lireStockSurFiche } from "../scraper-src5.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const f = (nom) => readFileSync(new URL(`fixtures/src6/${nom}`, import.meta.url), "utf8");
const FICHE = f("lemobilier-fiche-date.html");
const NOEL = "2026-12-26";
const avecFin = (to) => FICHE.replace("2026-12-31 23:59:59", to);
const sansBandeau = (html) => html.replace(/<div class="lmpf">[\s\S]*?<\/div><\/div>/, "");

console.log("Champ `to` de PrestaShop");
check("23:59:59 : ce jour est le dernier valable", dateFinPrestashop("2026-12-31 23:59:59") === "2026-12-31");
check("00:00:00 : la veille est le dernier jour valable, année comprise", dateFinPrestashop("2027-01-01 00:00:00") === "2026-12-31");
check("0000-00-00 : aucune fin", dateFinPrestashop("0000-00-00 00:00:00") === null);
check("absent, vide, texte ou date impossible : inconnu, sans erreur", [undefined, null, "", "bientôt", "2026-02-31 00:00:00", 12].every((v) => dateFinPrestashop(v) === undefined));

console.log("Texte affiché");
check("« Jusqu’au 31 décembre à minuit »", dateAffichee("Jusqu’au 31 décembre à minuit", NOEL) === "2026-12-31");
check("sans année : la prochaine date ; le jour même compte", dateAffichee("Jusqu'au 5 janvier", NOEL) === "2027-01-05" && dateAffichee("Jusqu'au 26 décembre", NOEL) === NOEL);
check("« jusqu’à épuisement du stock » : aucune date", dateAffichee("jusqu’à épuisement du stock", NOEL) === null);

console.log("Le Mobilier : fiche réelle du 26/12/2026");
{
  const o = lireLeMobilier(FICHE, NOEL);
  check("prix, stock et date de fin, sans contradiction", o.prix === 1278 && o.barre === 1420 && o.disponible === true && o.dateFin === "2026-12-31" && !("ecartDate" in o));
  check("0000-00-00 : date nulle, même avec un bandeau", lireLeMobilier(avecFin("0000-00-00 00:00:00"), NOEL).dateFin === null);
  const muette = lireLeMobilier(FICHE.replace(/var product_specific_price[^\n]*/, ""), NOEL);
  check("champ absent : aucune date, l'offre reste lue", !("dateFin" in muette) && muette.prix === 1278);
  check("champ illisible : aucune date, sans erreur", !("dateFin" in lireLeMobilier(FICHE.replace('"to":', '"to"'), NOEL)));
  check("fiche sans bandeau : le champ suffit", lireLeMobilier(sansBandeau(FICHE), NOEL).dateFin === "2026-12-31");
  const tot = lireLeMobilier(avecFin("2027-01-15 23:59:59"), NOEL);
  check("texte plus proche que le champ : le texte, et c'est signalé", tot.dateFin === "2026-12-31" && tot.ecartDate === "champ 2027-01-15, texte 2026-12-31");
  const tard = lireLeMobilier(avecFin("2026-12-28 23:59:59"), NOEL);
  check("champ plus proche que le texte : le champ, et c'est signalé", tard.dateFin === "2026-12-28" && /champ 2026-12-28/.test(tard.ecartDate));
  const lendemain = rapprocherDates("2026-12-31", "Jusqu’au 31 décembre à minuit", "2027-01-01");
  check("lendemain de la fin : même jour affiché, aucune fausse contradiction", lendemain.dateFin === "2026-12-31" && !lendemain.ecart);
  check("bandeau resté à décembre sur une promotion prolongée : la nouvelle date", lireLeMobilier(avecFin("2027-01-31 23:59:59"), "2027-01-01").dateFin === "2027-01-31");
}

console.log("Playstore : champ réel, vide au 23/12/2026");
{
  const o = lirePlaystore(f("playstore-fiche-date.html"));
  check("0000-00-00 : date nulle", o.prix === 48 && o.dateFin === null);
  check("une date remplie serait lue", lirePlaystore(f("playstore-fiche-date.html").replace("to&quot;:&quot;0000-00-00 00:00:00", "to&quot;:&quot;2027-01-31 23:59:59")).dateFin === "2027-01-31");
  check("fiche sans données : aucune date", !("dateFin" in lirePlaystore(f("playstore-fiche.html"))));
}

console.log("Dolidol (SRC-8) : date absente du texte, présente dans les données de la fiche");
{
  const g = (nom) => readFileSync(new URL(`fixtures/src8/${nom}`, import.meta.url), "utf8");
  const simple = g("dolidol-date-simple.html");
  const dimensions = g("dolidol-date-dimensions.html");
  check("produit simple : 22:59:59 UTC est le 31 décembre au Maroc", dateFinDolidol(simple, NOEL).dateFin === "2026-12-31");
  check("produit à dimensions : date du prix soldé", dateFinDolidol(dimensions, NOEL).dateFin === "2026-12-31");
  check("31 décembre de l'année suivante : valeur automatique de WooCommerce, ignorée", !("dateFin" in dateFinDolidol(dimensions.replaceAll("2026-12-31", "2027-12-31"), NOEL)));
  check("fin en 2027 autre que la valeur automatique : lue", dateFinWoo({ jusquAu: "2027-01-31" }, NOEL) === "2027-01-31");
  check("aucune donnée ou date illisible : aucune date, sans erreur", !("dateFin" in dateFinDolidol("<html></html>", NOEL)) && dateFinWoo({ iso: "bientôt", jusquAu: "2026-02-31" }, NOEL) === undefined);
  const fiche = g("dolidol-fiche.html") + dimensions;
  const lien = "https://dolidol.ma/produit/matelas-kinedorsal-tonic/";
  check("la date accompagne la dimension retenue", lireDolidol(fiche, lien, "Maison").dateFin === "2026-12-31");
  const etat = { deals: [{ titre: "Matelas Kinedorsal Tonic", prix_promo: 3399, prix_normal: null, categorie: "Maison", rayon: null, lien, photo_url: null, date_fin: null, disponible: null, a_variantes: true }], releves: [], requetes: 1 };
  let lues = 0;
  await lireStockSurFiche("dolidol", etat, { lire: async () => (lues++, fiche), budget: { epuise: () => false }, journaliser: () => {} });
  check("et suit l'offre jusqu'au dépôt, une seule fiche ouverte", etat.deals[0]?.date_fin === "2026-12-31" && lues === 1);
  const api = JSON.stringify([{ prices: { price: "28900", regular_price: "46000", currency_minor_unit: 2 }, on_sale: true, is_in_stock: true }]);
  const o = REGLES.dolidol.lire({ api, html: simple, deal: { lien: "https://dolidol.ma/produit/oreiller-kinedorsal-prima/" } });
  check("vérification d'un produit simple : prix par l'API, date sur la page déjà ouverte", o.prix === 289 && o.barre === 460 && o.dateFin === "2026-12-31");
}

console.log("De la fiche au dépôt");
{
  const lien = "https://lemobilier.ma/tables-de-chevet-lemobilierma/5425-table.html";
  const collecte = async (html, prix = 1278) => {
    const journal = [];
    const etat = {
      deals: [{ titre: "Table de chevet MIRANDA", prix_promo: prix, prix_normal: 1420, categorie: "Maison", rayon: null, lien, photo_url: null, date_fin: null, disponible: null }],
      releves: [{ titre: "Table de chevet MIRANDA", prix, prixNormal: 1420, lien, dateFin: null }],
      requetes: 1,
    };
    let lues = 0;
    await lireStockSurFiche("lemobilier", etat, { lire: async () => (lues++, html), budget: { epuise: () => false }, journaliser: (l) => journal.push(l) });
    return { ...etat, lues, journal };
  };
  const c = await collecte(FICHE);
  check("la date suit l'offre et son relevé, une seule fiche ouverte", c.deals[0].date_fin === "2026-12-31" && c.releves[0].dateFin === "2026-12-31" && c.lues === 1);
  check("dernier jour : gardée ; lendemain : écartée, date de fin passée", retirerPromosTerminees(c, "2026-12-31").dealsEnCours.length === 1 && retirerPromosTerminees(c, "2027-01-01").dealsEnCours.length === 0 && retirerPromosTerminees(c, "2027-01-01").ignores === 1);
  check("aucune date : jamais terminée", !promoTerminee((await collecte(avecFin("0000-00-00 00:00:00"))).deals[0].date_fin, "2030-01-01"));
  const x = await collecte(avecFin("2020-01-05 23:59:59"));
  check("contradiction écrite au journal, avec le lien", x.journal.some((l) => l.includes("date de fin contradictoire") && l.includes(lien)));
}

console.log("Vérification quotidienne : la fiche déjà ouverte donne la nouvelle date");
{
  const deal = { id: "1", public_id: "p1", source: "lemobilier", lien: "https://lemobilier.ma/tables/5425-table.html", titre: "Table", prix: 1278, prix_promo: "1278", prix_normal: "1420", categorie: "Maison", statut: "publie", date_fin: "2026-12-31", age: 2.6 };
  let demandes = 0;
  const ouvrirUrl = async (url) => (demandes++, { code: 200, urlFinale: url, texte: avecFin("2099-01-31 23:59:59").replace("31 décembre", "31 janvier") });
  const v = await verifierDeal(deal, ouvrirUrl);
  check("prix inchangé : conservée, date lue, une seule demande", v.decision === "conserve" && v.offre.dateFin === "2099-01-31" && demandes === 1);
  const { verifications } = await evaluer({ candidats: [deal], actifs: new Map([["lemobilier", 1]]), temoins: new Map() }, { ouvrirUrl });
  check("lue avant ses trois jours : la date est gardée aussi", verifications[0].offre?.dateFin === "2099-01-31");
}

if (echecs > 0) {
  console.error(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log("\nDates de fin : tout est vert.");
