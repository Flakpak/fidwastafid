import { lireBringo, lireCarrefour, lireKiabi, lireUniversPara, lireWoo, memePrix, SOURCES_SANS_EXTRACTION } from "../_lib/lecteursProduit.mjs";
import {
  ABSENT_API,
  classerApi,
  classerLien,
  creerOuvreur,
  deciderOffre,
  delaiRetryAfter,
  depasseGardeFou,
  envoyerAlerte,
  evaluer,
  messageAlerte,
  MOTIFS,
  ouvrir,
  plafonner,
  PLAFOND_VERIFICATIONS,
  REGLES,
  selectionner,
  temoinsKo,
  tirer,
  verifierDeal,
  visiter,
} from "../_lib/verifierDisparus.mjs";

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

const URLS = {
  "bringo-casablanca": "https://www.bringo.ma/fr_MA/magasin/products/blender-tefal/21187359",
  kiabi: "https://kiabi.ma/products/robe-1",
  carrefour: "https://carrefour.ma/produit/?produit=four-lucky",
  "ab-maroc": "https://ab-maroc.com/produit/tuyau-3-4%e2%80%b3/",
  aswakassalam: "https://aswakassalam.com/produit/fer-taurus/",
  universparadiscount: "https://universparadiscount.ma/coffrets/30298-elseve-routine.html",
  biougnach: "https://www.biougnach.ma/shop/product/OThVVDkwMDA2TEE%253D",
  // Lot SRC-5 (52ᵉ amendement)
  guzelhome: "https://guzelhome.ma/products/canape-d-angle-leonardo",
  monjouet: "https://monjouet.ma/products/mini-camion-de-chantier",
  vincicosmetique: "https://vincicosmetique.ma/products/mask-garlic-oignon-ail-500ml",
  mobilia: "https://mobilia.ma/products/salon-en-u-200-x-400-x-250-cm",
  "ambiance-design": "https://ambiance-design.ma/salon-dangle-velora/",
  lematelas: "https://lematelas.com/produit/matelas/matelas-merinos-alphonse/",
  diamantine: "https://diamantine.com/fr/gandoura/869-12349-djellaba-maroc-gandoura-sultana-22-classic-uni.html",
  "yves-rocher": "https://www.yves-rocher.ma/eco_recharge_bain_douche_noix_de_coco",
  excellence: "https://excellence.ma/maroquinerie/4346-6082-bandouliere-excellence-cuir-veritable-italie-bleu.html",
  electrobousfiha: "https://electrobousfiha.com/friteuse-airfryer-/9250-air-fry-taurus-digital-65l-nova-6.html",
  // Lot SRC-6 (65ᵉ amendement)
  decathlon: "https://www.decathlon.ma/p/330591-168621-t-shirt-running-manches-longues.html",
  istyle: "https://istyle.ma/products/macbook-air-13-pouces-mdhj4fn-a",
  playstore: "https://playstore.ma/fr/accessoire-telephone/selfie-baton-xiaomi",
  lemobilier: "https://lemobilier.ma/buffets-rangements/5448-buffet-lumio-chene-creme-180-cm.html",
  mojaa: "https://ma.mojaa.com/products/386713-17",
  delonghi: "https://www.delonghi.ma/products/delonghi-dedica-machine-a-expresso-rouge-ec685-r",
  puma: "https://ma.puma.com/vetements/494-pantalon-de-survetement-taille-basse-t7-femme.html",
  dolidol: "https://dolidol.ma/produit/matelas-kinedorsal-tonic/?attribute_pa_dimensions=190-x-140-cm",
  "king-jouet": "https://king-jouet.ma/categories/univers-bebe/transport-et-securite/poussettes/poussette-compacte-premium-gris-mon-bebe/",
  gobebe: "https://gobebe.ma/chaise-haute-bebe-avec-balancelle-u06-kidilo/",
  skechers: "https://skechers.ma/produit/arch-fit-2-0-big-league/",
};
const c = (reponse, { source = "kiabi", url = URLS[source] } = {}) =>
  classerLien({ source, url, reponse: { urlFinale: url, ...reponse } });

console.log("deals disparus — classement du lien");
check("200 → page", c({ code: 200 }) === "page");
check("404 → disparu", c({ code: 404 }) === "disparu_enseigne");
check("410 → disparu", c({ code: 410 }) === "disparu_enseigne");
for (const code of [403, 429, 500, 503]) check(`${code} → inconclusif`, c({ code }) === "inconclusif");
check("délai dépassé → inconclusif", c({ erreur: "délai dépassé" }) === "inconclusif");
check("redirection vers un autre site → inconclusif", c({ code: 200, urlFinale: "https://login.exemple.ma/" }) === "inconclusif");
check("inconclusif à 21 jours → conservé tel quel", plafonner("inconclusif", 21) === "inconclusif");
check("inconclusif à 21,1 jours → non_revu_21j", plafonner("inconclusif", 21.1) === "non_revu_21j");
check("offre confirmée à 30 jours → conservée", plafonner("conserve", 30) === "conserve");

