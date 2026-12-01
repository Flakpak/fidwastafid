import { renderToStaticMarkup } from "react-dom/server";
import type { HubEvenement } from "../content/hubs.js";
import { HUBS_EVENEMENTS } from "../content/hubs.js";
import { CarteEvenement } from "../src/components/CarteEvenement.js";
import { ListeCalendrier } from "../src/components/ListeCalendrier.js";
import { NavigationEvenement } from "../src/components/NavigationEvenement.js";
import {
  anneeCalendrier,
  dateEnCours,
  DESCRIPTION_CALENDRIER,
  evenementEnVue,
  h1Calendrier,
  jourMois,
  lienDynamique,
  lignesEnCours,
  lignesProchaines,
  maillonsEvenement,
  texteCarte,
  titreCalendrier,
} from "../src/lib/calendrier.js";
import { breadcrumbJsonLd } from "../src/lib/hubs.js";
import { readFileSync } from "node:fs";

/** Calendrier des promos (lot EV-1a) : règles pures et HTML serveur. */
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
const carte = (jour: string, nombre = 0, evenements: readonly HubEvenement[] = HUBS_EVENEMENTS) => {
  const e = evenementEnVue(jour, evenements);
  return e ? texteCarte(e, nombre) : null;
};

console.log("\nCalendrier — lien dynamique");
check("événement en cours (Black Friday 15/11/2026)", JSON.stringify(lienDynamique("2026-11-15")) === JSON.stringify({ libelle: "Black Friday", href: "/bons-plans/black-friday" }));
check("J-21 avant Ramadan (18/01/2027)", lienDynamique("2027-01-18").libelle === "Ramadan" && lienDynamique("2027-01-18").href === "/bons-plans/ramadan");
check("J-22 (17/01/2027) → calendrier", JSON.stringify(lienDynamique("2027-01-17")) === JSON.stringify({ libelle: "Calendrier des promos", href: "/bons-plans" }));
check("aucun (01/12/2026) → calendrier", lienDynamique("2026-12-01").libelle === "Calendrier des promos");
check("jour J (08/02/2027) → Ramadan", lienDynamique("2027-02-08").libelle === "Ramadan");
check("lendemain du jour J, sans édition → plus Ramadan", lienDynamique("2027-02-09").libelle === "Calendrier des promos");
check("15/02/2027 : Aïd el-Fitr à J-22 → calendrier", lienDynamique("2027-02-15").libelle === "Calendrier des promos");
check("16/02/2027 : Aïd el-Fitr à J-21 → Aïd el-Fitr, hub aid", lienDynamique("2027-02-16").libelle === "Aïd el-Fitr" && lienDynamique("2027-02-16").href === "/bons-plans/aid");
check("les deux Aïd ont leur propre nom", lienDynamique("2027-05-10").libelle === "Aïd al-Adha" && lienDynamique("2027-05-10").href === "/bons-plans/aid");
check("Black Friday 2027 : J-21 du jour J, sans édition", lienDynamique("2027-11-05").libelle === "Black Friday" && lienDynamique("2027-11-04").libelle === "Calendrier des promos");

const base = { textes: null, editions: [] };
const proches: HubEvenement[] = [
  { ...base, slug: "ramadan", nom: "Loin", joursJ: [{ date: "2027-02-20", lunaire: true }] },
  { ...base, slug: "aid", nom: "Proche", joursJ: [{ date: "2027-02-10", lunaire: false }] },
];
check("deux événements proches → le plus proche", lienDynamique("2027-02-05", proches).libelle === "Proche");
const edition = { debut: "2027-02-01", fin: "2027-02-28", jourJ: "2027-02-20", darija: null, messagePeuDeDeals: "" };
const avecEdition: HubEvenement[] = [{ ...proches[0]!, editions: [edition] }, proches[1]!];
check("en cours passe avant plus proche", lienDynamique("2027-02-05", avecEdition).libelle === "Loin");
check("édition à venir : fenêtre comptée depuis son début", lienDynamique("2027-01-11", [avecEdition[0]!]).libelle === "Loin" && lienDynamique("2027-01-10", [avecEdition[0]!]).libelle === "Calendrier des promos");
check("édition en cours : pas aussi dans « Prochainement »", lignesProchaines("2027-02-05", avecEdition).map((l) => l.nom).join() === "Proche");

