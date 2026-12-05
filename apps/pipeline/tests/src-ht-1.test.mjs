import { readFileSync } from "node:fs";
import { codeDepuisLien, lienProduit, parseArticles, SOUS_RAYONS, urlRayon } from "../scraper-biougnach.mjs";
import { estEpuise, indexerReleves } from "../_lib/disponibilite.mjs";
import { clesPlates, clesProduit, indexerPrixAilleurs, prixBarreGonfle } from "../_lib/prixBarreGonfle.mjs";
import { categorieOrigine, normaliserOrigine, CATEGORIES_ORIGINE } from "../_lib/categories-origine.mjs";
import { lireBiougnach } from "../_lib/lecteursProduit.mjs";
import { ABSENT_API, classerApi, REGLES, verifierDeal } from "../_lib/verifierDisparus.mjs";
import { SOURCES_CRON } from "../_lib/publicationAuto.mjs";
import { CATEGORIES } from "@fidwastafid/schemas";

/**
 * Lot SRC-HT-1 — offline, aucun réseau ni base (job CI "quality").
 * Scraper Biougnach sur des réponses réelles de l'API (fixtures du 03/12/2026),
 * règles « épuisé » et « prix barré gonflé » (les 6 cas Duga de l'audit
 * SRC-HT-0), expiration Biougnach, correspondances CLS-1.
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
const fixture = (nom) => readFileSync(new URL(`./fixtures/biougnach/${nom}`, import.meta.url), "utf8");

console.log("biougnach — lecture d'un sous-rayon (réponse réelle de l'API)");
const tv = JSON.parse(fixture("sous-rayon-tv.json")).data;
const r = parseArticles(tv);
const remise = r.deals.find((d) => d.sku === "IN-65KA1U");
check("article remisé en stock → deal, prix et prix barré de l'API", remise?.prix_promo === 3999 && remise?.prix_normal === 5799 && remise?.disponible === true);
check("lien : /shop/product/<base64 du code>, comme les liens du site", remise?.lien === `https://www.biougnach.ma/shop/product/${encodeURIComponent(encodeURIComponent(Buffer.from("IN-65KA1U").toString("base64")))}`);
check("marque et référence fabricant collectées", remise?.marque && remise?.sku === "IN-65KA1U");
check("catégorie par le sous-rayon : TV → High-Tech", remise?.categorie === "High-Tech");
const epuise = r.deals.find((d) => d.sku === "QA65S85FAEXMV");
check("article remisé à stock 0 → deal marqué épuisé (disponible: false)", epuise?.disponible === false);
check("article sans remise (oldPrice -1) → pas de deal, mais un relevé", !r.deals.some((d) => d.sku === "UA43J5202ASXMV") && r.releves.some((x) => x.sku === "UA43J5202ASXMV" && x.prixNormal === null));
check("relevés : tous les articles actifs lus, avec disponibilité", r.releves.length === tv.length && r.releves.every((x) => typeof x.disponible === "boolean"));
check("inactif → écarté", parseArticles([{ ...tv[0], isActiveItem: false }]).deals.length === 0);
check("remise non affichée par le site (isDiscount false) → pas de prix barré", parseArticles([{ ...tv[0], isDiscount: false }]).deals.length === 0);

console.log("biougnach — liens");
check("codeDepuisLien inverse lienProduit", codeDepuisLien(lienProduit("FRL3374B")) === "FRL3374B" && codeDepuisLien(lienProduit("CMW320SMW")) === "CMW320SMW");
check("lien de bannière du site relu (double encodage du =)", codeDepuisLien("https://www.biougnach.ma/shop/product/RlJMMzM3NEI%253D") === "FRL3374B");
check("page non produit → null", codeDepuisLien("https://www.biougnach.ma/") === null);
check("URL du sous-rayon : API FilterItemsAsync", urlRayon(21).includes("/Catalog/FilterItemsAsync/?") && urlRayon(21).includes("SubCategoryCode=21&"));

console.log("biougnach — expiration (SEO-2f, API produit)");
const produit = lireBiougnach(fixture("produit.json"));
check("fiche réelle : en stock, prix 18999, barré 29999", produit?.disponible === true && produit.prix === 18999 && produit.barre === 29999);
check("fiche absente ({item:null}) → illisible", lireBiougnach(fixture("produit-absent.json")) === null);
check("API : {item:null} → absent", classerApi(REGLES.biougnach, { code: 200, texte: fixture("produit-absent.json") }) === "absent");
check("API : fiche réelle → trouvé", classerApi(REGLES.biougnach, { code: 200, texte: fixture("produit.json") }) === "trouve");
check("API interrogée avec le code du lien", REGLES.biougnach.api(lienProduit("98UT90006LA")).endsWith("/Catalog/ProductItem/?ProductCode=98UT90006LA"));
{
  const lien = lienProduit("98UT90006LA");
  const ouvrir = (texteApi) => async (url) => ({ code: 200, urlFinale: url, texte: url === lien ? "<app-root></app-root>" : texteApi });
  const absent = await verifierDeal({ source: "biougnach", lien, prix: 18999, age: 5 }, ouvrir(fixture("produit-absent.json")));
  check("page 200 mais article absent de l'API → en attente des témoins", absent.decision === ABSENT_API);
  const present = await verifierDeal({ source: "biougnach", lien, prix: 18999, age: 5 }, ouvrir(fixture("produit.json")));
  check("article présent, même prix → conservé", present.decision === "conserve");
  const rupture = await verifierDeal(
    { source: "biougnach", lien, prix: 18999, age: 5 },
    ouvrir(JSON.stringify({ item: { ...JSON.parse(fixture("produit.json")).item, availableStock: 0 } }))
  );
  check("article à stock 0 → rupture (expiré)", rupture.decision === "rupture");
}
check("biougnach dans les sources du cron", SOURCES_CRON.includes("biougnach"));

console.log("règle « épuisé » (rupture_insertion)");
check("disponible: false → épuisé", estEpuise({ disponible: false }) === true);
check("disponible: true → inséré", estEpuise({ disponible: true }) === false);
check("sans donnée de disponibilité → comportement inchangé", estEpuise({ titre: "x" }) === false && estEpuise({ disponible: null }) === false);
const parLien = indexerReleves([{ lien: "https://ab-maroc.com/produit/a/", disponible: false, titre: "a", prix: 1 }]);
check("deal sans le champ, relevé du même lien épuisé → épuisé", estEpuise({ lien: "https://ab-maroc.com/produit/a/" }, parLien) === true);
check("le champ du deal prime sur le relevé", estEpuise({ lien: "https://ab-maroc.com/produit/a/", disponible: true }, parLien) === false);

console.log("règle « prix barré gonflé » — les 6 cas Duga de l'audit SRC-HT-0");
// Prix actuels relevés ailleurs le 03/12/2026 (Biougnach, UltraPC).
const ailleurs = [
  { id: 1, enseigne_id: 20, sku: "4RY26A", ean: null, titre: "IMPRIMANTE HP LASER NEVERSTOP 1200W", prix: 3590 },
  { id: 2, enseigne_id: 20, sku: "Z4B53A", ean: null, titre: "IMPRIMANTE HP 415 INK TANK COULEUR 3 EN 1 WIFI", prix: 999 },
  { id: 3, enseigne_id: 20, sku: "N4K99C", ean: null, titre: "IMPRIMANTE HP 202 JET D'ENCRE MOBILE COULEUR 3 EN 1 WIFI", prix: 1599 },
  { id: 4, enseigne_id: 21, sku: "8887910073070", ean: "8887910073070", titre: "Razer Ornata V3 TKL", prix: 549 },
  { id: 5, enseigne_id: 21, sku: "8887910060421", ean: "8887910060421", titre: "Razer BlackShark V2 X", prix: 549 },
  { id: 6, enseigne_id: 21, sku: "5099206020726", ean: "5099206020726", titre: "Logitech Keyboard K120 AZERTY", prix: 89 },
  { id: 7, enseigne_id: 21, sku: "4718017910040", ean: "4718017910040", titre: "ASUS ProArt PA278CV 27\" IPS 2K", prix: 3999 },
];
const duga = [
  { titre: "HP Imprimante Multifonction Laser Monochrome Neverstop 1200W (4RY26A)", sku: "4RY26A", prix: 3600, barre: 9919, ailleurs: 3590 },
  { titre: "HP Ink Tank 415 Imprimante multifonction à réservoirs rechargeables (Z4B53A)", sku: "Z4B53A", prix: 1908, barre: 2868, ailleurs: 999 },
  { titre: "Imprimante Jet d'encre Portable HP OfficeJet 202 (N4K99C)", sku: "N4K99C", prix: 3600, barre: 4560, ailleurs: 1599 },
  { titre: "Razer Ornata V3 Tenkeyless – Clavier Gamer (8887910073070)", sku: null, prix: 1049, barre: 1299, ailleurs: 549 },
  { titre: "RAZER Casque Gaming BlackShark V2 X – Quartz (8887910060421)", sku: null, prix: 659, barre: 1099, ailleurs: 549 },
  { titre: "Logitech K120 Clavier (920-002508)", sku: "5099206020726", prix: 89, barre: 195, ailleurs: 89 },
];
for (const d of duga) {
  const cles = clesPlates(clesProduit({ sku: d.sku, titre: d.titre }));
  const decision = prixBarreGonfle({ prixNormal: d.barre, cles }, indexerPrixAilleurs(ailleurs, cles));
  check(`${d.titre.slice(0, 40)}… : barré ${d.barre} > 2 × ${d.ailleurs} → prix_barre_gonfle`, decision?.prixAilleurs === d.ailleurs);
}
{
  const cles = clesPlates(clesProduit({ sku: "4718017910040", titre: "ASUS 27\" LED – ProArt PA278CV Moniteur 2,5K (4718017910040)" }));
  check("témoin : barré 4999 ≤ 2 × 3999 → accepté", prixBarreGonfle({ prixNormal: 4999, cles }, indexerPrixAilleurs(ailleurs, cles)) === null);
}
check("aucun prix ailleurs → accepté", prixBarreGonfle({ prixNormal: 9919, cles: ["ref:4RY26A"] }, new Map()) === null);
check("pile 2 × → accepté (strictement plus de 2 fois)", prixBarreGonfle({ prixNormal: 200, cles: ["ref:ABC1234"] }, new Map([["ref:ABC1234", { prix: 100, enseigneId: 2 }]])) === null);
check("clés : EAN du SKU, référence du SKU, EAN et référence entre parenthèses", (() => {
  const c = clesProduit({ sku: "5099206020726", titre: "Logitech K120 (920-002508) (5099206020726)" });
  return c.eans.includes("5099206020726") && c.refs.includes("920002508") === false && c.refs.length === 0;
})());
check("une référence mêle lettres et chiffres ; un mot seul n'en est pas une", clesProduit({ sku: "CLAVIER", titre: "Souris (Noir)" }).refs.length === 0 && clesProduit({ sku: "n4k-99c" }).refs[0] === "N4K99C");
check("EAN et référence ne se croisent jamais", clesPlates({ eans: ["0000000001234"], refs: ["AB12345"] }).every((k) => /^(ean|ref):/.test(k)));

console.log("CLS-1 — sous-rayons Biougnach vers les catégories existantes");
const table = CATEGORIES_ORIGINE.biougnach;
check("aucune catégorie nouvelle", Object.values(table).every((c) => CATEGORIES.includes(c)));
check("lave-vaisselle → Électroménager (pas Maison)", categorieOrigine("biougnach", ["LAVE-VAISSELLES"]) === "Électroménager");
check("GSM → High-Tech, consoles → Gaming", categorieOrigine("biougnach", ["GSM"]) === "High-Tech" && categorieOrigine("biougnach", ["CONSOL"]) === "Gaming");
// Libellés relevés le 05/12/2026 sur les 55 sous-rayons lus : tous connus de la table.
const LIBELLES = "ASPIRATEUR|BARBECCUE|BATTEUR|BLENDER & MOULINETTE|BOUILLOIR|CAFETIERE|CASQUE & ECOUTEUR|CENTRIFIGEUSE|CHARGEUR & ALIMENTATION|CHAUFFAGE|CHAUFFE-EAU|CLAVIER|CLIMATISEUR|COMBINE|CONGELATEUR|CONSOL|CUISEUR A VAPEUR|CUISINIERE|DEFROISSEUR|EXTRACTEUR|FER A REPASSER|FOUR|FRITEUSE|GSM|HACHOIR|HOTTE ASPIRANTE|IMPRIMANTE|LAVE-VAISSELLES|LISSEUR ET FER A CHEVEUX|MACHINE A LAVER|MICRO-ONDES|MINI FOUR|MINI HACHOIR|MIXEUR PLENGEANT|MOULIN|PANINI CROQUE CREPIERE|PC BUREAU|PC PORTABLE|PETRIN|PLAQUE DE CUISSON|POP CORN|PRESSE AGRUME|RASOIR & TENDEUSE|RECHAUD|REFRIGERATEUR|ROBOT|SECHE CHEVEUX|SECHE-LINGE|SMART WATCH|SOURIS|STOCKAGE|TABLETTE|TOASTER|TV|VENTILATEUR".split("|");
const inconnus = LIBELLES.filter((l) => !(normaliserOrigine(l) in table));
check(`les ${LIBELLES.length} sous-rayons relevés sont dans la table (0 % « Autre » par l'origine)`, inconnus.length === 0);
check("un libellé par sous-rayon lu", Object.keys(SOUS_RAYONS).length === LIBELLES.length);

console.log(`\n${pass} ok, ${fail} échec(s)`);
if (fail > 0) process.exit(1);