console.log("deals disparus — décision sur l'offre");
const o = (offre, prix = 100) => deciderOffre({ prix, offre });
check("en stock, même prix → conservé", o({ disponible: true, prix: 100, barre: 200 }) === "conserve");
check("rupture → rupture, même sans prix", o({ disponible: false, prix: null, barre: null }) === "rupture");
check("1 % d'écart → même prix", o({ disponible: true, prix: 101, barre: 200 }) === "conserve" && memePrix(99, 100));
check("1,1 % d'écart → prix différent", o({ disponible: true, prix: 101.1, barre: 200 }) === "prix_mis_a_jour");
check("prix différent, prix barré, remise conforme → mis à jour", o({ disponible: true, prix: 120, barre: 200 }) === "prix_mis_a_jour");
check("prix différent sans prix barré → promo terminée", o({ disponible: true, prix: 200, barre: null }) === "promo_terminee");
check("prix barré égal au prix → promo terminée", o({ disponible: true, prix: 200, barre: 200 }) === "promo_terminee");
// Règle unique (quarante-quatrième amendement) : 30 %, ou 10 % et 50 DH, ou baisse réelle de 100 DH
// en High-Tech/Électroménager ; 80 % au plus.
check("remise de 30 % pile après changement → mis à jour", o({ disponible: true, prix: 140, barre: 200 }) === "prix_mis_a_jour");
check("remise de 20 % et 40 DH après changement → promo terminée", o({ disponible: true, prix: 160, barre: 200 }) === "promo_terminee");
check("remise de 10 % et 50 DH après changement → mis à jour", o({ disponible: true, prix: 450, barre: 500 }, 400) === "prix_mis_a_jour");
check("remise de 80 % pile → mis à jour", o({ disponible: true, prix: 40, barre: 200 }) === "prix_mis_a_jour");
check("remise de 81 % → promo terminée", o({ disponible: true, prix: 38, barre: 200 }) === "promo_terminee");
check("offre illisible → inconclusif", o(null) === "inconclusif");
check("prix absent → inconclusif", o({ disponible: true, prix: null, barre: null }) === "inconclusif");
check("prix nul → inconclusif", o({ disponible: true, prix: 0, barre: null }) === "inconclusif");
check("prix barré inférieur au prix → inconclusif", o({ disponible: true, prix: 120, barre: 110 }) === "inconclusif");
check("prix différent, prix barré inconnu → inconclusif", o({ disponible: true, prix: 120, barre: undefined }) === "inconclusif");
check("même prix, prix barré inconnu → conservé", o({ disponible: true, prix: 100, barre: undefined }) === "conserve");

console.log("deals disparus — lecteurs par source");
const egal = (a, b2) => JSON.stringify(a) === JSON.stringify(b2);
const woo = (o2) => JSON.stringify([{ prices: { price: "9900", regular_price: "19900", currency_minor_unit: 2 }, on_sale: true, is_in_stock: true, ...o2 }]);
check("Woo : promo en cours", egal(lireWoo(woo({}), ""), { disponible: true, prix: 99, barre: 199 }));
check("Woo : promo finie → pas de prix barré", lireWoo(woo({ on_sale: false }), "").barre === null);
check("Woo : rupture", lireWoo(woo({ is_in_stock: false }), "").disponible === false);
const ld = (dispo) => `<script type="application/ld+json">{"@type":"Product","offers":[{"price":"279.00","availability":"https://schema.org/${dispo}"}]}</script>`;
check("Woo : masqué par l'API → données structurées", egal(lireWoo("[]", ld("OutOfStock")), { disponible: false, prix: 279 }));
check("Woo : ni API ni données structurées → illisible", lireWoo("[]", "<html></html>") === null);
const kiabi = (...variants) => JSON.stringify({ variants });
check("Kiabi : centimes, prix barré", egal(lireKiabi(kiabi({ available: true, price: 8500, compare_at_price: 17500 }), 85), { disponible: true, prix: 85, barre: 175 }));
check("Kiabi : une taille porte encore notre prix", lireKiabi(kiabi({ available: true, price: 5000, compare_at_price: 17500 }, { available: true, price: 8500, compare_at_price: 17500 }), 85).prix === 85);
check("Kiabi : toutes les tailles épuisées → rupture", lireKiabi(kiabi({ available: false, price: 8500 }), 85).disponible === false);
check("Kiabi : compare_at_price égal au prix → pas de prix barré", lireKiabi(kiabi({ available: true, price: 17500, compare_at_price: 17500 }), 85).barre === null);
check("Kiabi : page HTML au lieu du JSON → illisible", lireKiabi("<!DOCTYPE html>", 85) === null);
check("Carrefour : en stock", egal(lireCarrefour('{"slug":"x","price":699,"crossedPrice":1399,"status":"in_stock","isActive":true}'), { disponible: true, prix: 699, barre: 1399 }));
check("Carrefour : rupture", lireCarrefour('{"slug":"x","price":699,"status":"out_of_stock"}').disponible === false);
const upd = (o2) => `<div data-product="${JSON.stringify({ price_amount: 98.01, price_without_reduction: 148.5, has_discount: true, quantity: 6, available_for_order: "1", availability: "available", ...o2 }).replace(/"/g, "&quot;")}"></div>`;
check("Univers Para : promo en cours", egal(lireUniversPara(upd({})), { disponible: true, prix: 98.01, barre: 148.5, ean: null, sku: null }));
check("Univers Para : quantité 0 → rupture", lireUniversPara(upd({ quantity: 0 })).disponible === false);
check("Univers Para : sans remise → pas de prix barré", lireUniversPara(upd({ has_discount: false })).barre === null);
check("Univers Para : page sans data-product → illisible", lireUniversPara("<html></html>") === null);

