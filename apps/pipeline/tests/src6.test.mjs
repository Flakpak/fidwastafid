// Lot SRC-6 (65ᵉ amendement) : Decathlon, iStyle, Playstore, Le Mobilier, Mojaa, filtre « neuf », stock lu sur la fiche.
// Aucun réseau, aucune base. fixtures/src6 : extraits des pages lues le 23/12/2026 (blocs produit seulement).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePresta16, parsePrestashop, parseShopify } from "../_lib/collecteSrc5.mjs";
import { idDecathlon, lireDecathlon, lireLeMobilier, lirePlaystore, prixDecathlon } from "../_lib/lecteursProduit.mjs";
import { ETAPES_SOURCES, evaluerSources, HOTES_SOURCES, lireSourcesAttendues, statutRun } from "../_lib/messageFinRun.mjs";
import { creerFiltreNeuf, termeNonNeuf } from "../_lib/produitNeuf.mjs";
import { SOURCES_SRC5 } from "../_lib/sourcesSrc5.mjs";
import { categorieParRayon, FICHES_PAR_RUN, SLUGS_SRC6, SOURCES_SRC6 } from "../_lib/sourcesSrc6.mjs";
import { choisirFiches, confirmerStock, unParModele } from "../_lib/stockFiche.mjs";
import { REGLES } from "../_lib/verifierDisparus.mjs";
import { SOURCES_CRON } from "@fidwastafid/ingestion/lib/publicationAuto.mjs";
import { termePirate, creerFiltrePirate } from "../_lib/produitPirate.mjs";
import { MOTIFS_ECARTES, motifAccepte } from "@fidwastafid/ingestion/lib/journalEcartes.mjs";
import { collecterDecathlon, dernierePage, MAX_PAGES, motifRejet, parseListing } from "../scraper-decathlon.mjs";
import { collecter, SOURCES_COLLECTEUR } from "../scraper-src5.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "..", "..", "..");
const f = (nom) => readFileSync(join(ICI, "fixtures", "src6", nom), "utf8");
const muet = () => {};
const budget = { epuise: () => false };

console.log("SRC-6 — filtre « neuf » : ce qui est écarté");
const neuf = (titre, categorie = "High-Tech") => termeNonNeuf({ textes: [titre], categorie });
for (const t of [
  "Lunettes Ray ban RW4003 Occasion",
  "iPhone 12 128 Go reconditionné",
  "Consoles reconditionnées PS4",
  "MacBook Pro 2019 Refurbished",
  "Samsung Galaxy S21 (Renewed)",
  "PC portable HP EliteBook 840 comme neuf",
  "Console PS4 d'occasion",
  "Appareil photo seconde main",
  "iPhone 13 - Grade A",
  "IPHONE X OCCASION",
  "Table basse (Produits d'exposition)",
  "Canapé 3 places — modèle d’exposition",
  "iPhone 12 usagé",
  "Consoles usagées Nintendo",
  "PC remis à neuf",
  "Console PS4 remise à neuf",
  "iPhone 12 Open box",
  "Imprimante HP déballée",
  "iPhone 13 used",
  "iPhone 13 Used 128 Go",
]) check(`écarté : ${t}`, neuf(t) !== null);

