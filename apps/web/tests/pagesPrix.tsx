import { mock } from "node:test";
import { readFileSync } from "node:fs";
import { prerender } from "react-dom/static";
import type { ReactElement } from "react";
import type { Metadata } from "next";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import type { OffrePrix } from "../src/app/api/v1/_lib/pagesPrix.js";
import { RELEVE } from "./donnees/titresPrix.js";

/**
 * Pages prix (lot SEO-9, amendement 66) : sélections et tailles sur la liste réelle du 24/12/2026,
 * vraies pages rendues avec 0, 1, 4, 5 offres et la liste complète, CSP, accessibilité, liens.
 */
const simuler = (chemin: string, exports: Record<string, unknown>) =>
  mock.module(new URL(chemin, import.meta.url).href, { namedExports: exports });

type Offres = Record<string, OffrePrix[]>;
let offres: Offres = {};
simuler("../src/components/SiteHeader.tsx", { SiteHeader: () => null });
simuler("../src/components/SiteFooter.tsx", { SiteFooter: () => null });
simuler("../src/components/JsonLd.tsx", {
  JsonLd: ({ donnees }: { donnees: unknown }) => (
    <script type="application/ld+json" nonce="n" dangerouslySetInnerHTML={{ __html: JSON.stringify(donnees) }} />
  ),
});
simuler("../src/app/polices.ts", { CLASSE_ANTON: "anton" });
simuler("../src/app/api/v1/_lib/pagesPrix.ts", {
  fetchOffresPrix: async (p: string) => offres[p] ?? [],
  fetchPagesPrix: async () => offres,
});