console.log("deals disparus — vérification complète d'un deal");
const reponses = (table) => async (url) => table[url] ?? { code: 500, urlFinale: url };
const v = (d2, table) => verifierDeal({ source: "kiabi", lien: URLS.kiabi, prix: 85, age: 5, ...d2 }, reponses(table));
const page = { code: 200, urlFinale: URLS.kiabi, texte: "" };
check("page 200 + offre identique → conservé", (await v({}, { [URLS.kiabi]: page, [`${URLS.kiabi}.js`]: { code: 200, texte: kiabi({ available: true, price: 8500 }) } })).decision === "conserve");
check("page 200 + API en 429 → inconclusif", (await v({}, { [URLS.kiabi]: page, [`${URLS.kiabi}.js`]: { code: 429 } })).decision === "inconclusif");
check("page 200 + API illisible à 22 jours → non_revu_21j", (await v({ age: 22 }, { [URLS.kiabi]: page, [`${URLS.kiabi}.js`]: { code: 200, texte: "<html>" } })).decision === "non_revu_21j");
const bringo = { source: "bringo-casablanca", lien: URLS["bringo-casablanca"] };
const pageBringo = { [bringo.lien]: { code: 200, urlFinale: bringo.lien, texte: "" } };
// Aucune source réelle sans extraction : la règle est testée sur une liste FACTICE.
const SANS = new Set(["bringo-casablanca"]);
const vs = (d2, table) => verifierDeal({ prix: 85, age: 5, ...bringo, ...d2 }, reponses(table), SANS);
check("liste des sources sans extraction : vide", SOURCES_SANS_EXTRACTION.size === 0);
check("source sans extraction : 7 jours → conservé", (await vs({ age: 7 }, pageBringo)).decision === "conserve");
check("source sans extraction : 7,1 jours → non_revu_7j", (await vs({ age: 7.1 }, pageBringo)).decision === "non_revu_7j");
check("source sans extraction : 404 → disparu", (await vs({}, { [bringo.lien]: { code: 404, urlFinale: bringo.lien } })).decision === "disparu_enseigne");
check("source sans extraction : 429 à 10 jours → inconclusif", (await vs({ age: 10 }, { [bringo.lien]: { code: 429 } })).decision === "inconclusif");
check("source sans extraction, conservé sans offre lue : vu_le ne sera pas touché", (await vs({ age: 7 }, pageBringo)).offre === null);