console.log("SRC-6 — filtre « neuf » : faux positifs gardés");
for (const [t, c] of [
  ["Robe vintage fleurie", "Mode"],
  ["Lampe style vintage", "Maison"],
  ["Sac en cuir premium grade A", "Mode"],
  ["Protéine whey food grade 1 kg", "Santé & Bien-être"],
  ["Centigrade thermomètre digital", "High-Tech"],
  ["Nettoyant qui rend vos baskets comme neuves", "Mode"],
  ["Spray cuir : votre canapé redevient comme neuf", "Maison"],
  ["Robe pour toutes les occasions", "Mode"],
  ["Caftan pour grandes occasions", "Mode"],
  ["Coffret à l'occasion de la fête des mères", "Beauté"],
  ["Costume occasion spéciale", "Mode"],
  ["Pack jeu upgrade A1", "Gaming"],
  ["Chaussures New Balance 574 neuves", "Mode"],
  ["Crème protectrice exposition au soleil SPF 50", "Beauté"],
  ["Soin avant exposition solaire", "Beauté"],
  ["Vitrine d'exposition en verre", "Maison"],
  ["Table d'exposition pliante", "Maison"],
  ["Kit d'entretien remise à neuf cuir", "Maison"],
  ["Kit de remise à neuf des phares", "High-Tech"],
  ["Spray pour machine à café : remise à neuf", "Électroménager"],
  ["Jean slim used look", "Mode"],
  ["Coque used look iPhone", "High-Tech"],
  ["Jean homme used bleu", "Mode"],
  ["Gel usage externe 200 ml", "Beauté"],
  ["CRÈME À USAGE QUOTIDIEN", "Beauté"],
  ["Multi-usages nettoyant", "Maison"],
  ["Bac pour huile usagée 10 L", "Bricolage & Jardin"],
  ["Tapis facile à déballer", "Maison"],
  ["Câble can be used with iPhone", "High-Tech"],
]) check(`gardé : ${t}`, neuf(t, c) === null);
check("la mention lue sur la carte suffit, le rayon aussi", (() => {
  const filtre = creerFiltreNeuf();
  return filtre.ecarter({ titre: "Playstation 5 Fat", categorie: "Gaming" }, "occasion") && filtre.ecarter({ titre: "Dell", rayon: "PC d'occasion", categorie: "High-Tech" }) && !filtre.ecarter({ titre: "Dell", rayon: "PC", categorie: "High-Tech" }) && filtre.nombre === 2;
})());

console.log("SRC-6 — filtre « produit piraté »");
const pirate = (titre, categorie) => termePirate({ textes: [titre], categorie });
for (const [t, c] of [
  ["PS4 flashée jailbreak", "Gaming"],
  ["CD Blu-ray PS4 JAILBREAK", "Gaming"],
  ["Nintendo Switch flashé", "Gaming"],
  ["CONSOLE PS3 FLASHEE", "Gaming"],
  ["Consoles flashées", "Autre"],
  ["Nintendo Switch pucée", "Gaming"],
  ["PS2 pucé + 2 manettes", "High-Tech"],
  ["Jeu PC craqué", "Autre"],
  ["Office 2021 cracké", "High-Tech"],
  ["Wii hackée 500 Go", "Gaming"],
  ["Abonnement IPTV 12 mois", "High-Tech"],
  ["Abonnement 12 mois IPTV", "Autre"],
  ["Box Android + abonnement IPTV", "High-Tech"],
]) check(`piraté, écarté : ${t}`, pirate(t, c) !== null);
for (const [t, c] of [
  ["Clé USB flash 64 Go", "High-Tech"],
  ["Flash appareil photo Godox", "High-Tech"],
  ["Lot de 2 flashes studio", "High-Tech"],
  ["Mémoire flash NAND", "High-Tech"],
  ["Box Android compatible IPTV", "High-Tech"],
  ["Décodeur IPTV 4K", "High-Tech"],
  ["Box TV sans abonnement IPTV", "High-Tech"],
  ["Crème peau craquée", "Beauté"],
  ["Baume pour peau craquée", "High-Tech"],
  ["Lecteur de carte à puce", "High-Tech"],
  ["Collier anti puces", "Autre"],
  ["Biscuits crackers salés", "Alimentaire"],
  ["Outil réparation écran craqué", "High-Tech"],
  ["Viande hachée 500 g", "Alimentaire"],
  ["Jupe noire craquante", "Mode"],
]) check(`gardé : ${t}`, pirate(t, c) === null);
check("filtre d'un run : le rayon compte aussi", (() => {
  const filtre = creerFiltrePirate();
  return filtre.ecarter({ titre: "PS4 Slim", rayon: "Consoles flashées", categorie: "Gaming" }) && !filtre.ecarter({ titre: "PS4 Slim", rayon: "Consoles", categorie: "Gaming" }) && filtre.nombre === 1;
})());
check("motifs « non_neuf » et « produit_pirate » au journal des écartés", ["non_neuf", "produit_pirate"].every((m) => MOTIFS_ECARTES.includes(m)));
{
  const faux = (accepte) => ({ query: async () => ({ rows: [{ accepte }] }) });
  check("code en service avant la migration 0055 : motif reconnu comme inconnu de la base", (await motifAccepte(faux(false), "produit_pirate")) === false && (await motifAccepte(faux(true), "produit_pirate")) === true);
}