const R = await import("../src/lib/pagesPrix.js");
const { produitPourRecherche } = await import("../src/lib/pagesPrixRecherche.js");
const { PRODUITS_PRIX, RECHERCHES_PRIX } = await import("../content/prixLiens.js");
const { VoirAussiPrix } = await import("../src/components/VoirAussiPrix.js");
const { default: Page, generateMetadata } = await import("../src/app/prix/[produit]/page.js");
const { entreesPrix } = await import("../src/lib/sitemap.js");
const { ANNEXE_EQUIVALENTS } = await import("../src/lib/recherche/equivalents.js");
const { normaliserTexte } = await import("../src/lib/recherche/normalisation.js");

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail: unknown = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "  ok  -" : "FAIL  -"} ${label}${ok || detail === "" ? "" : ` : ${JSON.stringify(detail)}`}`);
}
const egal = (label: string, a: unknown, b: unknown) => check(label, JSON.stringify(a) === JSON.stringify(b), { obtenu: a, attendu: b });
const compter = (s: string, motif: RegExp) => (s.match(motif) ?? []).length;

let n = 0;
const enOffre = ([prixPromo, titre]: [number, string]): OffrePrix => {
  const id = String(++n).padStart(4, "0").replace(/[01]/g, (c) => (c === "0" ? "a" : "b"));
  return {
    publicId: `prix${id}xy`, titre, prixPromo, prixNormal: prixPromo + 100, enseigneNom: n % 2 ? "Biougnach" : "Carrefour",
    lien: "https://exemple.invalid/p", photo: true, vuLe: "2026-12-24T17:00:00.000Z", updatedAt: "2026-12-23T08:00:00.000Z",
    taille: null, tuile: null,
  };
};

console.log("sélections sur la liste réelle du 24/12/2026");
const ATTENDU = {
  // 53 de référence + 3 Taurus « AIR FRY » que la recherche ne rend pas.
  "air-fryer": { total: 56, tuiles: [2, 18, 31], sans: 5, aberrantes: 0 },
  "lave-vaisselle": { total: 46, tuiles: [21, 14, 6], sans: 5, aberrantes: 0 },
  "machine-a-laver": { total: 97, tuiles: [24, 52, 21], sans: 0, aberrantes: 0 },
} as const;
const tous = [...new Map(Object.values(RELEVE).flat().map((o) => [`${o[0]} ${o[1]}`, o])).values()];
const reelles: Offres = {};
for (const p of PRODUITS_PRIX) {
  const source = p === "air-fryer" ? [...RELEVE[p], ...RELEVE.horsRecherche] : RELEVE[p];
  const s = R.selectionner(p, source.map(enOffre));
  reelles[p] = s.offres;
  egal(`${p} : total`, s.offres.length, ATTENDU[p].total);
  egal(`${p} : tuiles`, R.TAILLES.map((t) => s.offres.filter((o) => o.tuile === t).length), ATTENDU[p].tuiles);
  egal(`${p} : sans taille lisible`, s.offres.filter((o) => o.taille === null).length, ATTENDU[p].sans);
  egal(`${p} : prix aberrants`, s.aberrantes.length, ATTENDU[p].aberrantes);
  check(`${p} : triées par prix`, s.offres.every((o, i) => i === 0 || o.prixPromo >= s.offres[i - 1]!.prixPromo));
}
check("aucun titre réel n'appartient à deux pages", tous.every(([, t]) => PRODUITS_PRIX.filter((p) => R.estAppareil(p, t)).length < 2));

console.log("titres écartés et gardés");
const ECARTES = [
  ...["MICRO ONDE MIDEA 23L AVEC OPTION AIR FRYER NOIR", "Friteuse en Granite avec Panier Manche en Bois 26cm"],
  ...["Pastilles Lave-vaisselle Tout-En-1 Plus Original Fairy 30 unités.", "Kaibibi - Poupée avec machine à laver"],
  "PACK ELECTROMENAGER : REFRIGERATEUR DP405 405L + MACHINE A LAVER 842S 6KG + PLAQUE DE CUISSON INOX EX410 4 FEUX",
  ...["Papier cuisson pour air fryer 50 pièces", "Détergent lave-vaisselle 1L", "Poêle à frire 28 cm", "Lessive machine à laver 3 kg"],
  ...["Friteuse 3L 2000W inox", "Support machine à laver", "Moule silicone air fryer", "Air fryer 5L + grille pain", "Sèche-linge 8 kg"],
];
for (const t of ECARTES) egal(`écarté : ${t}`, R.produitPourTitre(t), null);
const GARDES: [string, string][] = [
  ["LAVE VAISSELLES ENCASTRABLE CANDY 13C", "lave-vaisselle"],
  ["MACHINE A LAVER BOSCH 7KG 1200TR ENCASTRABLE BLANC", "machine-a-laver"],
  ["LAVANTE-SÉCHANTE BEKO 10KG/7KG 1400T DARK SILVER", "machine-a-laver"],
  ["Friteuse Air Fryer Flex Dual Easy Fry Noir 9L + Hachoir Manuel Tefal 500 ml", "air-fryer"],
  ["AIR FRY TAURUS TOWER DOUBLE 11LT 2800W", "air-fryer"],
];
for (const [t, p] of GARDES) egal(`gardé : ${t}`, R.produitPourTitre(t), p);

console.log("tailles");
const TAILLE: [(t: string) => number | null, string, number | null][] = [
  [R.lireLitres, "AIR FRYER LACOR DUPLOAIR 4 Lx 2", 8],
  [R.lireLitres, "Air fryer 4 Lx2", 8],
  [R.lireLitres, "AIR FRYER SCHNEIDER DUAL 4L+4L NOIR", 8],
  [R.lireLitres, "FRITEUSE AIR FRYER 4,5L 1350W DIGITAL SFR 4550BK SENCOR", 4.5],
  [R.lireLitres, "FRITEUSE AIR FRYER HAIER XL11LITRES 8IN1", 11],
  [R.lireLitres, "Friteuse Air Fryer Tefal 9L + Hachoir 500 ml", 9],
  [R.lireLitres, "FRITEUSE SEVERIN SANS HUILE 1500W", null],
  [R.lireLitres, "FRITEUSE SANS HUILE AIR FRY 1000W AF-A1-2000 AZATECH", null],
  [R.lireCouverts, "LAVE VAISSELLES WHIRLPOOL 15CV A+++ 6E SENS IX", 15],
  [R.lireCouverts, "LAVE VAISSELLES ENCASTRABLE CANDY 13C", 13],
  [R.lireCouverts, "LAVE VAISSELLES BOSCH 14 C Series 6, free-standing dishwasher,", 14],
  [R.lireCouverts, "Lave-Vaisselle beko 4 Prg, 49db,13 pl. setting Silver A++", 13],
  [R.lireCouverts, "LAVE VAISSELLE BEKO 8 PRG CVRT INOX", null],
  [R.lireCouverts, "LAVE-VAISSELLE ARTHURE MARTIN POSE LIBRE 45 CM, INOX", null],
  [R.lireKilos, "LAVANTE-SÉCHANTE BEKO 10KG/7KG 1400T", 10],
  [R.lireKilos, "MACHINE A LAVER ARTHUR MARTIN SECHANTE 8/5KG 1200TR", 8],
  [R.lireKilos, "Lave-Linge Bespoke AI EcoBubble9 kg -", 9],
  [R.lireKilos, "MACHINE A LAVER 10 KG 1200 TOURS GRIS KFL-10.1-SK-V", 10],
  [R.lireKilos, "MACHINE A LAVER LG FRONTALE 10.5 1400T INOX", 10.5],
  [R.lireKilos, "MACHINE A LAVER WW70T3010BS 1200 TOURS", null],
];
for (const [lire, t, v] of TAILLE) egal(`${t} = ${v}`, lire(t), v);
egal("bornes air fryer", [4.9, 5, 6.9, 7].map(R.REGLES["air-fryer"].tuile), ["petite", "moyenne", "moyenne", "grande"]);
egal("bornes couverts (9 hors tuile)", [9, 12, 13, 14, 15].map(R.REGLES["lave-vaisselle"].tuile), [null, "petite", "petite", "moyenne", "grande"]);
egal("bornes kilos", [7, 7.5, 8, 9.5, 10].map(R.REGLES["machine-a-laver"].tuile), ["petite", "petite", "moyenne", "moyenne", "grande"]);

console.log("chiffres");
const aberrants = (prix: number[]) => R.selectionner("air-fryer", prix.map((x) => enOffre([x, "Air fryer 5L"]))).aberrantes.map((o) => o.prixPromo);
egal("399 DH pour une médiane de 1 249 : gardée", aberrants([399, 1249, 1249]), []);
egal("juste sous le quart de la médiane : retirée ; juste au quart : gardée", aberrants([299, 300, 1200, 1200, 1200]), [299]);
egal("liste réelle : l'air fryer à 399 DH est le moins cher de la page", reelles["air-fryer"]![0]!.prixPromo, 399);
egal("médiane basse", R.mediane([1, 2, 3, 4]), 2);
egal("tranches", R.repartition("air-fryer", [799, 800, 1199.5, 1200, 1999, 2000, 9000]), [1, 2, 1, 1, 2]);
egal("filtre inconnu ignoré", [R.lireTaille("grande"), R.lireTaille("x"), R.lireTaille(undefined)], ["grande", null, null]);
egal("?voir= borné", ["24", "13", "-1", "abc", "99999"].map(R.lireVoir), [24, 24, 12, 12, 960]);
egal("dates", [R.dateEnLettres("2026-12-24T17:00:00Z"), R.dateEnLettres("2027-01-01T00:00:00Z", true)], ["24 décembre", "1er janvier 2027"]);

console.log("recherche du site");
const annexe = (nom: string) => {
  const [droite, gauche] = ANNEXE_EQUIVALENTS.split("\n").find((l) => l.startsWith(`${nom} >`))!.split(">")[1]!.split("<");
  return [droite!.split(",")[0]!, ...gauche!.split(",")].map((m) => normaliserTexte(m)).sort();
};
for (const [p, nom] of [["air-fryer", "Friteuse sans huile"], ["lave-vaisselle", "Lave-vaisselle"], ["machine-a-laver", "Lave-linge"]] as const) {
  const manquants = annexe(nom).filter((m) => produitPourRecherche(m) !== p);
  egal(`${p} : tous les équivalents de l'amendement 61 mènent à la page`, manquants, []);
  check(`${p} : chaque expression mène à sa page`, RECHERCHES_PRIX[p].every((m) => produitPourRecherche(m) === p));
}
for (const [q, p] of [["Air Fryer Philips", "air-fryer"], ["lave-linge 8 kg", "machine-a-laver"], ["LAVE-VAISSELLE", "lave-vaisselle"], ["machine à laver", "machine-a-laver"], ["", null], ["télévision", null], ["pastilles lave-vaisselle", null], ["machine à café", null], ["linge de lit", null]] as const)
  egal(`« ${q} »`, produitPourRecherche(q), p);