console.log("deals disparus — Bringo, bloc principal");
const SIMILAIRE = '<div class="similaires"><div class="bringo-product-price">85,00 MAD</div></div>';
const bringoHtml = (bloc) => `<div class="row"><div class="col"><h1 id="sylius-product-name">Verre</h1>${bloc}</div></div>${SIMILAIRE}`;
check("en stock, prix barré", egal(lireBringo(bringoHtml('<div class="product-price-discount">34,90 MAD</div><div class="product-price">\n 20,00 MAD </div>')), { disponible: true, prix: 20, barre: 34.9 }));
check("en stock, sans prix barré", egal(lireBringo(bringoHtml('<div class="product-price">20,00 MAD</div>')), { disponible: true, prix: 20, barre: null }));
check("séparateur de milliers", lireBringo(bringoHtml('<div class="product-price">1.399,00 MAD</div>')).prix === 1399);
check("rupture", lireBringo(bringoHtml('<div id="sylius-product-out-of-stock">Rupture de stock</div>')).disponible === false);
check("bloc principal absent → illisible", lireBringo(SIMILAIRE) === null);
check(".bringo-product-price seul → jamais lu comme prix", lireBringo(bringoHtml("")) === null);
check(".bringo-product-price dans le bloc → jamais lu", lireBringo(bringoHtml('<div class="bringo-product-price">85,00 MAD</div>')) === null);
check("prix illisible → prix null", lireBringo(bringoHtml('<div class="product-price">Prix sur demande</div>')).prix === null);
check("prix barré illisible → illisible", lireBringo(bringoHtml('<div class="product-price">20,00 MAD</div><div class="product-price-discount">?</div>')) === null);
check("deux prix dans le bloc → illisible", lireBringo(bringoHtml('<div class="product-price">20,00 MAD</div><div class="product-price">30,00 MAD</div>')) === null);
const vb = async (bloc, d2 = {}) => (await v({ ...bringo, ...d2 }, { [bringo.lien]: { code: 200, urlFinale: bringo.lien, texte: bloc } })).decision;
check("Bringo en stock au même prix à 8 jours → conservé", (await vb(bringoHtml('<div class="product-price">85,00 MAD</div>'), { age: 8 })) === "conserve");
check("Bringo en rupture → rupture", (await vb(bringoHtml('<div id="sylius-product-out-of-stock"></div>'))) === "rupture");
check("Bringo sans bloc principal → inconclusif", (await vb(SIMILAIRE)) === "inconclusif");
check("Bringo, prix illisible → inconclusif", (await vb(bringoHtml('<div class="product-price">?</div>'))) === "inconclusif");

const CATEGORIES = {
  "bringo-casablanca": "https://www.bringo.ma/fr_MA/magasin/categories/maison",
  kiabi: "https://kiabi.ma/collections/robes",
  carrefour: "https://carrefour.ma/categories/maison",
  "ab-maroc": "https://ab-maroc.com/categorie-produit/jardin/",
  aswakassalam: "https://aswakassalam.com/categorie-produit/maison/",
  universparadiscount: "https://universparadiscount.ma/910-coffrets",
  biougnach: "https://www.biougnach.ma/shop/category/MjE%253D",
  guzelhome: "https://guzelhome.ma/collections/promo",
  monjouet: "https://monjouet.ma/collections/crazy-deals",
  vincicosmetique: "https://vincicosmetique.ma/collections/all",
  mobilia: "https://mobilia.ma/collections/soldes",
  "ambiance-design": "https://ambiance-design.ma/categorie-produit/salons/",
  lematelas: "https://lematelas.com/categorie/matelas/",
  diamantine: "https://diamantine.com/fr/gandoura",
  "yves-rocher": "https://www.yves-rocher.ma/c/corps-et-douche",
  excellence: "https://excellence.ma/promotions",
  electrobousfiha: "https://electrobousfiha.com/promotions",
  decathlon: "https://www.decathlon.ma/5080-promotions",
  istyle: "https://istyle.ma/collections/mac",
  playstore: "https://playstore.ma/fr/accessoire-telephone",
  lemobilier: "https://lemobilier.ma/399-promotions",
  mojaa: "https://ma.mojaa.com/collections/baskets",
  delonghi: "https://www.delonghi.ma/collections/machines-a-cafe",
  puma: "https://ma.puma.com/309-femme",
  dolidol: "https://dolidol.ma/categorie-produit/matelas/",
  "king-jouet": "https://king-jouet.ma/etiquette-produit/produits-en-promotion/",
  gobebe: "https://gobebe.ma/categorie-produit/jouets/",
  skechers: "https://skechers.ma/categorie/hommes/",
};
const AUTRES = {
  "bringo-casablanca": "https://www.bringo.ma/fr_MA/magasin/products/autre/99",
  kiabi: "https://kiabi.ma/products/jupe-2",
  carrefour: "https://carrefour.ma/produit/?produit=autre",
  "ab-maroc": "https://ab-maroc.com/produit/autre/",
  aswakassalam: "https://aswakassalam.com/produit/autre/",
  universparadiscount: "https://universparadiscount.ma/coffrets/1-autre.html",
  biougnach: "https://www.biougnach.ma/shop/product/RlJMMzM3NEI%253D",
  guzelhome: "https://guzelhome.ma/products/autre",
  monjouet: "https://monjouet.ma/products/autre",
  vincicosmetique: "https://vincicosmetique.ma/products/autre",
  mobilia: "https://mobilia.ma/products/autre",
  "ambiance-design": "https://ambiance-design.ma/autre/",
  lematelas: "https://lematelas.com/produit/matelas/autre/",
  diamantine: "https://diamantine.com/fr/gandoura/870-1-autre.html",
  "yves-rocher": "https://www.yves-rocher.ma/autre_produit",
  excellence: "https://excellence.ma/maroquinerie/4347-1-autre.html",
  electrobousfiha: "https://electrobousfiha.com/friteuse-airfryer-/9251-autre.html",
  decathlon: "https://www.decathlon.ma/p/330592-168622-autre.html",
  istyle: "https://istyle.ma/products/autre",
  playstore: "https://playstore.ma/fr/accessoire-telephone/autre",
  lemobilier: "https://lemobilier.ma/buffets-rangements/5449-autre.html",
  mojaa: "https://ma.mojaa.com/products/autre",
  delonghi: "https://www.delonghi.ma/products/autre",
  puma: "https://ma.puma.com/vetements/495-autre.html",
  dolidol: "https://dolidol.ma/produit/autre/",
  "king-jouet": "https://king-jouet.ma/categories/univers-bebe/poussettes/autre/",
  gobebe: "https://gobebe.ma/autre/",
  skechers: "https://skechers.ma/produit/autre/",
};
for (const source of Object.keys(REGLES)) {
  const accueil = new URL("/", URLS[source]).toString();
  check(`${source} : redirigé vers l'accueil → disparu`, c({ code: 200, urlFinale: accueil }, { source }) === "disparu_enseigne");
  check(`${source} : redirigé vers une catégorie → disparu`, c({ code: 200, urlFinale: CATEGORIES[source] }, { source }) === "disparu_enseigne");
  check(`${source} : redirigé vers un autre produit → inconclusif`, c({ code: 200, urlFinale: AUTRES[source] }, { source }) === "inconclusif");
}
check(
  "universparadiscount : même id, slug changé → conservé",
  c({ code: 200, urlFinale: "https://universparadiscount.ma/coffrets/30298-nouveau-nom.html" }, { source: "universparadiscount" }) === "page"
);
check(
  "ab-maroc : encodage du slug différent → conservé",
  c({ code: 200, urlFinale: "https://ab-maroc.com/produit/tuyau-3-4%E2%80%B3/" }, { source: "ab-maroc" }) === "page"
);