console.log("SRC-6 — Decathlon : liste");
check("prix sans centimes, avec centimes, milliers, texte lecteur d'écran", prixDecathlon("299 MAD") === 299 && prixDecathlon("259,00 MAD") === 259 && prixDecathlon("1 299 MAD") === 1299 && prixDecathlon("Current price 299 MAD 299 MAD") === 299);
check("prix illisible → null", prixDecathlon("299") === null && prixDecathlon("") === null && prixDecathlon(null) === null);
{
  const l = parseListing(f("decathlon-liste-1.html"));
  check("quatre cartes réelles lues, aucune perdue", l.deals.length === 4 && l.releves.length === 4);
  check("liens canoniques, Sport, image du CDN, prix barré au-dessus du prix", l.deals.every((d) => idDecathlon(d.lien) && d.categorie === "Sport" && d.photo_url.startsWith("https://contents.mediadecathlon.com/") && d.prix_normal > d.prix_promo));
  check("nombre de pages lu sur le site", dernierePage(f("decathlon-liste-1.html")) === 54);
}

console.log("SRC-6 — Decathlon : fiche, stock par coloris");
const LIEN = (id) => `https://www.decathlon.ma/p/${id}-x.html`;
{
  const tshirt = lireDecathlon(f("decathlon-fiche-tshirt.html"), LIEN("330591-168621"));
  check("en stock au prix affiché, prix barré lu", tshirt?.disponible === true && tshirt.prix === 169 && tshirt.barre === 229);
  check("coloris épuisé → indisponible", lireDecathlon(f("decathlon-fiche-camo.html"), LIEN("343083-189184"))?.disponible === false);
  check("coloris absent de la fiche → illisible, jamais celui du voisin", lireDecathlon(f("decathlon-fiche-tshirt.html"), LIEN("330591-999999")) === null);
  check("page sans données → illisible", lireDecathlon("<html></html>", LIEN("330591-168621")) === null);
}