console.log("pages rendues");
const ROUTEUR = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
const p = <T,>(v: T) => Promise.resolve(v);
async function html(element: ReactElement): Promise<string> {
  const { prelude } = await prerender(<AppRouterContext.Provider value={ROUTEUR as never}>{element}</AppRouterContext.Provider>);
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "").replace(/\u202f/g, " ").replace(/&#x27;/g, "'");
}
const rendre = async (produit: string, q: Record<string, string> = {}) => html(await Page({ params: p({ produit }), searchParams: p(q) }));
const meta = (produit: string): Promise<Metadata> => generateMetadata({ params: p({ produit }), searchParams: p({}) });
const cartes = (h: string) => compter(h, /<article/g);
const visibles = (h: string) => compter(h, /<li id="promo-\d+">/g);
const noindex = async (produit: string) => JSON.stringify((await meta(produit)).robots ?? null);

offres = reelles;
for (const produit of PRODUITS_PRIX) {
  const h = await rendre(produit);
  const { total, tuiles } = ATTENDU[produit];
  egal(`${produit} : toutes les offres dans le HTML, 12 visibles`, [cartes(h), visibles(h)], [total, 12]);
  check(`${produit} : bouton « Voir les ${total} promos »`, h.includes(`>Voir les ${total} promos<`));
  check(`${produit} : nombre par tuile`, tuiles.every((x) => h.includes(`<span class="px-tuile-nb">${x} promos</span>`)));
  check(`${produit} : « Combien prévoir ? », graphique décrit`, h.includes("Combien prévoir ?") && /role="img" aria-label="Nombre de promos par prix : \d+ à moins de/.test(h));
  check(`${produit} : suite sans JavaScript`, h.includes(`href="/prix/${produit}?voir=24#promo-13"`));
  check(`${produit} : titre, « au Maroc » insécable`, /<h1[^>]*>.*<span class="px-insecable">au Maroc<\/span><\/h1>/.test(h));
  check(`${produit} : titres d'offres, 3 lignes puis 2 dès 640 px`, compter(h, /<h3 class="line-clamp-3 sm:line-clamp-2">/g) === total);
  check(`${produit} : aucun attribut style, aucun gestionnaire en ligne (CSP)`, !/\sstyle=|\son[a-z]+=/.test(h));
  check(`${produit} : un seul h1, aucun niveau de titre sauté`, compter(h, /<h1/g) === 1 && !/<h[4-6]/.test(h));
  check(`${produit} : images avec alt et dimensions`, (h.match(/<img[^>]*>/g) ?? []).every((i) => /alt=/.test(i) && /width="\d+"/.test(i) && /height="\d+"/.test(i)));
  const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  check(`${produit} : identifiants uniques, étiquettes résolues`, new Set(ids).size === ids.length && [...h.matchAll(/aria-labelledby="([^"]+)"/g)].every((m) => ids.includes(m[1])));
  check(`${produit} : arabe avec lang et dir`, /<p lang="ar-MA" dir="rtl"/.test(h) && (h.includes("شوف الدييل") ? /lang="ar-MA"[^>]*>شوف الدييل/.test(h) : false));
  egal(`${produit} : guides en nouvel onglet`, compter(h, /target="_blank" rel="noopener" class="px-lien"/g), 2);
  const jsons = [...h.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));
  egal(`${produit} : données structurées`, jsons.map((j) => j["@type"]), ["BreadcrumbList", "ItemList"]);
  egal(`${produit} : ItemList complète`, jsons[1].itemListElement.length, total);
  check(`${produit} : pas de balisage FAQ`, !h.includes("FAQPage"));
  egal(`${produit} : indexable`, await noindex(produit), "null");
  egal(`${produit} : canonique sans paramètre`, (await meta(produit)).alternates?.canonical, `/prix/${produit}`);

  const f = await rendre(produit, { taille: "moyenne" });
  egal(`${produit} : filtre`, [cartes(f), compter(f, /aria-current="true"/g)], [tuiles[1], 1]);
  check(`${produit} : « Voir toutes les tailles » avec un filtre seulement`, f.includes("Voir toutes les tailles") && !h.includes("Voir toutes les tailles"));
  check(`${produit} : chiffres inchangés par le filtre`, f.includes(`>Voir les ${total} promos<`));
  egal(`${produit} : ?voir=24`, visibles(await rendre(produit, { voir: "24" })), 24);
}
check("air fryer filtré : phrase validée", (await rendre("air-fryer", { taille: "petite" })).includes("2 promos, moins de 5 litres, de la moins chère à la plus chère."));
check("bloc arabe : machine à laver seulement", (await rendre("machine-a-laver")).includes("px-bloc-arabe") && !(await rendre("air-fryer")).includes("px-bloc-arabe"));

for (const nb of [0, 1, 4, 5]) {
  offres = Object.fromEntries(PRODUITS_PRIX.map((x) => [x, reelles[x]!.slice(0, nb)]));
  const h = await rendre("machine-a-laver");
  egal(`${nb} offre(s) : robots`, await noindex("machine-a-laver"), nb < 5 ? '{"index":false,"follow":true}' : "null");
  egal(`${nb} offre(s) : sitemap`, entreesPrix(offres as never).length, nb < 5 ? 0 : 3);
  egal(`${nb} offre(s) : « Combien prévoir ? »`, h.includes("Combien prévoir ?"), nb >= 5);
  egal(`${nb} offre(s) : cartes`, cartes(h), nb);
  egal(`${nb} offre(s) : ligne de mise à jour`, h.includes("Dernière mise à jour : 24 décembre 2026."), nb > 0);
  check(`${nb} offre(s) : ni « Charger plus », ni NaN, ni Infinity, ni undefined`, !/Charger plus|NaN|Infinity|undefined|null/.test(h));
  if (nb === 0) check("0 offre : ni bouton, ni tuile, ni prix, ni liste", !/px-appel|px-tuile|id="promos"|>dès<|Prix à partir de|ItemList/.test(h) && h.includes("Bien choisir"));
  if (nb === 1) check("1 offre : singulier", h.includes(">Voir la promo<") && h.includes("1 enseigne. Mis à jour") && h.includes("1 promo, de la moins chère") && !h.includes("1 promos"));
}
offres = reelles;
egal("sitemap : lastmod = modification d'une offre montrée", entreesPrix(offres as never)[0]!.lastmod, "2026-12-23T08:00:00.000Z");
offres = { "air-fryer": reelles["air-fryer"]!.filter((o) => o.tuile !== "petite") };
const sansPetite = await rendre("air-fryer", { taille: "petite" });
check("tuile sans offre : non affichée, son filtre est ignoré", !sansPetite.includes("Moins de 5 litres") && cartes(sansPetite) === offres["air-fryer"]!.length);
check("produit inconnu : 404", await rendre("four").then(() => false, (e: { digest?: string }) => String(e.digest).includes("404")));

console.log("liens depuis les autres pages");
const lien = await html(<VoirAussiPrix produits={PRODUITS_PRIX} />);
egal("« Voir aussi » : trois liens", [...lien.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), PRODUITS_PRIX.map((x) => `/prix/${x}`));
egal("aucun produit : rien", await html(<VoirAussiPrix produits={[]} />), "");

console.log("feuille de style");
const css = readFileSync(new URL("../src/app/prix/prix.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const selecteurs = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim()).filter((s) => !s.startsWith("@") && !/^(\d+%|from|to)/.test(s));
egal("sélecteurs tous préfixés px-", selecteurs.flatMap((s) => s.split(",")).filter((s) => !s.includes(".px-")), []);
check("vapeur coupée si le visiteur refuse les animations", /prefers-reduced-motion:reduce\)\{\.px-vapeur\{animation:none/.test(css));

console.log(`\n${pass} ok, ${fail} échec(s)`);
if (fail > 0) process.exit(1);