check("carrefour : l'API est interrogée avec le slug du nouveau lien", REGLES.carrefour.api(URLS.carrefour) === "https://backend.carrefour.ma/api/products/slug/four-lucky");
{
  const ouverts = [];
  const dC = { source: "carrefour", lien: URLS.carrefour, prix: 699, age: 5 };
  const r = await verifierDeal(dC, async (url) => {
    ouverts.push(url);
    return url === URLS.carrefour ? { code: 200, urlFinale: url, texte: "" } : { code: 404, urlFinale: url };
  });
  check("carrefour : ouvre le nouveau lien, puis l'API", ouverts[0] === URLS.carrefour && ouverts[1].startsWith("https://backend.carrefour.ma/"));
  check("carrefour : produit absent de l'API → en attente des témoins, jamais expiré sur la seule page", r.decision === ABSENT_API);
}
{
  const R = REGLES.carrefour;
  check("API carrefour : 404 → absent", classerApi(R, { code: 404 }) === "absent");
  check("API carrefour : 200 sans produit → absent", classerApi(R, { code: 200, texte: "{}" }) === "absent" && classerApi(R, { code: 200, texte: "null" }) === "absent");
  check("API carrefour : 200 avec produit → trouvé", classerApi(R, { code: 200, texte: '{"slug":"four-lucky"}' }) === "trouve");
  check("API carrefour : 500, 429, délai ou JSON illisible → erreur",
    ["500", "429"].every((c) => classerApi(R, { code: Number(c) }) === "erreur") && classerApi(R, { erreur: "délai dépassé" }) === "erreur" && classerApi(R, { code: 200, texte: "<html>" }) === "erreur");
  const api500 = await verifierDeal({ source: "carrefour", lien: URLS.carrefour, prix: 699, age: 5 }, async (url) =>
    url === URLS.carrefour ? { code: 200, urlFinale: url, texte: "" } : { code: 500, urlFinale: url });
  check("carrefour : API en erreur → inconclusif", api500.decision === "inconclusif");

  // Absent de l'API : les témoins décident. `trouves` : nombre de témoins que l'API trouve.
  const dealC = (o) => ({ public_id: "a", source: "carrefour", soumis: false, age: 5, ...o });
  const lotC = (trouves) => ({
    candidats: [dealC({ id: "c1", lien: "https://carrefour.ma/produit/?produit=mort-1", prix: 699 })],
    actifs: new Map([["carrefour", 16]]),
    temoins: new Map([["carrefour", [1, 2, 3, 4, 5].map((i) => dealC({ id: `tc${i}`, lien: `https://carrefour.ma/produit/?produit=temoin-${i}`, age: 1 }))]]),
    trouves,
  });
  const simulerC = ({ trouves, ...l }) =>
    evaluer(l, {
      hasard: () => 0,
      ouvrirUrl: async (url) => {
        if (!url.startsWith("https://backend.")) return { code: 200, urlFinale: url, texte: "" };
        const i = Number(/temoin-(\d)/.exec(url)?.[1] ?? 0);
        return url.includes("mort") ? { code: 404, urlFinale: url } : i > 0 && i <= trouves ? { code: 200, urlFinale: url, texte: `{"slug":"temoin-${i}"}` } : { code: 503, urlFinale: url };
      },
    });
  const fiable = await simulerC(lotC(3));
  check("carrefour : absent de l'API, 3 témoins sur 5 trouvés → expiré (disparu_enseigne)",
    fiable.verifications[0].decision === "disparu_enseigne" && fiable.sources.carrefour.temoinsApi.filter((e) => e === "trouve").length === 3);
  const douteuse = await simulerC(lotC(2));
  check("carrefour : absent de l'API, 2 témoins sur 5 trouvés → inconclusif",
    douteuse.verifications[0].decision === "inconclusif" && douteuse.verifications[0].reponse.erreur.includes("témoins"));
  const sansTemoin = await simulerC({ ...lotC(5), temoins: new Map() });
  check("carrefour : aucun témoin → inconclusif", sansTemoin.verifications[0].decision === "inconclusif");
}