console.log("SRC-6 — Decathlon : parcours complet");
{
  const carte = (id, prix, barre) => `<article class="product-card"><a href="https://www.decathlon.ma/p/${id}-article.html"><img src="https://contents.mediadecathlon.com/p1/prod.jpg"></a><h2>Article ${id}</h2><span data-testid="current-price">${prix} MAD</span><span data-testid="price-before-reduction">${barre} MAD</span></article>`;
  const page = (n, cartes) => `<html><head><title>Promotions - Decathlon Maroc</title></head><body>${cartes.join("")}<span data-testid="pagination-info">${n} of 7</span></body></html>`;
  const fiche = (id, prix, barre, etat) => `<script type="application/ld+json">{"@type":"Product","offers":{"url":"https://www.decathlon.ma/p/${id}-article.html","price":${prix},"availability":"https://schema.org/${etat}"}}</script><span data-testid="current-price">${prix} MAD</span><span data-testid="price-before-reduction">${barre} MAD</span>`;
  const appels = [];
  const lire = async (url) => {
    appels.push(url);
    const id = /\/p\/(\d+-\d+)/.exec(url)?.[1];
    if (id === "700-2") throw new Error("HTTP 404 sur la fiche");
    if (id) return fiche(id, 100, id.startsWith("600") ? 300 : 200, id === "500-1" ? "OutOfStock" : "InStock");
    const n = Number(/page=(\d+)/.exec(url)?.[1] ?? 1);
    if (n === 3) return "<html><head><title>Universparadiscount</title></head></html>";
    // Page 6 : deux coloris du même modèle, l'un plus remisé que l'autre.
    return page(n, n === 6 ? [carte("600-1", 100, 300), carte("600-2", 100, 300)] : [carte(`${n}00-1`, 100, 200), carte(`${n}00-2`, 100, 200)]);
  };
  const etat = await collecterDecathlon({ lire, budget, pause: async () => {}, journaliser: muet });
  check("toutes les pages lues, au-delà de l'ancienne limite de 5", etat.pages === 6 && appels.includes("https://www.decathlon.ma/5080-promotions?page=7") && MAX_PAGES >= 66);
  check("page d'un autre site sautée et signalée", etat.pagesPolluees === 1 && etat.interrompu === true);
  const enStock = etat.deals.filter((d) => d.disponible === true).map((d) => idDecathlon(d.lien));
  check("une fiche par modèle, le coloris épuisé ou disparu laisse la place à l'autre", new Set(etat.deals.map((d) => idDecathlon(d.lien).split("-")[0])).size === etat.deals.length && enStock.includes("500-2") && enStock.includes("700-1"));
  check("lecture jamais déclarée complète : aucune expiration par absence", etat.plafond === true);
  const adressesPages = appels.filter((u) => u.includes("5080-promotions"));
  check("page rejetée deux fois : relue une seule fois, puis ignorée", adressesPages.filter((u) => u.endsWith("page=3")).length === 2 && adressesPages.length === 8);
  check("nombre de requêtes juste, relecture et fiches comprises", etat.requetes === appels.length);
  const coupe = await collecterDecathlon({ lire, budget: { epuise: () => true }, pause: async () => {}, journaliser: muet });
  check("budget de temps épuisé : arrêt net, aucune offre non vérifiée transmise", coupe.partiel === true && coupe.pages === 1 && coupe.deals.length === 0);
}

console.log("OFFRES-1 — Decathlon : page rejetée, relue une fois, signe au journal");
{
  const bonne = '<title>Promotions - Decathlon</title><article class="product-card"><a href="https://www.decathlon.ma/p/100-1-a.html"></a><h2>A</h2><span data-testid="current-price">100 MAD</span><span data-testid="price-before-reduction">200 MAD</span></article><span data-testid="pagination-info">1 of 2</span>';
  const mauvaise = `<title>Promotions - Decathlon</title>${"a".repeat(200)}\n<b>parapharmacie</b>\n${"z".repeat(200)}`;
  const jouer = async (reponses, b = budget) => {
    const appels = [], pauses = [], journal = [];
    const lire = async (url) => {
      appels.push(url);
      if (url.includes("/p/")) return "<html></html>";
      const r = (reponses[/page=(\d+)/.exec(url)?.[1] ?? 1] ?? [bonne]);
      const v = r.length > 1 ? r.shift() : r[0];
      if (v instanceof Error) throw v;
      return v;
    };
    const etat = await collecterDecathlon({ lire, budget: b, pause: async (ms) => void pauses.push(ms), journaliser: (l) => journal.push(l) });
    return { etat, pages: appels.filter((u) => !u.includes("/p/")), appels, pauses, journal };
  };
  const autre = bonne.replace("100-1", "200-1");
  const relue = await jouer({ 2: [mauvaise, autre] });
  check("bonne à la seconde lecture : page gardée, source non dégradée", relue.etat.pages === 2 && relue.etat.pagesPolluees === 0 && relue.etat.interrompu === false && relue.etat.lus === 2);
  check("relecture après la pause habituelle, requêtes comptées juste", relue.pages.length === 3 && relue.pauses.length === 2 && relue.pauses.every((ms) => ms === 2000) && relue.etat.requetes === relue.appels.length);
  const ko = await jouer({ 2: [mauvaise] });
  check("rejetée deux fois : ignorée, source dégradée, jamais une troisième lecture", ko.etat.pages === 1 && ko.etat.pagesPolluees === 1 && ko.etat.interrompu === true && ko.pages.length === 3 && ko.etat.requetes === ko.appels.length);
  const rejets = ko.journal.filter((l) => l.includes("rejetée"));
  check("les deux lectures au journal : marqueur et 80 caractères de chaque côté, sur une ligne", rejets.length === 2 && rejets.every((l) => l.includes("page 2") && l.includes("marqueur « parapharmacie »") && !l.includes("\n") && l.includes(`${"a".repeat(76)} <b>parapharmacie</b> ${"z".repeat(75)} »`)));
  check("titre absent, titre étranger, page bonne", motifRejet("<html></html>") === "titre absent" && motifRejet("<title>Autre site</title>") === "titre sans « Decathlon » : « Autre site »" && motifRejet(bonne) === null);
  check("cookie d'un tiers : signe montré, valeur masquée", (() => { const m = motifRejet("<title>x - Decathlon</title>PrestaShop-9f2cb8=secret123; path=/"); return m.includes("PrestaShop-9f2cb8=***; path=/") && !m.includes("secret123"); })());
  const erreur = await jouer({ 2: [mauvaise, new Error("HTTP 403")] });
  check("relecture refusée par le site : arrêt de la pagination, comme avant", erreur.etat.interrompu === true && erreur.pages.length === 3 && erreur.etat.requetes === erreur.appels.length);
}

