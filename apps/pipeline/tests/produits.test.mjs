// Produits et relevés de prix (lot SEO-5a) : fonctions pures. Aucun réseau, aucune base.
import {
  alerteMediane,
  categorieProduit,
  eanValide,
  lienCanonique,
  mediane,
  normaliserMarque,
  preparerLot,
  qualiteReleve,
} from "../_lib/produits.mjs";
import { relevesReprise } from "../reprise-produits.mjs";
import { relevesVerification } from "../_lib/verifierDisparus.mjs";
import { lireUniversPara } from "../_lib/lecteursProduit.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

console.log("Lien canonique par source");
check("bringo : domaine en minuscules, sans www, sans paramètres, chemin gardé",
  lienCanonique("bringo-casablanca", "https://WWW.Bringo.ma/fr_MA/magasin/products/blender-1/2118?utm_source=x#avis") ===
    "https://bringo.ma/fr_MA/magasin/products/blender-1/2118");
check("carrefour.ma : ?produit= conservé", lienCanonique("carrefour", "https://www.carrefour.ma/produit/?produit=four-lucky&utm_campaign=y") === "https://carrefour.ma/produit/?produit=four-lucky");
check("carrefour.ma : ancien format ramené au nouveau", lienCanonique("carrefour", "https://carrefour.ma/produits/four-lucky/") === "https://carrefour.ma/produit/?produit=four-lucky");
check("kiabi : variante retirée", lienCanonique("kiabi", "https://kiabi.ma/products/robe-1?variant=42") === "https://kiabi.ma/products/robe-1");
check("WooCommerce : sans slash final", lienCanonique("ab-maroc", "https://ab-maroc.com/produit/tuyau/") === "https://ab-maroc.com/produit/tuyau");
check("http → https", lienCanonique("universparadiscount", "http://universparadiscount.ma/c/1-x.html") === "https://universparadiscount.ma/c/1-x.html");
check("sans lien ou lien invalide → null", lienCanonique("inwi", null) === null && lienCanonique("kiabi", "pas une url") === null && lienCanonique("kiabi", "ftp://kiabi.ma/x") === null);

console.log("EAN, SKU, marque");
check("EAN-13 valide", eanValide("3600523951369") === "3600523951369");
check("EAN-8 valide", eanValide("96385074") === "96385074");
check("UPC-A (12) valide", eanValide("036000291452") === "036000291452");
check("somme de contrôle fausse → null", eanValide("3600523951368") === null);
check("longueur ou caractères invalides → null", eanValide("12345") === null && eanValide("36005239513A9") === null && eanValide("") === null && eanValide(null) === null);
check("EAN numérique (nombre) accepté", eanValide(96385074) === "96385074");
check("marque : espaces et casse", normaliserMarque("  LA   ROCHE-POSAY ") === "La Roche-Posay" && normaliserMarque("l'oréal") === "L'Oréal");
check("marque vide → null", normaliserMarque("  ") === null && normaliserMarque(null) === null);

console.log("Qualité à l'écriture");
check("prix nul, négatif ou non numérique → rejeté",
  ["0", -3, "abc", null].every((prix) => qualiteReleve({ prix, prixBarre: null }).etat === "rejete"));
{
  const k = qualiteReleve({ prix: 190, prixBarre: 160 });
  check("Kiabi 190 barré à 160 → relevé 190, prix barré vide, non suspect, compté à part",
    k.etat === "ok" && k.prix === 190 && k.prixBarre === null && k.barreIncoherent === true);
  const c = qualiteReleve({ prix: 45, prixBarre: 34.95 });
  check("Carrefour 45 barré à 34,95 → relevé 45, prix barré vide", c.etat === "ok" && c.prix === 45 && c.prixBarre === null && c.barreIncoherent === true);
  check("prix barré cohérent → gardé, non signalé", qualiteReleve({ prix: 90, prixBarre: 150 }).prixBarre === 150 && qualiteReleve({ prix: 90, prixBarre: 150 }).barreIncoherent === false);
}
check("prix barré égal au prix → admis", qualiteReleve({ prix: 100, prixBarre: 100 }).etat === "ok");
check("facteur 5 pile → admis", qualiteReleve({ prix: 500, prixBarre: null }, 100).etat === "ok");
check("facteur supérieur à 5 → suspect (hausse)", qualiteReleve({ prix: 501, prixBarre: null }, 100).etat === "suspect");
check("facteur supérieur à 5 → suspect (baisse)", qualiteReleve({ prix: 19, prixBarre: null }, 100).etat === "suspect");
check("sans relevé précédent → admis", qualiteReleve({ prix: 19, prixBarre: null }, null).etat === "ok");
check("prix texte « 12,50 » lu", qualiteReleve({ prix: "12,50", prixBarre: "20" }).prix === 12.5);
check("médiane", mediane([3, 1, 2]) === 2 && mediane([1, 2, 3, 10]) === 2.5 && mediane([]) === null);
check("médiane +60 % → alerte", alerteMediane("kiabi", 160, 100)?.includes("scraper probablement cassé") === true);
check("médiane −60 % → alerte", alerteMediane("kiabi", 40, 100) !== null);
check("médiane +50 % pile → pas d'alerte", alerteMediane("kiabi", 150, 100) === null);
check("premier run (aucune médiane précédente) → pas d'alerte", alerteMediane("kiabi", 150, null) === null);

