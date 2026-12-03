import { readFileSync } from "node:fs";
import { renderToStaticMarkup as rendreBrut } from "react-dom/server";
import type { ReactElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { jourMaroc, type Deal } from "@fidwastafid/schemas";
import { HUBS_EVENEMENTS } from "../content/hubs.js";
import { CarteEvenement, type CarteEvenementProps } from "../src/components/CarteEvenement.js";
import { DealCard } from "../src/components/DealCard.js";
import { ListeCalendrier } from "../src/components/ListeCalendrier.js";
import { CompteARebours } from "../src/components/evenement/CompteARebours.js";
import { PageEvenement, type PageEvenementProps } from "../src/components/evenement/PageEvenement.js";
import { evenementEnVue, jourMois, maillonsEvenement, texteCarte } from "../src/lib/calendrier.js";
import { lireDateTest, maintenantDuJour } from "../src/lib/dateTest.js";
import {
  afficherEncadreLunaire,
  categoriesDesDeals,
  decomposer,
  etiquettesBlackFriday,
  filtrerDeals,
  finEditionMs,
  joursAvant,
  joursAvantAidElFitr,
  lireFiltre,
  parRemise,
  remisesDistinctes,
  rubriquesCalendrier,
  secondesRestantes,
  texteLecteurDecompte,
  vignettesBande,
} from "../src/lib/evenementVisuel.js";
import { evenementParSlug } from "../src/lib/hubs.js";
import { lienWhatsApp, WHATSAPP_CANAL_URL } from "../src/lib/liens.js";
import { nettoyerTitre } from "../src/lib/titre.js";
import { formatPrix } from "../src/lib/format.js";

/** Refonte visuelle des pages événement (lot EV-1b, quarante-et-unième amendement). */

// DealCard (îlot de vote) appelle useRouter() : hors de Next, un routeur factice suffit au rendu serveur.
const ROUTEUR = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
const renderToStaticMarkup = (el: ReactElement) =>
  rendreBrut(<AppRouterContext.Provider value={ROUTEUR as never}>{el}</AppRouterContext.Provider>);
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

// ─── Fixtures ───────────────────────────────────────────────────────────────
let n = 0;
function deal(prixPromo: number, prixNormal: number | undefined, categorie: Deal["categorie"] = "Maison"): Deal & { vuLe: string } {
  n++;
  return {
    publicId: `ev1b${String(n).padStart(6, "0")}`,
    titre: `Produit ${n}`,
    enseigneSlug: "marjane",
    enseigneNom: "Marjane",
    categorie,
    type: "en_ligne",
    prixPromo,
    prixNormal,
    statut: "publie",
    score: 0,
    submitterPublicId: null,
    submitterPseudo: null,
    submitterCouleurAvatar: null,
    commentairesCount: 0,
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    vuLe: "2026-11-20T10:00:00.000Z",
  };
}
const DEALS = [
  deal(15, 100), // 85 % : hors plafond, jamais affiché
  deal(40, 100, "High-Tech"), // 60 %
  deal(400, 1000, "Mode"), // 60 %
  deal(45, 100, "Sport"), // 55 %
  deal(600, 1000), // 40 %
  deal(70, 100, "Beauté"), // 30 %
  deal(80, 100, "Autre"), // 20 %, catégorie sans page
];

// ─── Rubrique du calendrier ─────────────────────────────────────────────────
console.log("\nEV-1b — rubrique du calendrier");
check("aucune édition en cours (03/12/2026) → « Prochain rendez-vous » : Ramadan", rubriquesCalendrier("2026-12-03")?.titre === "Prochain rendez-vous" && rubriquesCalendrier("2026-12-03")?.vedette.ligne.nom === "Ramadan");
check("édition en cours (27/11/2026) → « En ce moment » : Black Friday", rubriquesCalendrier("2026-11-27")?.titre === "En ce moment" && rubriquesCalendrier("2026-11-27")?.vedette.etat === "en-cours");
check("« Ensuite » : les suivants, sans la vedette", rubriquesCalendrier("2026-12-03")!.ensuite.map((c) => c.ligne.nom).join() === "Aïd el-Fitr,Aïd al-Adha,Black Friday");
check("rien à venir → null", rubriquesCalendrier("2027-12-15") === null);
check("encadré lunaire : présent avec Ramadan/Aïd, absent sinon", afficherEncadreLunaire(rubriquesCalendrier("2026-12-03")) && !afficherEncadreLunaire(rubriquesCalendrier("2027-06-01")));

// ─── J-{n} et jour marocain ─────────────────────────────────────────────────
console.log("\nEV-1b — J-{n} au jour marocain");
const jour = jourMaroc(new Date("2027-01-25T23:30:00Z")); // UTC+0 : toujours le 25
check("jour_maroc côté app (UTC+0) : 25/01/2027 23:30 UTC → 2027-01-25", jour === "2027-01-25");
const ramadan = rubriquesCalendrier(jour)!.vedette;
check("25/01/2027 : Ramadan à J-14", ramadan.etat === "bientot" && joursAvant(jour, ramadan.ligne) === 14);
check("carte d'accueil le 25/01/2027 : Ramadan, J-14", evenementEnVue(jour)?.nom === "Ramadan");
check("Aïd el-Fitr : J-17 le 20/02/2027 ; passé → null", joursAvantAidElFitr("2027-02-20") === 17 && joursAvantAidElFitr("2027-03-10") === null);

// ─── Remises de décor ───────────────────────────────────────────────────────
console.log("\nEV-1b — étiquettes et bandes (vraies remises, ≤ 80 %)");
check("3 meilleures remises distinctes ≤ 80 % : 60, 55, 40", JSON.stringify(etiquettesBlackFriday(DEALS)) === "[60,55,40]");
check("85 % exclu, doublon 60 compté une fois", !remisesDistinctes(DEALS, 10).includes(85) && remisesDistinctes(DEALS, 10).filter((r) => r === 60).length === 1);
check("moins de 3 remises distinctes → bloc masqué (null)", etiquettesBlackFriday([deal(40, 100), deal(400, 1000), deal(45, 100)]) === null);
check("sans prix d'origine : ignoré", etiquettesBlackFriday([deal(40, undefined), deal(50, 100), deal(60, 100)]) === null);
check("tri par remise, 85 % écarté", parRemise(DEALS).map((d) => d.prixPromo).join() === "40,400,45,600,70,80");
check("bande de vignettes masquée sous 3", vignettesBande(DEALS.slice(0, 3)) === null && vignettesBande(DEALS)!.length === 6);

// ─── Filtres ────────────────────────────────────────────────────────────────
console.log("\nEV-1b — filtres ?filtre=");
const cats = categoriesDesDeals(parRemise(DEALS));
check("catégories avec au moins un deal, ordre de l'enum, « Autre » exclue", cats.map((c) => c.slug).join() === "high-tech,mode,maison,beaute,sport");
check("filtre inconnu → Toutes", lireFiltre("nimporte", cats).type === "toutes" && lireFiltre(undefined, cats).type === "toutes");
check("filtre catégorie absente de l'édition → Toutes", lireFiltre("gaming", cats).type === "toutes");
check("moins de 100 DH : prix < 100, tri par remise", filtrerDeals(DEALS, lireFiltre("moins-de-100", cats)).map((d) => d.prixPromo).join() === "40,45,70,80");
check("catégorie : ses deals seulement", filtrerDeals(DEALS, lireFiltre("maison", cats)).map((d) => d.prixPromo).join() === "600");

// ─── Compte à rebours ───────────────────────────────────────────────────────
console.log("\nEV-1b — compte à rebours");
check("fin = 23:59:59 heure marocaine (UTC+0) du dernier jour", finEditionMs("2026-11-30") === Date.parse("2026-11-30T23:59:59Z"));
const t0 = Date.parse("2026-11-27T12:00:00Z");
check("27/11 12:00 → 3 j 11 h 59 min 59 s", JSON.stringify(decomposer(secondesRestantes("2026-11-30", t0))) === JSON.stringify({ jours: 3, heures: 11, minutes: 59, secondes: 59 }));
check("à la fin : 0 ; après : 0, jamais négatif", secondesRestantes("2026-11-30", Date.parse("2026-11-30T23:59:59Z")) === 0 && secondesRestantes("2026-11-30", Date.parse("2026-12-02T00:00:00Z")) === 0);
check("texte lecteur d'écran", texteLecteurDecompte(secondesRestantes("2026-11-30", t0)) === "Fin dans 3 jours 11 heures 59 min");
const cr = renderToStaticMarkup(<CompteARebours secondesInitiales={301_000} taille="page" libelle />);
check("rendu serveur des valeurs initiales, chiffres en aria-hidden", cr.includes(">03<") && cr.includes(">11<") && (cr.match(/aria-hidden="true"/g) ?? []).length >= 4 && cr.includes('role="timer"'));
check("à 0 : le compte à rebours disparaît", renderToStaticMarkup(<CompteARebours secondesInitiales={0} taille="page" libelle />) === "");
const source = readFileSync(new URL("../src/components/evenement/CompteARebours.tsx", import.meta.url), "utf8");
const importsClient = [...source.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort().join();
const sourceDecompte = readFileSync(new URL("../src/lib/decompte.ts", import.meta.url), "utf8");
check("bundle client léger : le compte à rebours n'importe que react et lib/decompte (sans dépendance, donc sans zod)", importsClient === "../../lib/decompte.js,react" && !/^import /m.test(sourceDecompte));
check("setInterval d'une seconde, nettoyé au démontage", /setInterval\([\s\S]*1000\)/.test(source) && /return \(\) => clearInterval\(id\)/.test(source));

// ─── WhatsApp ───────────────────────────────────────────────────────────────
console.log("\nEV-1b — WhatsApp");
// Décision de Kamel du 03/12/2026 : la chaîne WhatsApp du site.
const URL_CHAINE = "https://whatsapp.com/channel/0029VbEYKXcHrDZfGcCNI12L";
check("constante = URL exacte de la chaîne, acceptée", WHATSAPP_CANAL_URL === URL_CHAINE && lienWhatsApp() === URL_CHAINE);
check("valeur vide injectée → aucun lien", lienWhatsApp("") === null);
check("lien de groupe chat.whatsapp.com refusé", lienWhatsApp("https://chat.whatsapp.com/AbCdEf123") === null);
check("URL de chaîne acceptée", lienWhatsApp("https://whatsapp.com/channel/0029VaAbCdEf") === "https://whatsapp.com/channel/0029VaAbCdEf");
const calSans = renderToStaticMarkup(
  <ListeCalendrier rubriques={rubriquesCalendrier("2026-12-03")} aujourdhui="2026-12-03" nombre={0} vignettes={[]} whatsapp={lienWhatsApp("")} classeAnton="anton" />
);
const calAvec = renderToStaticMarkup(
  <ListeCalendrier rubriques={rubriquesCalendrier("2026-12-03")} aujourdhui="2026-12-03" nombre={0} vignettes={[]} whatsapp={URL_CHAINE} classeAnton="anton" />
);
check("calendrier sans URL : aucun élément WhatsApp", !/whatsapp/i.test(calSans));
check("calendrier avec URL : lien distinct target=_blank rel=noopener, ≥ 44 px, hors de la carte-lien", new RegExp(`<a href="${URL_CHAINE}" target="_blank" rel="noopener" class="[^"]*min-h-11`).test(calAvec) && !/<a [^>]*>(?:(?!<\/a>).)*<a /s.test(calAvec));

const vue = (j: string) => evenementEnVue(j)!;
const propsCarte = (j: string, extra: Partial<CarteEvenementProps> = {}): CarteEvenementProps => ({
  evenement: vue(j),
  texte: texteCarte(vue(j), 6),
  joursAvant: vue(j).etat === "bientot" ? joursAvant(j, vue(j) as never) : 0,
  vignettes: vignettesBande(DEALS),
  remises: remisesDistinctes(DEALS, 6),
  nombre: 6,
  secondesRestantes: vue(j).etat === "en-cours" ? secondesRestantes("2026-11-30", t0) : null,
  whatsapp: lienWhatsApp(""),
  classeAnton: "anton",
  ...extra,
});
check("accueil sans URL : pas de « Être prévenu »", !renderToStaticMarkup(<CarteEvenement {...propsCarte("2027-01-25")} />).includes("Être prévenu"));
const accAvec = renderToStaticMarkup(<CarteEvenement {...propsCarte("2027-01-25", { whatsapp: lienWhatsApp() })} />);
check("accueil avec URL : « Être prévenu », href exact, target=_blank rel=noopener, ≥ 44 px, non imbriqué", new RegExp(`<a href="${URL_CHAINE}" target="_blank" rel="noopener" class="[^"]*min-h-11[^"]*">.*Être prévenu</a>`).test(accAvec) && !/<a [^>]*>(?:(?!<\/a>).)*<a /s.test(accAvec));

// ─── date_test ──────────────────────────────────────────────────────────────
console.log("\nEV-1b — ?date_test");
check("ignoré en production", lireDateTest("2027-02-20", "production") === null);
check("pris en compte en preview et en local", lireDateTest("2027-02-20", "preview") === "2027-02-20" && lireDateTest("2027-02-20", undefined) === "2027-02-20");
check("mal formé ou impossible → ignoré", [lireDateTest("2027-2-20", "preview"), lireDateTest("2027-02-30", "preview"), lireDateTest(["2027-02-20"], "preview"), lireDateTest("x", "preview")].every((v) => v === null));
check("instant simulé : même heure, jour de test", maintenantDuJour("2026-11-27", Date.parse("2026-12-03T12:34:56Z")) === Date.parse("2026-11-27T12:34:56Z"));

// ─── Rendus pour les textes, la CSP et l'accessibilité ──────────────────────
const bf = evenementParSlug("black-friday")!;
const ram = evenementParSlug("ramadan")!;
const editionBf = bf.editions[0]!;
const editionRam = { debut: "2027-02-08", fin: "2027-03-08", jourJ: "2027-02-08", darija: null, messagePeuDeDeals: "" };
const pageProps = (ev: typeof bf, edition: PageEvenementProps["edition"], filtre?: string): PageEvenementProps => ({
  evenement: ev,
  maillons: maillonsEvenement(ev.nom),
  edition,
  intro: "INTRO",
  note: null,
  deals: parRemise(DEALS),
  filtreBrut: filtre,
  mesVotes: {},
  connecte: false,
  liens: [],
  vide: "VIDE",
  titreLiens: "LIENS",
  joursAvantAid: ev.slug === "ramadan" && edition ? joursAvantAidElFitr("2027-02-20") : null,
  secondesRestantes: ev.slug === "black-friday" && edition ? secondesRestantes(edition.fin, t0) : 0,
  whatsapp: URL_CHAINE,
  classeAnton: "anton",
});
const pages = {
  bfEnCours: renderToStaticMarkup(<PageEvenement {...pageProps(bf, editionBf)} />),
  bfHors: renderToStaticMarkup(<PageEvenement {...pageProps(bf, null)} />),
  ramEnCours: renderToStaticMarkup(<PageEvenement {...pageProps(ram, editionRam)} />),
  ramFiltre: renderToStaticMarkup(<PageEvenement {...pageProps(ram, editionRam, "moins-de-100")} />),
  ramHors: renderToStaticMarkup(<PageEvenement {...pageProps(ram, null)} />),
};
const ecrans: Record<string, string> = {
  ...pages,
  calendrier: calAvec,
  calendrierEnCours: renderToStaticMarkup(
    <ListeCalendrier rubriques={rubriquesCalendrier("2026-11-27")} aujourdhui="2026-11-27" nombre={6} vignettes={parRemise(DEALS).slice(0, 3)} whatsapp={URL_CHAINE} classeAnton="anton" />
  ),
  accueilFeteAvant: renderToStaticMarkup(<CarteEvenement {...propsCarte("2027-01-25", { whatsapp: URL_CHAINE })} />),
  accueilBfEnCours: renderToStaticMarkup(<CarteEvenement {...propsCarte("2026-11-27")} />),
  accueilBfAvant: renderToStaticMarkup(<CarteEvenement {...propsCarte("2027-11-10", { whatsapp: URL_CHAINE })} />),
};

console.log("\nEV-1b — pages événement");
check("Black Friday en cours : 3 étiquettes réelles, aria-hidden", /aria-hidden="true" class="relative h-\[160px\] w-\[170px\]/.test(pages.bfEnCours) && ["-60 %", "-55 %", "-40 %"].every((t) => pages.bfEnCours.includes(`>${t}<`)));
check("Black Friday hors édition : ni pastille, ni compte à rebours, ni étiquettes", !/En cours|Fin dans|h-\[160px\]/.test(pages.bfHors));
check("H1 Black Friday sur deux lignes, Anton", /<h1 class="anton[^"]*">.*Black.*Friday.*<\/h1>/.test(pages.bfEnCours));
check("H1 d'une fête = nom de l'événement", /<h1[^>]*>Ramadan<\/h1>/.test(pages.ramEnCours));
check("Ramadan en cours : 3 repères dont « avant l'Aïd »", ["promos en cours", "meilleure remise", "avant l&#x27;Aïd"].every((t) => pages.ramEnCours.includes(t)) && pages.ramEnCours.includes(">J-17<"));
check("filtres en liens ?filtre=, actif marqué", pages.ramFiltre.includes('href="/bons-plans/ramadan?filtre=moins-de-100"') && /aria-current="page"[^>]*>Moins de 100 DH</.test(pages.ramFiltre));
check("filtres : seulement les catégories présentes", pages.ramEnCours.includes("?filtre=high-tech") && !pages.ramEnCours.includes("?filtre=gaming"));
check("encart WhatsApp : page Ramadan seulement", pages.ramEnCours.includes("Recevoir les meilleures promos du Ramadan sur WhatsApp") && !pages.bfEnCours.includes("Recevoir"));
check(
  "encart Ramadan : href exact, target=_blank rel=noopener, ≥ 44 px",
  new RegExp(`<a href="${URL_CHAINE}" target="_blank" rel="noopener" class="[^"]*min-h-11[^"]*">.*Recevoir les meilleures promos du Ramadan sur WhatsApp</a>`).test(pages.ramEnCours)
);
check(
  "URL vide injectée : aucun des 3 éléments WhatsApp",
  [
    renderToStaticMarkup(<PageEvenement {...pageProps(ram, editionRam)} whatsapp={lienWhatsApp("")} />),
    calSans,
    renderToStaticMarkup(<CarteEvenement {...propsCarte("2027-01-25")} />),
  ].every((h) => !/whatsapp|Être prévenu/i.test(h))
);
check("hors édition : liste EV-0, sans filtres ni repères", !pages.ramHors.includes("?filtre=") && !pages.ramHors.includes("promos en cours"));

console.log("\nEV-1b — encart WhatsApp de la page Ramadan, en permanence");
const ENCART = new RegExp(
  `<a href="${URL_CHAINE}" target="_blank" rel="noopener" class="[^"]*min-h-11[^"]*text-\\(--ev-texte\\)[^"]*">.*?Recevoir les meilleures promos du Ramadan sur WhatsApp</a>`,
  "g"
);
const encarts = (h: string) => (h.match(ENCART) ?? []).length;
check("Ramadan hors édition : 1 encart, href exact, ≥ 44 px, en --ev-texte", encarts(pages.ramHors) === 1);
const ramHorsLiens = renderToStaticMarkup(
  <PageEvenement {...pageProps(ram, null)} liens={[{ href: "/categorie/maison", libelle: "Maison", nombre: 9 }]} />
);
check(
  "Ramadan hors édition : encart juste après les promos du moment, avant les liens de catégorie",
  ramHorsLiens.lastIndexOf("Produit ") < ramHorsLiens.indexOf("Recevoir les meilleures promos") &&
    ramHorsLiens.indexOf("Recevoir les meilleures promos") < ramHorsLiens.indexOf('id="hub-liens"')
);
check("Ramadan pendant une édition : 1 encart, entre « Moins de 100 DH » et « Toutes les promos »", encarts(pages.ramEnCours) === 1 && pages.ramEnCours.lastIndexOf("Moins de 100 DH") < pages.ramEnCours.indexOf("Recevoir") && pages.ramEnCours.indexOf("Recevoir") < pages.ramEnCours.indexOf(">Toutes les promos<"));
const aid = evenementParSlug("aid")!;
check(
  "autre fête (Aïd) et Black Friday, en et hors édition : aucun encart",
  [
    renderToStaticMarkup(<PageEvenement {...pageProps(aid, null)} />),
    renderToStaticMarkup(<PageEvenement {...pageProps(aid, editionRam)} />),
    pages.bfEnCours,
    pages.bfHors,
  ].every((h) => !h.includes("Recevoir les meilleures promos") && !h.includes(URL_CHAINE))
);
check(
  "URL vide : aucun encart, en ni hors édition",
  [null, editionRam].every((ed) => !renderToStaticMarkup(<PageEvenement {...pageProps(ram, ed)} whatsapp={lienWhatsApp("")} />).includes("Recevoir"))
);
check("pastille de remise : 13 px, gras 800, or, padding 3 × 9", /rounded-full bg-\(--ev-or\) px-\[9px\] py-\[3px\] text-\[13px\] font-extrabold/.test(pages.ramEnCours));
check("barre de filtres collante, fond blanc", /<nav class="ev sticky top-0[^"]*bg-white/.test(pages.ramEnCours));

console.log("\nEV-1b — CSP, accessibilité, animations");
check("aucun attribut style (CSP sans 'unsafe-inline')", Object.values(ecrans).every((h) => !/ style="/.test(h)));
check("aucun lien imbriqué", Object.values(ecrans).every((h) => !/<a [^>]*>(?:(?!<\/a>).)*<a /s.test(h)));
const decors = Object.values(ecrans).flatMap((h) => [...h.matchAll(/<(?:svg|span)[^>]*\bev-(?:scintille|lueur|balance)\b[^>]*>/g)].map((m) => m[0]));
check(`décors (étoiles, lune, lanterne) en aria-hidden : ${decors.length} relevés`, decors.length > 20 && decors.every((t) => t.includes('aria-hidden="true"')));
check("bandes défilantes : copie en aria-hidden", (ecrans.accueilBfEnCours!.match(/ev-defile/g) ?? []).length === 1 && /ev-defile[^>]*><div class="flex shrink-0 items-center">.*<div aria-hidden="true" class="flex shrink-0 items-center">/s.test(ecrans.accueilBfEnCours!));
const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const reduit = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
check("prefers-reduced-motion : toutes les animations EV-1b à none", ["ev-scintille", "ev-lueur", "ev-balance", "ev-defile", "ev-pouls", "ev-flotte"].every((c) => reduit.includes(`.${c}`)) && reduit.includes("animation: none"));
check("variables limitées à .ev, jamais :root", /\.ev \{\s*--ev-voile:/.test(css) && !/:roots*{[^}]*--ev-/.test(css));
check("durées : 2,6 s / 3,5 s / 4 s / 13 s / 1,6 s / 3,2 s", ["ev-scintillement 2.6s", "ev-lueur 3.5s", "ev-balancement 4s", "ev-defilement 13s", "ev-pouls 1.6s", "ev-flottement 3.2s"].every((a) => css.includes(a)));

// ─── Liste blanche des textes (section C) ───────────────────────────────────
console.log("\nEV-1b — textes visibles : liste blanche");
const FIXES = new Set([
  "Prochain rendez-vous", "En ce moment", "Ensuite", "avant le début", "promos en ce moment",
  "Être prévenu sur WhatsApp", "Être prévenu", "Dates du Ramadan et de l'Aïd",
  "Elles dépendent de l'observation de la lune et sont confirmées la veille. Le calendrier se met à jour dès l'annonce officielle.",
  "promos en cours", "meilleure remise", "avant l'Aïd", "Toutes", "Meilleures promos", "Moins de 100 DH",
  "Les meilleures promos", "Toutes les promos", "Tout voir", "Recevoir les meilleures promos du Ramadan sur WhatsApp",
  "En cours", "Fin dans", "jours", "heures", "min", "s", "TOP REMISES", "TOUTES LES PROMOS", "BLACK FRIDAY", "★",
  // EV-1a, déjà validés
  "Voir les promos", "Calendrier des promos", "Accueil", "›",
  // Textes existants de la page, passés en props (intro, vide, liens)
  "INTRO", "VIDE", "LIENS",
]);
const MOIS = "(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)";
const JM = `(?:1er|\\d{1,2}) ${MOIS}`;
const NOMS = HUBS_EVENEMENTS.flatMap((e) => [e.nom, ...e.joursJ.flatMap((j) => (j.nom ? [j.nom] : []))]);
const NOM = `(?:${NOMS.join("|")})`;
const MOTIFS = [
  /^J-\d+$/, /^\d+$/, /^-\d+ %$/, /^\d+ promos en ce moment$/,
  new RegExp(`^Jusqu'au ${JM}$`), new RegExp(`^\\d+ promos · jusqu'au ${JM}$`),
  new RegExp(`^(?:vers le|le) ${JM}$`), new RegExp(`^du ${JM} au ${JM}$`),
  new RegExp(`^${NOM} commence (?:vers le|le) ${JM}$`), new RegExp(`^${NOM} : \\d+ promos en ce moment$`),
  /^Fin dans \d+ jours \d+ heures \d+ min$/,
];
const DONNEES = new Set([
  ...NOMS,
  // H1 Black Friday sur deux lignes : chaque mot du nom.
  ...NOMS.flatMap((nom) => nom.split(" ")),
  // Bloc darija existant de l'édition (vingt-deuxième amendement), inchangé.
  ...HUBS_EVENEMENTS.flatMap((e) => e.editions.flatMap((ed) => (ed.darija ? [ed.darija] : []))),
  ...DEALS.flatMap((d) => [nettoyerTitre(d.titre, d.enseigneNom), d.enseigneNom!, `${formatPrix(d.prixPromo)} DH`, ...(d.prixNormal ? [`${formatPrix(d.prixNormal)} DH`] : [])]),
  ...categoriesDesDeals(DEALS).map((c) => c.categorie),
]);
const decode = (t: string) => t.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
function textesHorsListe(html: string): string[] {
  // La carte de deal existante (DealCard) n'est pas un nouveau composant : retirée avant contrôle.
  let h = html;
  for (const d of DEALS) h = h.split(renderToStaticMarkup(<DealCard deal={d} variant="evenement" vuLe={d.vuLe} />)).join("");
  h = h.replace(/<script[\s\S]*?<\/script>/g, "");
  return h
    .split(/<[^>]+>/)
    .map(decode)
    .filter((t) => t !== "" && !FIXES.has(t) && !DONNEES.has(t) && !MOTIFS.some((m) => m.test(t)));
}
for (const [nom, html] of Object.entries(ecrans)) {
  const hors = textesHorsListe(html);
  check(`${nom} : aucun texte hors section C${hors.length ? ` → ${JSON.stringify(hors)}` : ""}`, hors.length === 0);
}
check("date « Jusqu'au » au format jour mois", jourMois(editionBf.fin) === "30 novembre");

// ─── Contraste AA (calcul WCAG 2.x) ─────────────────────────────────────────
console.log("\nEV-1b — contraste AA (4,5:1 ; 3:1 dès 24 px ou 18,66 px gras)");
type RGBA = [number, number, number, number];
const hex = (h: string): RGBA => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1];
const V = {
  voile: [26, 132, 96, 0.5] as RGBA, voileFort: [26, 132, 96, 0.62] as RGBA,
  texte: hex("#0F3D2C"), or: hex("#F2C14E"), vert: hex("#117F55"), vertFonce: hex("#0E6E49"),
  vertActif: hex("#1A8460"), encart: hex("#E8F6EF"), lien: hex("#117F55"),
  blanc: hex("#FFFFFF"), plâtre: hex("#F4F1EC"), ink: hex("#1A1815"), inkMuted: hex("#5C554B"),
};
check("variables CSS identiques aux valeurs mesurées", ["rgba(26, 132, 96, 0.5)", "rgba(26, 132, 96, 0.62)", "#0f3d2c", "#f2c14e", "#117f55", "#0e6e49", "#1a8460", "#e8f6ef"].every((v) => css.includes(v)));
const sur = (haut: RGBA, bas: RGBA): RGBA => [0, 1, 2].map((i) => haut[i]! * haut[3] + bas[i]! * (1 - haut[3])).concat(1) as RGBA;
const empiler = (...couches: RGBA[]) => couches.reduceRight((bas, haut) => sur(haut, bas));
const lum = ([r, g, b]: RGBA) => {
  const c = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const ratio = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};
/** [écran, élément, texte, fond (couches du haut vers le bas), grand texte] */
const PAIRES: [string, string, RGBA, RGBA[], boolean][] = [
  ["calendrier", "nom, date, J-{n} sur voile (carte blanche)", V.texte, [V.voile, V.blanc], false],
  ["calendrier", "compteur et WhatsApp sur voile fort (carte blanche)", V.texte, [V.voileFort, V.blanc], false],
  ["calendrier", "« Voir les promos » sur or", V.texte, [V.or], false],
  ["calendrier", "remise des vignettes sur blanc", V.lien, [V.blanc], false],
  ["calendrier", "Black Friday : textes blancs sur vert", V.blanc, [V.vert], false],
  ["calendrier", "encadré : texte secondaire sur blanc", V.inkMuted, [V.blanc], false],
  ["accueil", "fête : textes sur voile (carte blanche)", V.texte, [V.voile, V.blanc], false],
  ["accueil", "Black Friday : petits textes blancs sur vert", V.blanc, [V.vert], false],
  ["accueil", "compte à rebours : blanc sur vert foncé (10 px)", V.blanc, [V.vertFonce], false],
  ["accueil", "bande : remises vertes sur blanc", V.vert, [V.blanc], false],
  ["accueil", "bouton blanc, texte vert", V.vert, [V.blanc], false],
  ["page fête", "fil d'Ariane, H1, « Jusqu'au » sur voile (fond plâtre)", V.texte, [V.voile, V.plâtre], false],
  ["page fête", "repères sur voile fort (fond blanc)", V.texte, [V.voileFort, V.blanc], false],
  ["page fête", "filtre actif : blanc sur vert actif", V.blanc, [V.vertActif], false],
  ["page fête", "filtre inactif : encre sur blanc", V.ink, [V.blanc], false],
  ["page fête", "« Tout voir » vert foncé sur plâtre", V.vertFonce, [V.plâtre], false],
  ["page fête", "pastille de remise : texte sur or", V.texte, [V.or], false],
  ["page fête", "encart WhatsApp : --ev-texte sur encart (au lieu de --ev-lien, 4,50:1)", V.texte, [V.encart], false],
  ["page Black Friday", "textes blancs sur vert", V.blanc, [V.vert], false],
  ["page Black Friday", "pastille « En cours » : vert sur blanc", V.vert, [V.blanc], false],
  ["page Black Friday", "étiquettes : texte sur or", V.texte, [V.or], true],
  ["page Black Friday", "compte à rebours : blanc sur vert foncé", V.blanc, [V.vertFonce], false],
  ["page Black Friday", "titres de section Anton 28 px, vert sur plâtre", V.vert, [V.plâtre], true],
];
for (const [ecran, element, texte, fond, grand] of PAIRES) {
  const r = ratio(texte, empiler(...fond));
  const seuil = grand ? 3 : 4.5;
  check(`${ecran} — ${element} : ${r.toFixed(2)}:1 ≥ ${seuil}`, r >= seuil);
}

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