console.log("SRC-6 — stock lu sur la fiche");
{
  const d = (i, remise = 50, extra = {}) => ({ titre: `Table ${i}`, categorie: "Maison", rayon: "tables", prix_promo: 1000 - remise * 10, prix_normal: 1000, lien: `https://x.ma/${String(i).padStart(3, "0")}`, photo_url: null, disponible: null, ...extra });
  const tous = Array.from({ length: 300 }, (_, i) => d(i, 80 - Math.floor(i / 5)));
  const j0 = choisirFiches(tous, { ...FICHES_PAR_RUN, jour: 0 });
  const vus = new Set([0, 1, 2, 3].flatMap((jour) => choisirFiches(tous, { ...FICHES_PAR_RUN, jour }).map((x) => x.lien)));
  check("les 100 meilleures chaque jour, plus 50 en rotation", j0.length === 150 && j0.slice(0, 100).every((x) => tous.slice(0, 100).includes(x)));
  check("300 offres : toutes lues en quatre jours", vus.size === 300);
  const etats = { "000": { disponible: true, prix: 500, barre: 1000, photo: "https://x.ma/g.jpg" }, "001": { disponible: false, prix: 500 }, "002": { disponible: true, prix: 450, barre: 1000 }, "003": { disponible: true, prix: 500, barre: 900 }, "004": null };
  const lus = [];
  const r = await confirmerStock([...Array.from({ length: 5 }, (_, i) => d(i)), d(5), d(6, 2), d(7, 50, { titre: "Table d'occasion" }), d(8, 50, { disponible: true })], {
    lire: async (u) => { lus.push(u); if (u.endsWith("005")) throw new Error("HTTP 404 sur x"); return u; },
    lireFiche: (html) => etats[html.slice(-3)],
    budget, journaliser: muet, bornes: FICHES_PAR_RUN,
  });
  const de = (i) => r.deals.find((x) => x.lien.endsWith(i));
  check("en stock au prix annoncé → gardé, image de la fiche", de("000")?.disponible === true && de("000").photo_url === "https://x.ma/g.jpg");
  check("épuisé → transmis comme tel, écarté et journalisé à l'insertion", de("001")?.disponible === false);
  check("prix, prix barré différents, fiche illisible ou disparue → jamais transmis", ["002", "003", "004", "005"].every((i) => !de(i)));
  check("remise insuffisante ou non neuf : aucune requête, motif laissé à l'insertion", !lus.some((u) => /00[67]$/.test(u)) && de("006")?.disponible === null && de("007")?.disponible === null);
  check("stock déjà connu par la liste : pas de requête", !lus.some((u) => u.endsWith("008")) && de("008")?.disponible === true);
  // Offres déjà en ligne : non relues au même prix, lues en premier si le prix a changé.
  {
    const ouverts = [];
    const x = await confirmerStock([d(0), d(1), d(2, 45), d(3, 60)], {
      lire: async (u) => { ouverts.push(u.slice(-3)); return u; },
      lireFiche: () => ({ disponible: true, prix: 1, barre: 2 }),
      enLigne: new Map([["https://x.ma/000", 500], ["https://x.ma/002", 700]]),
      budget, journaliser: muet, bornes: FICHES_PAR_RUN,
    });
    check("déjà en ligne au même prix : aucune requête, transmise et marquée", !ouverts.includes("000") && x.deals.find((o) => o.lien.endsWith("000"))?.deja_en_ligne === true && x.bilan.dejaEnLigne === 1);
    check("prix changé : lue en premier, puis les nouvelles", JSON.stringify(ouverts) === '["002","003","001"]');
    const y = await confirmerStock([d(0), d(1)], { lire: async () => { throw new Error("ne doit rien lire"); }, lireFiche: () => null, enLigne: new Map([["https://x.ma/009", 500]]), modele: () => "m", budget, journaliser: muet });
    check("autre coloris d'un modèle déjà en ligne : ni lu ni transmis", y.bilan.lues === 0 && y.deals.length === 0 && y.bilan.dejaEnLigne === 2);
  }
  const refus = await confirmerStock([d(0), d(1)], { lire: async () => { throw new Error("HTTP 403 sur x"); }, lireFiche: () => null, budget, journaliser: muet });
  check("refus du site (403) : arrêt au premier, rien n'est transmis", refus.bilan.interrompu && refus.bilan.lues === 1 && refus.deals.length === 0);
}