console.log("deals disparus — sélection");
const deal = (o = {}) => ({ id: "1", public_id: "a", source: "kiabi", lien: URLS.kiabi, soumis: false, age: 5, ...o });
const sel = selectionner([deal(), deal({ soumis: true }), deal({ lien: null }), deal({ age: 2.4 }), deal({ age: 1 }), deal({ lien: "https://autre.ma/products/x" })]);
check("communauté, sans lien, domaine inattendu et moins de 2,5 jours exclus", sel.candidats.length === 1);
check("communauté absente du nombre d'actifs", sel.actifs.get("kiabi") === 5);
check("témoin : vu dans les 48 h", sel.temoins.get("kiabi").length === 1);
check("inwi (sans règle) jamais candidat", selectionner([deal({ source: "inwi", lien: null })]).candidats.length === 0);
const beaucoup = selectionner([...Array.from({ length: 650 }, (_, i) => deal({ id: String(i), age: 4 + i })), deal({ id: "c", source: "carrefour", lien: URLS.carrefour, age: 3.5 })]);
check("plafond de 600 par source, plus anciens d'abord", PLAFOND_VERIFICATIONS === 600 && beaucoup.candidats.length === 601 && beaucoup.candidats[0].age === 653 && beaucoup.totalCandidats === 651);
check("une source chargée ne prend pas la place d'une autre, le reste est compté", beaucoup.candidats.some((d) => d.source === "carrefour") && JSON.stringify(beaucoup.auDela) === '{"kiabi":50}');

console.log("deals disparus — garde-fou");
check("25 % pile → pas de garde-fou", !depasseGardeFou(25, 100));
check("plus de 25 % → garde-fou", depasseGardeFou(26, 100));
check("5 témoins OK → non bloquée", !temoinsKo(Array(5).fill("page")));
check("2 témoins KO sur 5 → non bloquée", !temoinsKo(["page", "page", "page", "inconclusif", "disparu_enseigne"]));
check("3 témoins KO sur 5 → bloquée", temoinsKo(["page", "page", "inconclusif", "disparu_enseigne", "inconclusif"]));
check("témoins manquants → bloquée", temoinsKo([]) && temoinsKo(["page", "page"]) && !temoinsKo(["page", "page", "page"]));
check("tirage sans remise", new Set(tirer([1, 2, 3, 4, 5], 3)).size === 3);