console.log("Catégorie du produit");
check("catégorie des règles CLS-1 gardée", categorieProduit({ titre: "Blender Taurus", origine: "petit-electromenager", categorie: "Électroménager" }) === "Électroménager");
check("produit exclu → « exclu »", categorieProduit({ titre: "Vin rouge 75 cl", origine: null, categorie: "Alimentaire" }) === "exclu");
check("exclu par l'origine", categorieProduit({ titre: "Produit", origine: "Bières", categorie: "Alimentaire" }) === "exclu");

console.log("Lot d'un run");
{
  const lot = preparerLot("kiabi", [
    { titre: "Robe", prix: 100, lien: "https://kiabi.ma/products/robe?variant=1", ean: "3600523951369", sku: " K-1 ", marque: "KIABI", categorie: "Mode", principal: true },
    { titre: "Robe", prix: 120, lien: "https://kiabi.ma/products/robe?variant=2", principal: false },
    { titre: "Robe", prix: 90, lien: "https://kiabi.ma/products/robe", categorie: "Mode" },
    { titre: "Forfait", prix: 99, lien: null },
  ], { jour: "2026-12-03" });
  check("variante secondaire ignorée, sans identité comptée", lot.bilan.lus === 3 && lot.bilan.sansIdentite === 1);
  check("deux relevés le même jour → une ligne, le dernier prix", lot.releves.length === 1 && lot.releves[0].prix === 90);
  check("identifiants gardés d'un relevé à l'autre", lot.produits.length === 1 && lot.produits[0].ean === "3600523951369" && lot.produits[0].sku === "K-1" && lot.produits[0].marque === "Kiabi");
  check("liens bruts gardés pour rattacher les deals", lot.liens.length === 2);
  const exclu = preparerLot("carrefour", [{ titre: "Seau à champagne", prix: 99, lien: "https://carrefour.ma/produit/?produit=seau", categorie: "Maison" }]);
  check("produit exclu enregistré « exclu »", exclu.produits[0].categorie === "exclu");
  const verif = preparerLot("kiabi", [{ titre: "Robe", prix: 90, lien: "https://kiabi.ma/products/robe" }]);
  check("relevé sans catégorie (vérification) : catégorie inchangée", verif.produits[0].categorie === null);
  const sku = preparerLot("ab-maroc", [{ titre: "Tuyau", prix: 10, sku: "AB-77" }]);
  check("sans lien, identité par le SKU", sku.produits[0].cle === "sku:AB-77" && sku.releves.length === 1);
}

console.log("Reprise et vérification");
{
  const deals = [
    { public_id: "a", titre: "Robe", lien: "https://kiabi.ma/products/robe", rayon: null, categorie: "Mode", prix: 90, prix_normal: 150, vu_le: "2026-12-02T05:10:00Z", created_at: "2026-11-01T00:00:00Z" },
    { public_id: "b", titre: "Jupe", lien: "https://kiabi.ma/products/jupe", rayon: null, categorie: "Mode", prix: 40, prix_normal: 80, vu_le: null, created_at: "2026-11-01T00:00:00Z" },
  ];
  const r = relevesReprise(deals, [{ public_id: "a", instant: "2026-11-20T05:00:00Z", prix: "95.00", prix_normal: null }, { public_id: "z", instant: "2026-11-20T05:00:00Z", prix: "1" }]);
  check("journal → relevé au jour de l'événement", r.some((x) => x.type === "journal" && x.jour === "2026-11-20" && x.prix === "95.00"));
  check("vu_le → relevé au jour du dernier passage, prix actuel", r.some((x) => x.type === "vu_le" && x.jour === "2026-12-02" && x.prix === 90));
  check("deal jamais revu → produit seul, sans relevé", r.some((x) => x.type === "produit" && x.sansReleve));
  check("événement d'un autre deal ignoré", r.filter((x) => x.type === "journal").length === 1);
  check("ordre chronologique", r.every((x, i) => i === 0 || new Date(r[i - 1].releveLe) <= new Date(x.releveLe)));
  const v = relevesVerification([
    { deal: { source: "kiabi", enseigne_id: "7", titre: "Robe", lien: "https://kiabi.ma/products/robe" }, offre: { disponible: false, prix: 90, barre: null } },
    { deal: { source: "kiabi", enseigne_id: "7", titre: "Jupe", lien: "https://kiabi.ma/products/jupe" }, offre: null },
  ]);
  check("vérification : offre lue → relevé (rupture comprise), sans offre → rien",
    v.get("kiabi").releves.length === 1 && v.get("kiabi").releves[0].disponible === false && v.get("kiabi").enseigneId === 7);
  const html = `<div data-product="{&quot;price_amount&quot;:12.5,&quot;availability&quot;:&quot;available&quot;,&quot;available_for_order&quot;:&quot;1&quot;,&quot;quantity&quot;:3,&quot;has_discount&quot;:false,&quot;ean13&quot;:&quot;3600523951369&quot;,&quot;reference&quot;:&quot;UP-1&quot;}"></div>`;
  const o = lireUniversPara(html);
  check("Univers Para : EAN et référence de la fiche lue", o.ean === "3600523951369" && o.sku === "UP-1");
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