console.log("SRC-6 — Le Mobilier");
{
  const r = parsePresta16(f("lemobilier-promotions.html"), "lemobilier", SOURCES_SRC6.lemobilier, "https://lemobilier.ma/399-promotions");
  check("deux cartes principales avec stock, trois du bloc des promotions sans stock, doublon lu une fois", r.lus === 5 && r.deals.filter((d) => d.disponible === true).length === 2 && r.deals.filter((d) => d.disponible === null).length === 3);
  check("titres complets, prix cohérents, grande image, Maison", r.deals.every((d) => !d.titre.endsWith("...") && d.prix_normal > d.prix_promo && d.photo_url.includes("-large_default/") && d.categorie === "Maison"));
  const o = lireLeMobilier(f("lemobilier-fiche.html"));
  check("fiche : prix, prix barré, stock, image", o.disponible === true && o.prix === 3281 && o.barre === 3860 && o.photo.startsWith("https://lemobilier.ma/"));
  check("fiche « Contactez-nous pour précommander » → pas de stock", lireLeMobilier('<span id="availability_value">Contactez-nous pour précommander</span><span id="our_price_display">100,00 DHS</span>').disponible === false);
  check("fiche sans prix → illisible", lireLeMobilier("<html></html>") === null);
  const lues = [];
  const collecte = await collecter("lemobilier", { ...SOURCES_SRC6.lemobilier, stockSurFiche: false }, { lire: async (u) => (lues.push(u), f("lemobilier-promotions.html")), budget, journaliser: muet });
  check("une seule requête pour la liste", lues.length === 1 && collecte.deals.length === 5);
}