console.log("\nCalendrier — carte d'accueil");
check("bientôt, date lunaire", carte("2027-01-20") === "Ramadan commence vers le 8 février");
check("bientôt, date fixe", carte("2027-11-10") === "Black Friday commence le 26 novembre");
check("bientôt, édition : date de début de l'édition", carte("2027-01-20", 0, [avecEdition[0]!]) === "Loin commence vers le 1er février");
check("en cours, {n}", carte("2026-11-15", 42) === "Black Friday : 42 promos en ce moment");
check("aucune : 01/12/2026", carte("2026-12-01") === null);
check("aucune : 15/02/2027", carte("2027-02-15") === null);
check("après le dernier événement", carte("2027-12-15") === null);
const htmlCarte = renderToStaticMarkup(<CarteEvenement texte="T" href="/bons-plans/ramadan" />);
check("toute la carte est un seul lien, bouton « Voir les promos »", (htmlCarte.match(/<a /g) ?? []).length === 1 && htmlCarte.includes('href="/bons-plans/ramadan"') && htmlCarte.includes(">Voir les promos<"));
check("zone tactile de la carte ≥ 44 px", htmlCarte.includes("min-h-[76px]"));

console.log("\nCalendrier — page /bons-plans");
const rendre = (jour: string, nombre = 0) =>
  renderToStaticMarkup(<ListeCalendrier enCours={lignesEnCours(jour)} prochaines={lignesProchaines(jour)} nombre={nombre} />);
const texte = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
check(
  "01/12/2026 : les quatre dates, dans l'ordre",
  texte(rendre("2026-12-01")) === "|Prochainement|Ramadan|vers le 8 février|Aïd el-Fitr|vers le 9 mars|Aïd al-Adha|vers le 16 mai|Black Friday|le 26 novembre|"
);
check("01/12/2026 : rubrique « En ce moment » vide, non affichée", !rendre("2026-12-01").includes("En ce moment"));
check("les deux Aïd pointent vers le hub aid", (rendre("2026-12-01").match(/href="\/bons-plans\/aid"/g) ?? []).length === 2);
check("15/02/2027 : Ramadan passé, plus listé", texte(rendre("2027-02-15")).startsWith("|Prochainement|Aïd el-Fitr|"));
check("en cours : dates de l'édition et {n} promos", texte(rendre("2026-11-15", 42)).startsWith("|En ce moment|Black Friday|du 1er novembre au 30 novembre|42 promos|Prochainement|Ramadan|"));
check("rubrique « Prochainement » vide, non affichée", rendre("2027-12-15") === "");
check("dates : jour et mois", jourMois("2027-05-16") === "16 mai" && dateEnCours({ debut: "2026-11-01", fin: "2026-11-30" }) === "du 1er novembre au 30 novembre");
check("année du prochain événement listé", anneeCalendrier("2026-12-01") === "2027" && anneeCalendrier("2026-11-15") === "2027" && anneeCalendrier("2027-06-01") === "2027");
check("title exact", titreCalendrier("2027") === "Calendrier des promos au Maroc 2027 : Ramadan, Aïd, Black Friday");
check("H1 exact", h1Calendrier("2027") === "Calendrier des promos 2027");
check("meta description exacte", DESCRIPTION_CALENDRIER === "Les dates des grands moments de promos au Maroc, Ramadan, Aïd, soldes, Black Friday, et les offres repérées pour chacun.");
check("aucune édition créée", HUBS_EVENEMENTS.filter((e) => e.editions.length > 0).map((e) => e.slug).join() === "black-friday" && HUBS_EVENEMENTS[0]!.editions.length === 1);

console.log("\nCalendrier — fil d'Ariane");
for (const e of HUBS_EVENEMENTS) {
  check(`${e.slug} : Accueil › Calendrier des promos › ${e.nom}`, maillonsEvenement(e.nom).map((m) => `${m.nom}(${m.chemin ?? ""})`).join(" › ") === `Accueil(/) › Calendrier des promos(/bons-plans) › ${e.nom}()`);
}
check("BreadcrumbList à trois niveaux", breadcrumbJsonLd(maillonsEvenement("Ramadan")).itemListElement.length === 3);

check("aucun clic mesuré", !["CarteEvenement", "NavigationEvenement", "SiteHeader"].some((f) => /track\(|@vercel\/analytics/.test(readFileSync(new URL(`../src/components/${f}.tsx`, import.meta.url), "utf8"))));

console.log("\nCalendrier — ligne mobile");
const ligne = renderToStaticMarkup(<NavigationEvenement href="/bons-plans" libelle="Calendrier des promos" />);
check("44 px, masquée à partir de 1024 px, un seul lien pleine largeur", (ligne.match(/h-11/g) ?? []).length === 2 && ligne.includes("lg:hidden") && ligne.includes("w-full") && (ligne.match(/<a /g) ?? []).length === 1);
check("libellé tronqué plutôt que débordant", ligne.includes("truncate"));
const entete = readFileSync(new URL("../src/components/SiteHeader.tsx", import.meta.url), "utf8");
check("ligne hors de l'en-tête : indépendante du pseudo", entete.indexOf("<NavigationEvenement") > entete.indexOf("</header>"));
check("pseudo de 40 caractères borné dans l'en-tête", /max-w-28 truncate sm:max-w-40[^>]*>\s*\{user\.pseudo\}/.test(entete));
check("lien d'en-tête réservé au desktop", /href=\{lien\.href\}\s+className="hidden lg:/.test(entete));

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
