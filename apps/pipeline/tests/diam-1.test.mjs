// DIAM-1 (81ᵉ amendement) : prix hors taxe refusés, expirations bloquées tranchées le même jour, « parapharmacie » chez
// Decathlon. Fiches et accueil Diamantine : pages réelles lues le 31/12/2026, réduites aux blocs utiles. Aucun réseau.
import { readFileSync } from "node:fs";
import { MOTIF_HORS_TAXE, offreHorsTaxe, semblePrixHorsTaxe } from "@fidwastafid/ingestion/lib/prixTtc.mjs";
import { SOURCES_SRC5 } from "../_lib/sourcesSrc5.mjs";
import { parsePrestashop } from "../_lib/collecteSrc5.mjs";
import { lirePrestashopTtc } from "../_lib/lecteursProduit.mjs";
import { collecter, entetes, ligneHorsTaxe } from "../scraper-src5.mjs";
import { motifRejet, pageEstDecathlon } from "../scraper-decathlon.mjs";
import { evaluer, messageAlerte, messageReportees, PLAFOND_VERIFICATIONS, selectionner } from "../_lib/verifierDisparus.mjs";

let echecs = 0;
function check(nom, condition, detail) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!condition) echecs++;
}
const lire = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");
const leve = (f) => {
  try {
    f();
    return null;
  } catch (e) {
    return e.message;
  }
};
const cfg = SOURCES_SRC5.diamantine;
const LISTE = lire("src5/diamantine-liste.html");
const PLEINE = lire("diam-1/diamantine-fiche-georgina-23.html");
const PROMO = lire("diam-1/diamantine-fiche-rita-26.html");
/** La même page telle que le site la sert sans taxe : chaque prix affiché divisé par 1,2, arrondi au centime. */
const sansTaxe = (html, pays) =>
  html
    .replace(/\d[\d  ]*,\d{2}(?=(?:&nbsp;| |\s)MAD)/g, (t) => (Number(t.replace(/[^\d,]/g, "").replace(",", ".")) / 1.2).toFixed(2).replace(".", ","))
    .replace(/(price-value['"] content=")([\d.]+)/g, (_, a, p) => a + (Number(p) / 1.2).toFixed(2))
    .replace(/(product:price:amount" content=")([\d.]+)/g, (_, a, p) => a + (Number(p) / 1.2).toFixed(6))
    .replace("country-ma", `country-${pays}`);

console.log("DIAM-1 — reconnaître un prix hors taxe, sans jamais le convertir");
check("665,83, 415,83, 382,50 et 4 165,83 : hors taxe", [665.83, 415.83, 382.5, 4165.83].every(semblePrixHorsTaxe));
check("799, 499, 459, 4 999, 3 499,30, 80,70 et 349,50 : non", ![799, 499, 459, 4999, 3499.3, 80.7, 349.5].some(semblePrixHorsTaxe));
check("absent, nul ou illisible : non", ![null, undefined, 0, "x"].some(semblePrixHorsTaxe));
check("offre en ligne : le prix plein décide, Diamantine seulement", offreHorsTaxe({ source: "diamantine", prix_promo: "2916.08", prix_normal: "4165.83" }) && offreHorsTaxe({ source: "diamantine", prix_promo: "382.50", prix_normal: null }) && !offreHorsTaxe({ source: "diamantine", prix_promo: "3499.30", prix_normal: "4999.00" }) && !offreHorsTaxe({ source: "kiabi", prix_promo: "199.75", prix_normal: "665.83" }));

console.log("DIAM-1 — en-tête de langue");
check("Diamantine : pas d'Accept-Language ; les autres sources gardent le leur", !("Accept-Language" in entetes("text/html", cfg)) && entetes("text/html", SOURCES_SRC5.excellence)["Accept-Language"] === "fr-FR,fr;q=0.9");
check("Diamantine est la seule source concernée", Object.entries(SOURCES_SRC5).filter(([, c]) => c.prixTtcExige).map(([s]) => s).join() === "diamantine");

console.log("DIAM-1 — liste");
{
  const p = (html) => parsePrestashop(html, "diamantine", cfg, cfg.entrees[0]);
  const bonne = p(LISTE);
  check("page toutes taxes comprises : offres et relevés lus", bonne.deals.length > 0 && bonne.releves.length > 0 && !bonne.horsTaxe);
  for (const [nom, html] of [
    ["pays France, prix hors taxe", sansTaxe(LISTE, "fr")],
    ["pays Maroc mais prix hors taxe", sansTaxe(LISTE, "ma")],
    ["pays France, prix ronds", LISTE.replace("country-ma", "country-fr")],
    ["pays absent", LISTE.replace("country-ma", "")],
  ]) {
    const r = p(html);
    check(`${nom} : rien n'est rendu, motif ${MOTIF_HORS_TAXE}`, r.deals.length === 0 && r.releves.length === 0 && r.horsTaxe === r.lus && r.lus > 0 && r.rejets.every((x) => x.raison === MOTIF_HORS_TAXE), r);
  }
  const autre = SOURCES_SRC5.excellence;
  check("autres sources PrestaShop : aucun contrôle ajouté", parsePrestashop(lire("src5/excellence-liste.html"), "excellence", autre, autre.entrees[0]).deals.length > 0);
  const journal = [];
  const etat = await collecter("diamantine", cfg, { lire: async () => sansTaxe(LISTE, "fr"), budget: { epuise: () => false }, journaliser: (l) => journal.push(l) });
  check("collecte : aucune offre, aucun relevé, aucune expiration par absence, dit au journal", etat.deals.length === 0 && etat.releves.length === 0 && etat.plafond && etat.horsTaxe === etat.lus && journal.some((l) => l.includes(MOTIF_HORS_TAXE)));
  check("message Discord : nombre et motif", ligneHorsTaxe("diamantine", 44).includes("44 produit(s)") && ligneHorsTaxe("diamantine", 44).includes(MOTIF_HORS_TAXE));
}

console.log("DIAM-1 — fiche");
{
  check("fiche réelle au prix plein : 799, sans prix barré", JSON.stringify(lirePrestashopTtc(PLEINE)) === JSON.stringify({ disponible: true, prix: 799, barre: null }));
  check("fiche réelle en promotion : 3 499,30 au lieu de 4 999", JSON.stringify(lirePrestashopTtc(PROMO)) === JSON.stringify({ disponible: true, prix: 3499.3, barre: 4999 }));
  check("la même fiche hors taxe : refusée", leve(() => lirePrestashopTtc(sansTaxe(PROMO, "fr"))) === MOTIF_HORS_TAXE && leve(() => lirePrestashopTtc(sansTaxe(PROMO, "ma"))) === MOTIF_HORS_TAXE);
  const sansMetas = (h) => h.replace(/<meta[^>]*>/g, "");
  check("sans les deux prix de la page : le libellé TTC suffit, sauf prix ou pays contraire", lirePrestashopTtc(sansMetas(PROMO)).prix === 3499.3 && leve(() => lirePrestashopTtc(sansMetas(sansTaxe(PROMO, "ma")))) === MOTIF_HORS_TAXE && leve(() => lirePrestashopTtc(sansMetas(PROMO).replace("country-ma", "country-fr"))) === MOTIF_HORS_TAXE);
  check("ni les deux prix ni le libellé : refusée", leve(() => lirePrestashopTtc(sansMetas(PROMO).replace("TTC", ""))) === MOTIF_HORS_TAXE);
}

console.log("DIAM-1 — expirations bloquées, tranchées le même jour");
const offre = (i, o = {}) => ({ id: String(i), public_id: `d${i}`, source: "diamantine", lien: `https://diamantine.com/fr/djellaba/${700 + i}-1-essai.html`, soumis: false, age: 1, prix: 199.75, prix_promo: "199.75", prix_normal: "665.83", categorie: "Mode", ...o });
const page = (texte) => async (url) => ({ code: 200, urlFinale: url, texte });
const vingtQuatre = Array.from({ length: 24 }, (_, i) => offre(i, { prix: 399, prix_promo: "399.00", prix_normal: "799.00" }));
const toutes = new Set(vingtQuatre.map((d) => d.public_id));
const compte = (r, d) => r.verifications.filter((v) => v.decision === d).length;
{
  const s = selectionner(vingtQuatre, { bloquees: toutes });
  check("24 offres d'un jour, 24 expirations bloquées : 24 candidates le jour même", s.candidats.length === 24 && s.candidats.every((d) => d.motif_jour === "expiration_bloquee"));
  check("les mêmes sans blocage : aucune candidate avant 2,5 jours", selectionner(vingtQuatre).candidats.length === 0);
  const r = await evaluer(s, { ouvrirUrl: page(PLEINE) });
  check("24 fiches au prix plein : les 24 expirent", compte(r, "promo_terminee") === 24 && !r.sources.diamantine.bloquee, r.sources);
  check("message : 24 expirations, aucune douteuse", messageAlerte(r.sources).includes("24 expiration(s)") && !messageAlerte(r.sources).includes("sans fiche lisible"));

  const vieilles = selectionner(vingtQuatre.map((d) => ({ ...d, age: 2.2 })), { bloquees: toutes });
  const r2 = await evaluer(vieilles, { ouvrirUrl: page(PLEINE) });
  check("aucun témoin possible : les fiches lues suffisent, les 24 expirent", vieilles.temoins.size === 0 && compte(r2, "promo_terminee") === 24 && messageAlerte(r2.sources).includes("24 expiration(s)"), r2.sources);
  const r2b = await evaluer(vieilles, { ouvrirUrl: async (url) => ({ code: 404, urlFinale: url }) });
  check("24 fiches en 404 sans témoin : rien n'expire, alerte", compte(r2b, "bloque_garde_fou") === 24 && r2b.sources.diamantine.bloqueesDouteuses === 24 && messageAlerte(r2b.sources).includes("0 expiration(s)"));

  for (const [nom, ouvrirUrl] of [
    ["site injoignable", async () => ({ erreur: "délai dépassé", laisse: true })],
    ["erreur 500", async (url) => ({ code: 500, urlFinale: url })],
    ["fiche hors taxe", page(sansTaxe(PLEINE, "fr"))],
    ["bloc prix sans prix", page(PLEINE.replace(/content="799"/g, "").replace(/799,00/g, "—"))],
  ]) {
    const k = await evaluer(s, { ouvrirUrl });
    const m = messageAlerte(k.sources) ?? "";
    check(`panne de lecture (${nom}) : aucune n'expire, alerte`, compte(k, "inconclusif") === 24 && m.includes("0 expiration(s)") && m.includes("24 expiration(s) prévue(s) sans fiche lisible"), [k.sources, m]);
    if (nom === "fiche hors taxe") check("fiche hors taxe : motif au message", m.includes(MOTIF_HORS_TAXE));
  }
  const ancienne = await evaluer(selectionner([offre(1, { age: 40 })], { bloquees: new Set(["d1"]) }), { ouvrirUrl: async (url) => ({ code: 500, urlFinale: url }) });
  check("illisible depuis plus de 21 jours : conservée si l'expiration vient d'être bloquée", ancienne.verifications[0].decision === "inconclusif");

  const melange = await evaluer(s, { ouvrirUrl: async (url) => (url.includes("/700-") ? { erreur: "coupure" } : { code: 200, urlFinale: url, texte: url.includes("/701-") ? PLEINE.replaceAll('content="799"', 'content="399"').replace('content="665.833333"', 'content="332.5"') : PLEINE }) });
  check("une fiche illisible et une fiche au même prix sont conservées, les 22 autres expirent, alerte pour la première", compte(melange, "promo_terminee") === 22 && compte(melange, "conserve") === 1 && compte(melange, "inconclusif") === 1 && melange.sources.diamantine.bloqueesDouteuses === 1, melange.sources);
}
{
  const vieux = Array.from({ length: PLAFOND_VERIFICATIONS }, (_, i) => offre(1000 + i, { age: 10, prix_normal: "799.00" }));
  const s = selectionner([...vieux, ...vingtQuatre], { bloquees: toutes });
  check("plafond : les offres du jour passent d'abord, le reste est reporté et dit", s.candidats.length === PLAFOND_VERIFICATIONS && s.candidats.slice(0, 24).every((d) => d.motif_jour) && s.auDela.diamantine === 24 && messageReportees(s).includes("diamantine 24"));
  let t = 0;
  const r = await evaluer(selectionner(vingtQuatre, { bloquees: toutes }), { ouvrirUrl: async (url) => ((t += 60_000), { code: 200, urlFinale: url, texte: PLEINE }), maintenant: () => t });
  check("durée : 12 minutes au plus pour le site, le reste demain et dit", r.verifications.length === 12 && r.horsBudget.diamantine === 12 && messageReportees(r).includes("diamantine 12"));
  const n = selectionner([offre(1, { lien: null }), offre(2, { soumis: true })], { bloquees: new Set(["d1", "d2"]) });
  check("offre bloquée sans lien : comptée à part ; soumission jamais concernée", JSON.stringify(n.nonVerifiables) === '{"diamantine":1}' && n.candidats.length === 0);
}

console.log("DIAM-1 — offres déjà en ligne hors taxe");
{
  const s = selectionner([offre(1), offre(2, { prix: 2916.08, prix_promo: "2916.08", prix_normal: "4165.83" }), offre(3, { prix: 3499.3, prix_promo: "3499.30", prix_normal: "4999.00" })]);
  check("les deux offres hors taxe sont relues dès le lendemain, celle au bon prix attend son tour", s.candidats.map((d) => d.public_id).sort().join() === "d1,d2");
  const r = await evaluer(s, { ouvrirUrl: async (url) => ({ code: 200, urlFinale: url, texte: url.includes("/701-") ? PLEINE : PROMO }) });
  const de = (id) => r.verifications.find((v) => v.deal.public_id === id);
  check("prix plein chez l'enseigne : expirée", de("d1").decision === "promo_terminee");
  check("vraie promotion : prix corrigé, 3 499,30 au lieu de 4 999", de("d2").decision === "prix_mis_a_jour" && de("d2").offre.prix === 3499.3 && de("d2").offre.barre === 4999);
}

console.log("DIAM-1 — Decathlon");
{
  // Extrait du journal de la collecte du 31/12/2026, page 76, rejetée à tort.
  const reel = `<title>promotion Maroc - Decathlon</title>{"price":"100MAD","position":"6","idProductAttribute":188199,"idProduct":324531,"nature":"parapharmacie","sellerName":"Decathlon","fulfillerName":"Decathlon"},"rating":{"score":4.75,`;
  check("produit vendu par Decathlon, nature « parapharmacie » : page acceptée", motifRejet(reel) === null);
  check("même nature, autre vendeur : rejetée", !pageEstDecathlon(reel.replace('"sellerName":"Decathlon"', '"sellerName":"Autre"')));
  check("vendeur dont le nom commence par Decathlon : rejetée", !pageEstDecathlon(reel.replace('"sellerName":"Decathlon"', '"sellerName":"Decathlon Pharma"')));
  check("vraie page d'un autre site (fiche Diamantine réelle) : rejetée", !pageEstDecathlon(PROMO) && !pageEstDecathlon(LISTE));
  // Pollution de cache : titre Decathlon, contenu d'un autre. Aucune vraie page de ce genre n'a été gardée : page construite.
  const polluee = (corps) => `<title>promotion Maroc - Decathlon</title>${corps}`;
  check("titre Decathlon, contenu d'un autre site : rejetée", ['<a href="https://universparadiscount.ma/">', "<h1>Parapharmacie</h1>", "Doppelherz", "PrestaShop-9f2cb8=abc", '{"nature":"parapharmacie"}'].every((c) => !pageEstDecathlon(polluee(c))));
  const melee = motifRejet(`${reel}<a>Parapharmacie en ligne</a>`);
  check("produit Decathlon ET signe ailleurs : rejetée, extrait du journal au bon endroit", melee?.includes("<a>Parapharmacie en ligne</a>"), melee);
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nDIAM-1 : tout est vert");