const lot = {
  candidats: [1, 2, 3].map((i) => deal({ id: String(i), lien: `https://kiabi.ma/products/mort-${i}` })),
  actifs: new Map([["kiabi", 10]]),
  temoins: new Map([["kiabi", [1, 2, 3, 4, 5].map((i) => deal({ id: `t${i}`, lien: `https://kiabi.ma/products/temoin-${i}`, age: 1 }))]]),
};
const simuler = (codeTemoin) =>
  evaluer(lot, { ouvrirUrl: async (url) => ({ code: url.includes("mort") ? 404 : codeTemoin, urlFinale: url, texte: "" }) });
const temoinsOk = await simuler(200);
check("30 % et témoins OK → expirés", temoinsOk.sources.kiabi.gardeFou && temoinsOk.verifications.every((v) => v.decision === "disparu_enseigne"));
const temoinsMorts = await simuler(403);
check("30 % et témoins KO → aucune expiration", temoinsMorts.sources.kiabi.bloquee && temoinsMorts.verifications.every((v) => v.decision === "bloque_garde_fou"));

console.log("SRC-6 — lecture dès 2,5 jours, expiration seulement après 3 jours");
{
  const jeunes = async (age, ouvrirUrl) => {
    const r = await evaluer({ candidats: [deal({ age })], actifs: new Map([["kiabi", 100]]), temoins: new Map() }, { ouvrirUrl });
    return r.verifications[0];
  };
  const mort = async (url) => ({ code: 404, urlFinale: url, texte: "" });
  const tot = await jeunes(2.9, mort);
  check("404 à 2,9 jours → rien n'expire, à confirmer au prochain run", tot.decision === "inconclusif" && tot.offre === null && /à confirmer/.test(tot.reponse.erreur));
  check("404 à 3 jours pile → rien n'expire", (await jeunes(3, mort)).decision === "inconclusif");
  check("404 à 3,01 jours → expiré", (await jeunes(3.01, mort)).decision === "disparu_enseigne");

  // Horloge simulée : chaque lecture de kiabi prend une minute, celles de carrefour rien.
  let t = 0;
  const enCours = {};
  let simultanees = 0;
  const ouvrirUrl = async (url) => {
    const h = new URL(url).hostname;
    enCours[h] = (enCours[h] ?? 0) + 1;
    simultanees = Math.max(simultanees, enCours[h]);
    if (h.includes("kiabi")) t += 60_000;
    await null;
    enCours[h]--;
    return { erreur: "essai" };
  };
  const candidats = [...Array.from({ length: 20 }, (_, i) => deal({ id: String(i), age: 30 - i })), deal({ id: "c", source: "carrefour", lien: URLS.carrefour })];
  const r = await visiter(candidats, { ouvrirUrl, maintenant: () => t, budgetMs: 12 * 60_000 });
  const lues = (s) => r.verifications.filter((v) => v.deal.source === s);
  check("budget de temps par site : 12 lues, 8 reportées, plus anciennes d'abord", lues("kiabi").length === 12 && r.horsBudget.kiabi === 8 && lues("kiabi")[0].deal.age === 30);
  check("l'autre site garde sa part", lues("carrefour").length === 1 && r.horsBudget.carrefour === undefined);
  check("jamais deux lectures en même temps sur un même site", simultanees === 1);
}

const bilanTest = (o2) => ({ actifs: 100, candidats: 20, ...Object.fromEntries(MOTIFS.map((m) => [m, 0])), inconclusif: 0, gardeFou: false, bloquee: false, ...o2 });

console.log("deals disparus — requêtes");
const appels = [];
check("message : nombre par motif", messageAlerte({ kiabi: bilanTest({ rupture: 7, promo_terminee: 5 }) })?.includes("7 rupture, 5 promo_terminee") === true);
const ok = await ouvrir("https://kiabi.ma/products/x", async (url, o) => {
  appels.push(o);
  return { status: 200, url, text: async () => "contenu" };
});
check("GET par le client unique, sans User-Agent propre", ok.code === 200 && ok.texte === "contenu" && appels[0].method === "GET" && !appels[0].headers && !appels[0].redirect);
const delai = await ouvrir("https://kiabi.ma/x", async () => {
  throw Object.assign(new Error("x"), { name: "TimeoutError" });
});
check("délai → erreur, jamais d'exception", delai.erreur === "délai dépassé");
let horloge = 0;
const departs = [];
const ouvrirUrl = creerOuvreur({
  maintenant: () => horloge,
  pause: async (ms) => void (horloge += ms),
  envoyer: async (url) => {
    departs.push([new URL(url).hostname, horloge]);
    return { status: 200, url, text: async () => "" };
  },
});
await Promise.all(["https://carrefour.ma/1", "https://www.carrefour.ma/2", "https://carrefour.ma/3"].map((u) => ouvrirUrl(u)));
check("au plus 1 requête par seconde et par domaine (www compris)", departs[1][1] - departs[0][1] >= 1000 && departs[2][1] - departs[1][1] >= 1000);