console.log("SRC-6 — Playstore");
{
  const cfg = SOURCES_SRC6.playstore;
  const r = parsePrestashop(f("playstore-promo.html"), "playstore", cfg, cfg.entrees[0]);
  const par = (re) => r.deals.find((d) => re.test(d.titre));
  check("rayon lu malgré les accents encodés dans le lien", par(/Teensy/)?.rayon === "carte de développement" && par(/Teensy/)?.categorie === "High-Tech");
  check("lunettes d'occasion écartées par le titre", termeNonNeuf({ textes: [par(/Ray ban/)?.titre], categorie: null }) === "occasion");
  check("console d'occasion repérée dans la description de la carte", parsePrestashop(f("playstore-ps5.html"), "playstore", cfg, cfg.entrees[2]).deals[0]?.etat_affiche === "occasion");
  const o = lirePlaystore(f("playstore-fiche.html"));
  check("fiche : prix, prix barré, stock", o?.disponible === true && o.prix === 48 && o.barre === 120);
  check("fiche « Rupture de stock » → indisponible", lirePlaystore('<div id="product-details"></div><div class="product-prices"><div class="current-price"><span class="price" content="48">48</span></div></div><span id="product-availability">Rupture de stock</span>')?.disponible === false);
}

console.log("SRC-6 — iStyle et Mojaa (Shopify)");
{
  const i = parseShopify(JSON.parse(f("istyle-products.json")), "istyle", SOURCES_SRC6.istyle);
  check("iStyle : MacBook en High-Tech, prix et prix barré lus", i.deals.length === 1 && i.deals[0].categorie === "High-Tech" && i.deals[0].prix_normal > i.deals[0].prix_promo);
  const m = parseShopify(JSON.parse(f("mojaa-products.json")), "mojaa", SOURCES_SRC6.mojaa);
  check("Mojaa : une offre par produit, jamais par taille ; chaussures de sport en Mode", m.deals.length === 4 && m.deals.every((d) => d.categorie === "Mode"));
  const etat = await collecter("mojaa", SOURCES_SRC6.mojaa, { lire: async (u) => (/page=1$/.test(u) ? f("mojaa-products.json") : '{"products":[]}'), budget, journaliser: muet });
  const nb = etat.deals.filter((d) => /New Balance 327/.test(d.titre));
  check("Mojaa : une fiche par modèle, la plus remisée", nb.length === 1 && nb[0].lien.endsWith("/ms327wa1") && etat.deals.length === 3);
  const produit = { title: "Basket X", handle: "x", product_type: "Baskets", images: [], variants: [{ id: 1, title: "40", available: false, price: "100", compare_at_price: "300" }, { id: 2, title: "41", available: true, price: "200", compare_at_price: "300" }] };
  check("taille épuisée ignorée : le prix annoncé est celui d'une taille en stock", parseShopify({ products: [produit] }, "mojaa", SOURCES_SRC6.mojaa).deals[0].prix_promo === 200);
  const epuise = { ...produit, variants: [produit.variants[0]] };
  check("aucune taille en stock : jamais annoncé disponible", parseShopify({ products: [epuise] }, "mojaa", SOURCES_SRC6.mojaa).deals.every((d) => d.disponible === false));
  check("unParModele : en stock avant la remise", unParModele([{ m: 1, lien: "a", prix_promo: 10, prix_normal: 100, disponible: false }, { m: 1, lien: "b", prix_promo: 50, prix_normal: 100, disponible: true }], (d) => d.m)[0].lien === "b");
}

console.log("SRC-6 — catégories");
check("rayon inconnu → pas de catégorie par défaut", SLUGS_SRC6.every((s) => !("categorieDefaut" in SOURCES_SRC6[s])) && categorieParRayon(SOURCES_SRC6.lemobilier, ["rayon inconnu"]) === null);
check("rayons propres à chaque enseigne", categorieParRayon(SOURCES_SRC6.istyle, ["Mac"]) === "High-Tech" && categorieParRayon(SOURCES_SRC6.playstore, ["consoles ps5"]) === "Gaming" && categorieParRayon(SOURCES_SRC6.lemobilier, ["canapes lemobilierma"]) === "Maison" && categorieParRayon(SOURCES_SRC6.mojaa, ["Chaussures de course"]) === "Mode");