departs.length = 0;
await Promise.all(["https://kiabi.ma/1", "https://kiabi.ma/2"].map((u) => ouvrirUrl(u)));
check("Kiabi : 3 secondes entre deux requêtes", departs[1][1] - departs[0][1] >= 3000);

check("Retry-After en secondes", delaiRetryAfter("7", 0) === 7000);
check("Retry-After en date HTTP", delaiRetryAfter("Thu, 01 Jan 1970 00:00:10 GMT", 4000) === 6000);
check("Retry-After absent ou illisible", delaiRetryAfter(null, 0) === null && delaiRetryAfter("bientôt", 0) === null);
const limite = (reponsesHttp) => {
  let h = 0;
  const envois = [];
  const f = creerOuvreur({
    maintenant: () => h,
    pause: async (ms) => void (h += ms),
    envoyer: async (url) => {
      envois.push(h);
      const [status, retryAfter] = reponsesHttp.shift() ?? [200];
      return { status, url, headers: new Headers(retryAfter ? { "retry-after": retryAfter } : {}), body: null, text: async () => "" };
    },
  });
  return { f, envois };
};
{
  const { f, envois } = limite([[429, "30"], [200]]);
  check("429 puis 200 : réessayé après Retry-After", (await f("https://kiabi.ma/1")).code === 200 && envois[1] - envois[0] >= 30_000);
}
{
  const { f, envois } = limite([[429], [429], [429]]);
  const r = await f("https://kiabi.ma/1");
  const suivant = await f("https://kiabi.ma/2");
  check("3 réponses 429 consécutives → domaine abandonné", Boolean(r.erreur) && Boolean(suivant.erreur) && envois.length === 3);
  check("deal d'un domaine abandonné → inconclusif", c({ code: undefined, erreur: suivant.erreur }) === "inconclusif");
  check("les autres domaines continuent", (await f("https://carrefour.ma/1")).code === 200);
}
{
  const { f, envois } = limite([[429], [429], [200], [429], [429], [200]]);
  await f("https://kiabi.ma/1");
  check("un 200 remet le compteur à zéro", (await f("https://kiabi.ma/2")).code === 200 && envois.length === 6);
}
{
  const { f, envois } = limite([[429, "3600"]]);
  check("Retry-After trop long → domaine abandonné sans attendre", Boolean((await f("https://kiabi.ma/1")).erreur) && envois.length === 1);
}

console.log("deals disparus — alerte");
const bilan = (o = {}) => ({ actifs: 100, candidats: 20, ...Object.fromEntries(MOTIFS.map((m) => [m, 0])), conserve: 20, inconclusif: 0, gardeFou: false, bloquee: false, ...o });
check("10 expirations → pas d'alerte", messageAlerte({ kiabi: bilan({ disparu_enseigne: 10 }) }) === null);
check("11 expirations → alerte", messageAlerte({ kiabi: bilan({ disparu_enseigne: 6 }), carrefour: bilan({ non_revu_21j: 5 }) })?.includes("11 expiration(s)") === true);
check("25 % d'inconclusifs pile → pas d'alerte", messageAlerte({ kiabi: bilan({ inconclusif: 5 }) }) === null);
check("plus de 25 % d'inconclusifs → alerte, taux cité", messageAlerte({ kiabi: bilan({ inconclusif: 6 }) })?.includes("inconclusifs 30 %") === true);
check("garde-fou → alerte, source bloquée citée", messageAlerte({ kiabi: bilan({ gardeFou: true, bloquee: true }) })?.includes("SOURCE BLOQUÉE") === true);
check("source bloquée : ses expirations ne comptent pas", messageAlerte({ kiabi: bilan({ disparu_enseigne: 40, gardeFou: true, bloquee: true }) })?.includes("0 expiration(s)") === true);
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (e) {
    return e.message;
  }
};
const FACTICE = "https://webhook-factice.invalid/x";
check("envoi 204 → succès", (await leve(() => envoyerAlerte("m", FACTICE, async () => ({ ok: true, status: 204 })))) === null);
check("envoi 500 → échec visible", (await leve(() => envoyerAlerte("m", FACTICE, async () => ({ ok: false, status: 500 }))))?.includes("500") === true);
const reseau = await leve(() => envoyerAlerte("m", FACTICE, async () => Promise.reject(new Error(FACTICE))));
check("échec réseau → échec visible, sans l'URL", Boolean(reseau) && !reseau.includes(FACTICE));
check("secret absent → échec visible", (await leve(() => envoyerAlerte("m", "")))?.includes("absent") === true);

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