console.log("SRC-6 — registre, workflow, interrupteur, migration");
{
  const yml = readFileSync(join(RACINE, ".github", "workflows", "pipeline-quotidien.yml"), "utf8");
  const pkg = JSON.parse(readFileSync(join(ICI, "..", "package.json"), "utf8"));
  const sql = readFileSync(join(RACINE, "packages", "db", "migrations", "0055_src6_sources_neuf.sql"), "utf8");
  check("cinq sources, distinctes de SRC-5, toutes lues par un collecteur", SLUGS_SRC6.length === 5 && SLUGS_SRC6.every((s) => !(s in SOURCES_SRC5) && (s === "decathlon" || s in SOURCES_COLLECTEUR)));
  check("publication, étapes, hôtes, script npm et règle des disparus pour chacune", SLUGS_SRC6.every((s) => SOURCES_CRON.includes(s) && ETAPES_SOURCES[s] && HOTES_SOURCES[s] && pkg.scripts[`scraper-${s}`] && REGLES[s]));
  const attendues = lireSourcesAttendues(yml.match(/SOURCES_ATTENDUES: >-\n([\s\S]*?)\n\njobs:/)?.[1]);
  check("les cinq sont attendues, après les 18 premières", attendues.slice(18, 23).join() === SLUGS_SRC6.join());
  check("budgets de lecture : 17 min au plus pour les cinq", SLUGS_SRC6.reduce((t, s) => t + SOURCES_SRC6[s].budgetMs, 0) <= 17 * 60_000);
  check("migration : enseignes, motif et cause", ["'iStyle'", "'Playstore'", "'Le Mobilier'", "'Mojaa'", "'non_neuf'", "'produit_pirate'", "'coupee'"].every((x) => sql.includes(x)));

  // Interrupteur : la commande RÉELLE de chaque étape est jouée par bash, avec un faux « pnpm » qui note ses arguments.
  const commande = (s) => {
    const bloc = yml.slice(yml.indexOf(`id: scraping_${s}\n`));
    return bloc.slice(bloc.indexOf("run: |\n") + 7, bloc.indexOf("\n      - name:")).replace(/^ {10}/gm, "");
  };
  const jouer = (s, coupees) => {
    const script = `pnpm() { echo "PNPM $*" >&2; }\n${commande(s)}`;
    try {
      return { code: 0, sortie: execFileSync("bash", ["-c", `{ ${script}\n} 2>&1`], { env: { ...process.env, SOURCES_COUPEES: coupees, GITHUB_OUTPUT: "/dev/null" } }).toString() };
    } catch (err) {
      return { code: err.status, sortie: String(err.stdout) };
    }
  };
  const coupee = (s, v) => {
    const r = jouer(s, v);
    return r.code === 0 && r.sortie.includes(`enregistrer-echec-scraping ${s} coupee`) && !r.sortie.includes(`run scraper-${s}`);
  };
  check("source coupée : aucun lancement du collecteur, cause « coupee » enregistrée, étape verte", SLUGS_SRC6.every((s) => coupee(s, s)));
  check("liste avec espaces : plusieurs sources coupées", coupee("mojaa", "istyle, mojaa") && coupee("istyle", "istyle, mojaa"));
  check("les autres continuent, liste vide ou nom voisin compris", !coupee("decathlon", "mojaa") && jouer("decathlon", "mojaa").sortie.includes("run scraper-decathlon") && !coupee("mojaa", "") && !coupee("mojaa", "mojaa2"));
  const sources = evaluerSources({ attendues: ["mojaa", "kiabi"], lignes: [{ source: "mojaa", cause: "coupee", inseres: 0, interrompu: null }, { source: "kiabi", cause: "ok", inseres: 1, interrompu: false }] });
  check("message de fin de run : coupée n'est pas un échec", statutRun(sources) === "complet" && sources[0].detail === "coupée par l'interrupteur");
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
