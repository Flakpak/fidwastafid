import { readFileSync } from "node:fs";
import { renderToStaticMarkup as rendreBrut } from "react-dom/server";
import type { ReactElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { CATEGORIES, jourMaroc, type Deal } from "@fidwastafid/schemas";
import { TITRE_BLOC_FAQ, HUBS_EVENEMENTS } from "../content/hubs.js";
import { CarteEvenement, type CarteEvenementProps } from "../src/components/CarteEvenement.js";
import { HeroAccueil } from "../src/components/HeroAccueil.js";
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
  joursAvantProchainRendezVous,
  ligneDefilante,
  lireFiltre,
  meilleuresPromos,
  parRemise,
  petitsPrix,
  remisesBandeau,
  remisesDistinctes,
  rubriquesCalendrier,
  secondesRestantes,
  texteLecteurDecompte,
  vignettesBande,
} from "../src/lib/evenementVisuel.js";
import { avecEditionsConstatees, etatEvenement, evenementParSlug, h1Evenement, textesEvenement } from "../src/lib/hubs.js";
import { composerListe, TAILLE_LISTE_EVENEMENT } from "../src/lib/listeEvenement.js";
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
type Entree = Omit<PageEvenementProps, "liste">;
/** La page, avec sa liste composée comme le fait le serveur. */
function Page(p: Entree) {
  const annonces = p.edition ? (p.annonces ?? []) : [];
  const ids = new Set(annonces.map((d) => d.publicId));
  const l = composerListe(annonces, p.deals.filter((d) => !ids.has(d.publicId)), p.filtreBrut)!;
  return (
    <PageEvenement
      {...p}
      liste={{ data: l.annonces, nextCursor: l.suite ? "curseur" : null, complement: l.complement, categories: l.categories, petitPrix: l.petitPrix, total: l.total }}
    />
  );
}
const pageProps = (ev: typeof bf, edition: PageEvenementProps["edition"], filtre?: string): Entree => ({
  evenement: ev,
  maillons: maillonsEvenement(ev.nom),
  edition,
  intro: "INTRO",
  note: null,
  deals: parRemise(DEALS),
  filtreBrut: filtre,
  dateTest: null,
  mesVotes: {},
  connecte: false,
  liens: [],
  vide: "VIDE",
  titreLiens: "LIENS",
  joursAvantAid: ev.slug === "ramadan" && edition ? joursAvantAidElFitr("2027-02-20") : null,
  joursAvantDebut: edition ? null : joursAvantProchainRendezVous(ev.slug, "2026-12-03"),
  secondesRestantes: ev.slug === "black-friday" && edition?.fin ? secondesRestantes(edition.fin, t0) : 0,
  whatsapp: URL_CHAINE,
  classeAnton: "anton",
});
const pages = {
  bfEnCours: renderToStaticMarkup(<Page {...pageProps(bf, editionBf)} />),
  bfHors: renderToStaticMarkup(<Page {...pageProps(bf, null)} />),
  ramEnCours: renderToStaticMarkup(<Page {...pageProps(ram, editionRam)} />),
  ramFiltre: renderToStaticMarkup(<Page {...pageProps(ram, editionRam, "moins-de-100")} />),
  ramHors: renderToStaticMarkup(<Page {...pageProps(ram, null)} />),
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
check("Black Friday hors édition : ni pastille ni compte à rebours ; étiquettes des promos du moment, J-358 « avant le début »", !/En cours|Fin dans/.test(pages.bfHors) && /aria-hidden="true" class="relative h-\[160px\] w-\[170px\]/.test(pages.bfHors) && ["-60 %", "-55 %", "-40 %"].every((t) => pages.bfHors.includes(`>${t}<`)) && /bg-\(--ev-vert-fonce\) text-white"><span[^>]*>J-358<\/span><span[^>]*>avant le début</.test(pages.bfHors));
check("H1 Black Friday sur deux lignes, Anton", /<h1 class="anton[^"]*">.*Black.*Friday.*<\/h1>/.test(pages.bfEnCours));
check("H1 d'une fête = nom de l'événement", /<h1[^>]*>Ramadan<\/h1>/.test(pages.ramEnCours));
check("Ramadan en cours : 3 repères dont « avant l'Aïd »", ["promos en cours", "meilleure remise", "avant l&#x27;Aïd"].every((t) => pages.ramEnCours.includes(t)) && pages.ramEnCours.includes(">J-17<"));
check("filtres en liens ?filtre=, actif marqué", pages.ramFiltre.includes('href="/bons-plans/ramadan?filtre=moins-de-100"') && /aria-current="page"[^>]*><span[^>]*>Moins de 100 DH</.test(pages.ramFiltre));
check("filtres : seulement les catégories présentes", pages.ramEnCours.includes("?filtre=high-tech") && !pages.ramEnCours.includes("?filtre=gaming"));
check("encart WhatsApp : page Ramadan seulement", pages.ramEnCours.includes("Recevoir les meilleures promos du Ramadan sur WhatsApp") && !pages.bfEnCours.includes("Recevoir"));
check(
  "encart Ramadan : href exact, target=_blank rel=noopener, ≥ 44 px",
  new RegExp(`<a href="${URL_CHAINE}" target="_blank" rel="noopener" class="[^"]*min-h-11[^"]*">.*Recevoir les meilleures promos du Ramadan sur WhatsApp</a>`).test(pages.ramEnCours)
);
check(
  "URL vide injectée : aucun des 3 éléments WhatsApp",
  [
    renderToStaticMarkup(<Page {...pageProps(ram, editionRam)} whatsapp={lienWhatsApp("")} />),
    calSans,
    renderToStaticMarkup(<CarteEvenement {...propsCarte("2027-01-25")} />),
  ].every((h) => !/whatsapp|Être prévenu/i.test(h))
);
check("Ramadan hors édition : repères « promos en cours », « meilleure remise », J-67 « avant le début », sans « avant l'Aïd »", [">6<", "promos en cours", ">-60 %<", "meilleure remise", ">J-67<", "avant le début"].every((t) => pages.ramHors.includes(t)) && !pages.ramHors.includes("avant l&#x27;Aïd"));
check("prochain rendez-vous inconnu (aucun jour J) → pas de J-{n}", joursAvantProchainRendezVous("rentree", "2026-12-03") === null && joursAvantProchainRendezVous("ramadan", "2026-12-03") === 67);

console.log("\nEV-1b — encart WhatsApp de la page Ramadan, en permanence");
const ENCART = new RegExp(
  `<a href="${URL_CHAINE}" target="_blank" rel="noopener" class="[^"]*min-h-11[^"]*text-\\(--ev-texte\\)[^"]*">.*?Recevoir les meilleures promos du Ramadan sur WhatsApp</a>`,
  "g"
);
const encarts = (h: string) => (h.match(ENCART) ?? []).length;
check("Ramadan hors édition : 1 encart, href exact, ≥ 44 px, en --ev-texte", encarts(pages.ramHors) === 1);
const ramHorsLiens = renderToStaticMarkup(
  <Page {...pageProps(ram, null)} liens={[{ href: "/categorie/maison", libelle: "Maison", nombre: 9 }]} />
);
check(
  "Ramadan hors édition : encart entre la ligne des meilleures promos et le titre de la liste, avant les liens de catégorie",
  ramHorsLiens.indexOf("ev-ligne ") < ramHorsLiens.indexOf("Recevoir les meilleures promos") &&
    ramHorsLiens.indexOf("Recevoir les meilleures promos") < ramHorsLiens.indexOf(">Autres bons plans du moment<") &&
    ramHorsLiens.indexOf("Recevoir les meilleures promos") < ramHorsLiens.indexOf('id="hub-liens"')
);
check("Ramadan pendant une édition : 1 encart, entre la ligne et le titre de la liste", encarts(pages.ramEnCours) === 1 && pages.ramEnCours.indexOf("ev-ligne ") < pages.ramEnCours.indexOf("Recevoir") && pages.ramEnCours.indexOf("Recevoir") < pages.ramEnCours.indexOf(">Autres bons plans du moment<"));
const aid = evenementParSlug("aid")!;
check(
  "autre fête (Aïd) et Black Friday, en et hors édition : aucun encart",
  [
    renderToStaticMarkup(<Page {...pageProps(aid, null)} />),
    renderToStaticMarkup(<Page {...pageProps(aid, editionRam)} />),
    pages.bfEnCours,
    pages.bfHors,
  ].every((h) => !h.includes("Recevoir les meilleures promos") && !h.includes(URL_CHAINE))
);
check(
  "URL vide : aucun encart, en ni hors édition",
  [null, editionRam].every((ed) => !renderToStaticMarkup(<Page {...pageProps(ram, ed)} whatsapp={lienWhatsApp("")} />).includes("Recevoir"))
);
check("pastille de remise : 13 px, gras 800, or, padding 3 × 9", /rounded-full bg-\(--ev-or\) px-\[9px\] py-\[3px\] text-\[13px\] font-extrabold/.test(pages.ramEnCours));
// Ligne de titre de la liste = barre collante : titre à gauche, « Filtres » à droite, fond de la page, filet bas.
const ligneTitre = (h: string) => h.match(/<div class="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface-base py-2"><h2[^>]*>Autres bons plans du moment<\/h2><button[^>]*aria-haspopup="dialog"[\s\S]*?<\/button>/)?.[0] ?? "";
check("barre collante = ligne de titre de la liste (titre + bouton « Filtres », fond de page, filet bas), une seule", Object.values(pages).every((h) => ligneTitre(h) !== "" && (h.match(/sticky top-0/g) ?? []).length === 1));
check("bouton « Filtres » dans la ligne de titre, à l'intérieur de la section de la liste", Object.values(pages).every((h) => h.indexOf('aria-haspopup="dialog"') > h.indexOf('id="liste-evenement"') && h.indexOf('aria-haspopup="dialog"') < h.indexOf('id="liste-evenement-deals"')));
check("liste sur toute la largeur du conteneur (plus de max-w-3xl), recalage sur le début des deals", Object.values(pages).every((h) => /<div id="liste-evenement-deals" class="flex flex-col gap-3">/.test(h) && !(h.split('id="liste-evenement"')[1] ?? "").includes("max-w-3xl")) && pages.ramEnCours.includes('id="liste-evenement-deals"'));

console.log("\nEV-1b — correctifs du 03/12 : mise en page unique, ligne défilante, filtres, accueil");
const sansPanneau = (h: string) => h.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
const ORDRE = ["<header", "ev-defile", "INTRO", "ev-ligne ", 'id="liste-evenement"', "sticky top-0", 'aria-haspopup="dialog"', 'id="liste-evenement-deals"'];
const ligneDe = (h: string) => h.match(/<div class="ev-ligne [\s\S]*?<\/ul><\/div><\/div>/)?.[0] ?? "";
const statiqueDe = (h: string) => h.match(/<ul class="hidden grid-cols-2 gap-3 motion-reduce:grid lg:grid-cols-4">[\s\S]*?<\/ul>/)?.[0] ?? "";
for (const [nom, h] of Object.entries({ ramEnCours: pages.ramEnCours, ramHors: pages.ramHors, bfEnCours: pages.bfEnCours, bfHors: pages.bfHors })) {
  const pos = ORDRE.map((m) => h.indexOf(m));
  check(`${nom} : en-tête, bandeau, textes, ligne défilante, ligne de titre avec « Filtres », liste — dans cet ordre`, pos.every((x, i) => x >= 0 && (i === 0 || x > pos[i - 1]!)));
  check(`${nom} : contenu dans le conteneur du site (max-w-6xl centré)`, (h.match(/mx-auto[^"]*max-w-6xl|max-w-6xl[^"]*mx-auto/g) ?? []).length >= 3);
  check(`${nom} : aucune section « Moins de 100 DH » ni lien « Tout voir » hors panneau ; aucun ?filtre= hors panneau`, !sansPanneau(h).includes("Moins de 100 DH") && !h.includes("Tout voir") && !sansPanneau(h).includes("?filtre="));
  const l = ligneDe(h);
  const [orig, copie] = l.split(/<ul aria-hidden="true"/);
  check(`${nom} : ligne = 6 cartes de 180 px (meilleures remises, décroissantes), puis copie aria-hidden aux liens hors tabulation`, (orig!.match(/<li class="flex w-\[180px\] shrink-0">/g) ?? []).length === 6 && [...orig!.matchAll(/>(-\d+ %)</g)].map((m) => m[1]).join() === "-60 %,-60 %,-55 %,-40 %,-30 %,-20 %" && (copie!.match(/tabindex="-1"/g) ?? []).length === 6 && !/tabindex/.test(orig!));
  check(`${nom} : bordure ${nom.startsWith("bf") ? "verte 2 px" : "fine grise"}, image carrée 156 × 156 réservée`, l.includes(nom.startsWith("bf") ? "border-2 border-(--ev-vert)" : "border border-border") && l.includes("aspect-square"));
  check(`${nom} : défilement CSS sans barre (overflow hidden), durée selon le nombre de cartes, fondu 24 px`, /class="ev-ligne overflow-hidden motion-reduce:hidden \[mask-image:linear-gradient\(to_right,transparent,#000_24px,#000_calc\(100%-24px\),transparent\)\]"><div class="ev-ligne-piste ev-ligne-6 flex w-max">/.test(l));
  check(`${nom} : mouvement réduit → grille statique des 4 premières (2 → 4 colonnes), sans copie`, (statiqueDe(h).match(/<li /g) ?? []).length === 4 && !statiqueDe(h).includes("aria-hidden") && !statiqueDe(h).includes("tabindex"));
}
check("titres : fête 22 px gras police du site ; Black Friday Anton 28 px", /<h2 class="text-\[22px\] font-bold[^"]*">Les meilleures promos</.test(pages.ramHors) && /<h2 class="anton text-\[28px\][^"]*">TOP REMISES</.test(pages.bfHors));
check("ligne : 12 cartes au plus", (ligneDe(renderToStaticMarkup(<Page {...pageProps(ram, null)} deals={Array.from({ length: 20 }, () => deal(50, 100))} />)).split('<ul aria-hidden')[0]!.match(/w-\[180px\]/g) ?? []).length === 12 && ligneDefilante(Array.from({ length: 20 }, () => deal(50, 100))).length === 12);
const MARQUE = deal(30, 100);
const frise = ligneDe(renderToStaticMarkup(<Page {...pageProps(ram, editionRam)} annonces={[MARQUE]} />));
check("frise : l'offre rattachée en tête, même moins remisée, complétée par les meilleures du moment", frise.indexOf(MARQUE.titre) > 0 && frise.indexOf(MARQUE.titre) < frise.indexOf(DEALS[1]!.titre) && ligneDefilante([MARQUE], DEALS).length === 7);
check("frise : capacité de 12, les rattachées d'abord", ligneDefilante([MARQUE], Array.from({ length: 20 }, () => deal(50, 100))).map((d) => d.publicId).indexOf(MARQUE.publicId) === 0 && ligneDefilante([MARQUE], Array.from({ length: 20 }, () => deal(50, 100))).length === 12);
check("frise : hors édition, les offres rattachées sont ignorées", !ligneDe(renderToStaticMarkup(<Page {...pageProps(ram, null)} annonces={[MARQUE]} />)).includes(MARQUE.titre));
check("bandeau : remises des rattachées d'abord, complétées jusqu'à 8", remisesBandeau([MARQUE], parRemise(DEALS)).join() === "70,60,60,55,40,30,20" && remisesBandeau([MARQUE], Array.from({ length: 20 }, () => deal(50, 100))).length === 8);
check("ligne : masquée sous 4 (titre compris)", !/ev-ligne|Les meilleures promos/.test(renderToStaticMarkup(<Page {...pageProps(ram, null)} deals={parRemise(DEALS).slice(0, 3)} />)) && ligneDefilante(DEALS.slice(0, 4)).length === 0 && ligneDefilante(DEALS.slice(0, 5)).length === 4);
check("ligne : identique quel que soit le filtre", ligneDe(pages.ramFiltre) === ligneDe(pages.ramEnCours));
const css2 = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
check("CSS : translateX 0 → -50 %, ~40 px/s (6 cartes × 192 px / 40 = 28,8 s ; 12 → 57,6 s), pause au survol et au focus, aucune animation sous mouvement réduit", css2.includes(".ev-ligne-piste { animation: ev-defilement") && css2.includes(".ev-ligne-6 { animation-duration: 28.8s; }") && css2.includes(".ev-ligne-12 { animation-duration: 57.6s; }") && /\.ev-ligne:hover \.ev-ligne-piste,\s*\.ev-ligne:focus-within \.ev-ligne-piste \{ animation-play-state: paused; \}/.test(css2) && css2.slice(css2.lastIndexOf("@media (prefers-reduced-motion: reduce)")).includes(".ev-ligne-piste { animation: none; }"));

console.log("\nEV-1b — filtres : contenu exact de la liste « Toutes les promos »");
const listeDe = (h: string) => [...(h.match(/id="liste-evenement"[\s\S]*$/)?.[0] ?? "").matchAll(/Produit (\d+)/g)].map((m) => m[1]).filter((x, i, a) => a.indexOf(x) === i).join();
const avecFiltre = (f: string, deals = parRemise(DEALS)) => listeDe(renderToStaticMarkup(<Page {...pageProps(ram, null, f)} deals={deals} />));
const ids = (ds: { titre: string }[]) => ds.map((d) => d.titre.replace("Produit ", "")).join();
check("Toutes : liste complète triée par remise décroissante (85 % écarté)", avecFiltre("") === ids(parRemise(DEALS)) && avecFiltre("") === "2,3,4,5,6,7");
check("Meilleures promos, moins de 4 deals à -50 % → les 12 plus fortes remises", avecFiltre("meilleures-promos") === "2,3,4,5,6,7");
const FORTES = [deal(30, 100), deal(50, 100), deal(45, 100), deal(48, 100), deal(60, 100), deal(51, 100)];
check("Meilleures promos, 4 deals ou plus à -50 % → ceux-là seulement, triés", ids(meilleuresPromos(FORTES)) === ids([FORTES[0]!, FORTES[2]!, FORTES[3]!, FORTES[1]!]) && avecFiltre("meilleures-promos", parRemise(FORTES)) === ids([FORTES[0]!, FORTES[2]!, FORTES[3]!, FORTES[1]!]));
check("Moins de 100 DH : prix < 100 DH, triés par remise", avecFiltre("moins-de-100") === "2,4,6,7");
check("Moins de 100 DH : prix de 100 DH exclu (strictement inférieur)", petitsPrix([deal(100, 200), deal(99.9, 200)]).length === 1);
const SANS_PETIT = parRemise(DEALS).filter((d) => d.prixPromo >= 100);
const hSansPetit = renderToStaticMarkup(<Page {...pageProps(ram, null, "moins-de-100")} deals={SANS_PETIT} />);
check("aucun deal à moins de 100 DH : choix absent du panneau, ?filtre=moins-de-100 traité comme Toutes", !hSansPetit.includes("Moins de 100 DH") && listeDe(hSansPetit) === ids(SANS_PETIT) && /aria-current="page"[^>]*><span[^>]*>Toutes</.test(hSansPetit));
check("catégorie : ses deals seulement, triés", avecFiltre("mode") === "3" && avecFiltre("high-tech") === "2");
check("preview : ?date_test conservé dans les liens du panneau, absent sinon", renderToStaticMarkup(<Page {...pageProps(bf, editionBf)} dateTest="2026-11-27" />).includes('href="/bons-plans/black-friday?filtre=moins-de-100&amp;date_test=2026-11-27"') && renderToStaticMarkup(<Page {...pageProps(bf, editionBf)} dateTest="2026-11-27" />).includes('href="/bons-plans/black-friday?date_test=2026-11-27"') && !pages.bfEnCours.includes("date_test"));
check("paramètre inconnu → Toutes (liste complète, option Toutes en évidence, pas de point)", avecFiltre("nimporte") === "2,3,4,5,6,7" && !renderToStaticMarkup(<Page {...pageProps(ram, null, "nimporte")} />).includes("rounded-full bg-(--ev-or)\"></span></button>"));
check("les 4 filtres donnent 4 listes différentes", new Set(["", "meilleures-promos", "moins-de-100", "mode"].map((f) => avecFiltre(f, parRemise([...DEALS, ...FORTES])))).size === 4);
check("filtres sans retour en haut : liens du panneau en scroll={false}, liste ramenée sous la barre", /scroll=\{false\}/.test(readFileSync(new URL("../src/components/evenement/FiltresEvenement.tsx", import.meta.url), "utf8")) && /window\.scrollBy/.test(readFileSync(new URL("../src/components/evenement/FiltresEvenement.tsx", import.meta.url), "utf8")));
const panneau = (h: string) => h.match(/<dialog[\s\S]*?<\/dialog>/)?.[0] ?? "";
check("panneau : options dans l'ordre Toutes, Meilleures promos, Moins de 100 DH, puis catégories présentes", [...panneau(pages.ramEnCours).matchAll(/<span class="min-w-0 flex-1 truncate">([^<]+)</g)].map((m) => m[1]).join() === "Toutes,Meilleures promos,Moins de 100 DH,High-Tech,Mode,Maison,Beauté,Sport");
check("panneau : options en liens ?filtre= (Toutes → page sans paramètre), cible ≥ 44 px", panneau(pages.ramEnCours).includes('href="/bons-plans/ramadan"') && panneau(pages.ramEnCours).includes('href="/bons-plans/ramadan?filtre=meilleures-promos"') && (panneau(pages.ramEnCours).match(/<a [^>]*class="flex min-h-11/g) ?? []).length === 8);
const bouton = (h: string) => h.match(/<button[^>]*aria-haspopup="dialog"[\s\S]*?<\/button>/)?.[0] ?? "";
check("bouton « Filtres » : libellé de l'accueil, h-11 (44 px), aucun point sans filtre", />Filtres</.test(bouton(pages.ramEnCours)) && bouton(pages.ramEnCours).includes("h-11") && !bouton(pages.ramEnCours).includes("bg-(--ev-or)"));
check("filtre actif : point rond 8 px --ev-or sans texte, option mise en évidence", /<span aria-hidden="true" class="h-2 w-2 shrink-0 rounded-full bg-\(--ev-or\)"><\/span><\/button>/.test(bouton(pages.ramFiltre)) && /aria-current="page" class="[^"]*bg-accent-soft font-bold text-accent/.test(panneau(pages.ramFiltre)) && (panneau(pages.ramFiltre).match(/aria-current/g) ?? []).length === 1);
const sourceFiltres = readFileSync(new URL("../src/components/evenement/FiltresEvenement.tsx", import.meta.url), "utf8");
check("Échap ferme le panneau et rend le focus au bouton ; panneau = dialog modal", /e\.key === "Escape"[\s\S]*?fermer\(true\)/.test(sourceFiltres) && /if \(rendreFocus\) boutonRef\.current\?\.focus\(\)/.test(sourceFiltres) && sourceFiltres.includes("showModal()"));
check("même style que l'accueil : bouton et panneau tirés de stylesFiltres, partagé avec l'accueil", /from "\.\.\/\.\.\/app\/stylesFiltres\.js"/.test(sourceFiltres) && /from "\.\/stylesFiltres\.js"/.test(readFileSync(new URL("../src/app/FeuilleFiltres.tsx", import.meta.url), "utf8")) && /from "\.\/stylesFiltres\.js"/.test(readFileSync(new URL("../src/app/controlesFiltres.tsx", import.meta.url), "utf8")));
check("bundle : le composant client des filtres n'importe ni filtresFeed ni @fidwastafid/schemas", !/filtresFeed|@fidwastafid\/schemas/.test(sourceFiltres) && !/^import /m.test(readFileSync(new URL("../src/app/stylesFiltres.tsx", import.meta.url), "utf8")));
const bandeau = (h: string) => h.match(/<div aria-hidden="true" class="overflow-hidden ev border-b[\s\S]*?<\/div><\/div><\/div>/)?.[0] ?? "";
check("bandeau fête : remises réelles « -x % » en Scheherazade gras --ev-texte, croissant safran 14 px", /font-arabic font-bold text-\(--ev-texte\)"><span class="tabular-nums">-60 %<\/span><svg aria-hidden="true" viewBox="0 0 100 100" class="pointer-events-none text-\(--ev-safran\)  h-\[14px\] w-\[14px\]/.test(bandeau(pages.ramHors)));
check("bandeau Black Friday : Anton vert, séparateur « ★ » vert", /anton text-\(--ev-vert\)"><span class="tabular-nums">-60 %<\/span><span>★<\/span>/.test(bandeau(pages.bfHors)));
check("bandeau : aria-hidden, défilement ev-defile (figé sous reduced-motion), masqué sous 3 remises", bandeau(pages.ramEnCours).includes("ev-defile") && remisesBandeau(DEALS.slice(0, 2)).length === 0 && !renderToStaticMarkup(<Page {...pageProps(ram, null)} deals={parRemise(DEALS).slice(0, 2)} />).includes("ev-defile"));
check("hors édition : remises de décor = vraies remises des promos de la page", JSON.stringify(remisesBandeau(parRemise(DEALS))) === "[60,60,55,40,30,20]");

// Accueil : la carte remplace le bloc en 3 étapes pendant la période de l'événement.
const BLOC = "du nouveau chaque jour</span>";
const accueil = (j: string) => renderToStaticMarkup(<HeroAccueil carte={evenementEnVue(j) ? propsCarte(j) : null} />);
for (const [j, cas] of [["2027-01-25", "J-14 (Ramadan)"], ["2026-11-27", "pendant l'édition Black Friday"]] as const) {
  const h = accueil(j);
  check(`accueil ${cas} : carte présente, bloc en 3 étapes absent, H1 conservé pour lecteur d'écran`, h.includes("Voir les promos") && !h.includes(BLOC) && !h.includes("La communauté vote") && /<h1 class="sr-only">/.test(h));
}
for (const j of ["2027-01-25", "2026-11-27"]) {
  const titres = [...accueil(j).matchAll(/<h1[^>]*>(.*?)<\/h1>/gs)].map((m) => m[1]);
  check(`accueil ${j}, pendant un événement : un seul h1, au texte exact`, titres.length === 1 && titres[0] === "Les meilleurs bons plans du Maroc, du nouveau chaque jour");
}
const horsPeriode = accueil("2026-12-03");
check("accueil hors période (03/12/2026) : bloc en 3 étapes présent, aucune carte", evenementEnVue("2026-12-03") === null && horsPeriode.includes(BLOC) && horsPeriode.includes("La communauté vote") && !horsPeriode.includes("Voir les promos"));
check("carte : vignettes à dimensions réservées (width/height)", /<img [^>]*width="84" height="52"/.test(renderToStaticMarkup(<HeroAccueil carte={propsCarte("2027-01-25", { vignettes: vignettesBande(DEALS.map((d) => ({ ...d, imageKey: "k" }))) })} />)));

// Calendrier : « Ensuite » une carte par ligne, pleine largeur, 88 px ; titres avec scroll-margin.
check("calendrier : « Ensuite » en une colonne pleine largeur (plus de grille à 2 colonnes)", calAvec.includes('<ul class="flex w-full flex-col gap-3">') && !calAvec.includes("lg:grid-cols-2"));
check("calendrier : toutes les petites cartes à 88 px, Black Friday compris", (calAvec.match(/h-\[88px\]/g) ?? []).length === rubriquesCalendrier("2026-12-03")!.ensuite.length && rubriquesCalendrier("2026-12-03")!.ensuite.some((c) => c.ligne.slug === "black-friday"));
check("calendrier : titres de section avec scroll-margin-top = hauteur de l'en-tête (60 px)", (calAvec.match(/<h2 class="scroll-mt-\[60px\]/g) ?? []).length === 3);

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
  "Les meilleures promos", "Autres bons plans du moment", "Recevoir les meilleures promos du Ramadan sur WhatsApp",
  "En cours", "Fin dans", "jours", "heures", "min", "s", "TOP REMISES", "BLACK FRIDAY", "★",
  // Texte existant de l'accueil (bouton et panneau de filtres)
  "Filtres",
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
check("date « Jusqu'au » au format jour mois", jourMois(editionBf.fin!) === "30 novembre");

// ─── Édition constatée chez les enseignes (EV-MARQUAGE, amendement 63) ──────
console.log("\nEV-MARQUAGE — soldes d'hiver : badge, enseignes, dates, deux blocs");
{
  const constatee = { evenement: "soldes-hiver", annee: 2027, debut: "2027-01-02", finFenetre: "2027-02-28", fermee: false };
  const evenements = avecEditionsConstatees([constatee]);
  const hiver = evenementParSlug("soldes-hiver", evenements)!;
  const edition = etatEvenement(hiver, "2027-01-05").edition!;
  const deux = [{ slug: "kiabi", nom: "Kiabi" }, { slug: "mobilia", nom: "Mobilia" }];
  const ANNONCES = [deal(35, 100), deal(55, 100)];
  const rendre = (p: Partial<Entree>, ed: PageEvenementProps["edition"] = edition) =>
    renderToStaticMarkup(<Page {...pageProps(hiver, ed)} deals={parRemise([...DEALS, ...ANNONCES])} annonces={ANNONCES} {...p} />);
  const ouverte = rendre({ enseignes: deux });
  const fermee = rendre({ enseignes: deux }, null);
  const blocs = (h: string) => [h.split('id="bloc-annonces"')[1]?.split('id="bloc-autres"')[0] ?? "", h.split('id="bloc-autres"')[1] ?? ""];
  const idsDe = (h: string) => new Set([...h.matchAll(/(ev1b\d{6})/g)].map((m) => m[1]!));
  const [un, autres] = blocs(ouverte);
  check("titres des blocs, mot pour mot", [">Offres annoncées par les enseignes<", ">Autres bons plans du moment<", ">Enseignes qui proposent des soldes<"].every((t) => ouverte.includes(t)));
  check("un deal n'est jamais dans les deux blocs", idsDe(un!).size === 2 && ANNONCES.every((d) => idsDe(un!).has(d.publicId) && !idsDe(autres!).has(d.publicId)) && idsDe(autres!).size === 6);
  const badges = (h: string) => (h.match(/>Soldes</g) ?? []).length;
  check("badge « Soldes » : sur chaque carte du bloc 1, aucune du bloc 2", badges(un!) === 2 && badges(autres!) === 0);
  check("badge : frise (cartes, copie et grille fixe) et bandeau (deux copies)", badges(ligneDe(ouverte)) === 4 && badges(statiqueDe(ouverte)) === 2 && badges(ouverte.split("ev-ligne ")[0]!) === 4);
  check("enseignes : liens vers leurs pages, à partir de deux seulement", ouverte.includes('href="/enseigne/kiabi"') && !rendre({ enseignes: deux.slice(0, 1) }).includes("Enseignes qui proposent"));
  check("fin inconnue : aucune date de fin affichée", !/Jusqu(?:'|&#x27;)au|jusqu(?:'|&#x27;)au| au \d/.test(ouverte));
  check("sans édition : ni badge, ni bloc 1, ni enseignes", badges(fermee) === 0 && !/bloc-annonces|bloc-enseignes|Offres annoncées/.test(fermee));
  check("édition fermée ou hors fenêtre : la page revient hors saison", etatEvenement(evenementParSlug("soldes-hiver", avecEditionsConstatees([{ ...constatee, fermee: true }]))!, "2027-01-05").edition === null && etatEvenement(hiver, "2027-03-01").edition === null && etatEvenement(hiver, "2027-01-01").edition === null);
  check("autres événements inchangés", evenements.filter((e) => e.slug !== "soldes-hiver").every((e) => HUBS_EVENEMENTS.includes(e)) && HUBS_EVENEMENTS.every((e) => e.slug === "soldes-hiver" || !e.rattachement));
  const titreDe = (j: string, ev: typeof hiver) => JSON.stringify([h1Evenement(ev, j), textesEvenement(ev, j)]);
  const statique = evenementParSlug("soldes-hiver")!;
  check("hors édition : H1, titre et description identiques à aujourd'hui", titreDe("2026-12-30", hiver) === titreDe("2026-12-30", statique));
  const cal = renderToStaticMarkup(<ListeCalendrier rubriques={rubriquesCalendrier("2027-01-05", evenements)} aujourdhui="2027-01-05" nombre={12} vignettes={[]} whatsapp={null} classeAnton="anton" />);
  check("calendrier : édition en cours sans date de fin inventée", cal.includes("En ce moment") && !/jusqu/i.test(cal));
}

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
  ["page fête", "pastille de remise : texte sur or", V.texte, [V.or], false],
  ["page fête", "encart WhatsApp : --ev-texte sur encart (au lieu de --ev-lien, 4,50:1)", V.texte, [V.encart], false],
  ["page Black Friday", "textes blancs sur vert", V.blanc, [V.vert], false],
  ["page Black Friday", "pastille « En cours » : vert sur blanc", V.vert, [V.blanc], false],
  ["page Black Friday", "étiquettes : texte sur or", V.texte, [V.or], true],
  ["page Black Friday", "compte à rebours : blanc sur vert foncé", V.blanc, [V.vertFonce], false],
  ["page Black Friday", "titres de section Anton 28 px, vert sur plâtre", V.vert, [V.plâtre], true],
  ["page Black Friday", "repère « avant le début » : blanc sur vert foncé", V.blanc, [V.vertFonce], false],
  ["page fête", "bandeau : remises --ev-texte sur blanc", V.texte, [V.blanc], false],
  ["pages événement", "bouton « Filtres » : encre secondaire sur blanc (style de l'accueil)", V.inkMuted, [V.blanc], false],
  ["page fête", "titre de la liste dans la barre collante : encre sur plâtre", V.ink, [V.plâtre], true],
];
for (const [ecran, element, texte, fond, grand] of PAIRES) {
  const r = ratio(texte, empiler(...fond));
  const seuil = grand ? 3 : 4.5;
  check(`${ecran} — ${element} : ${r.toFixed(2)}:1 ≥ ${seuil}`, r >= seuil);
}

// ─── Amendement 54 : deux blocs, filtres, textes, indexation ────────────────
console.log("\nEV-PAGES — deux blocs, filtres de catégorie, soldes d'hiver");
{
  const rendu = (p: Partial<Entree>, filtre?: string, ev = bf, edition: PageEvenementProps["edition"] = editionBf) =>
    renderToStaticMarkup(<Page {...pageProps(ev, edition, filtre)} {...p} />);
  const marque = deal(50, 100, "High-Tech");
  const autre = deal(60, 100, "Mode");
  const autreTech = deal(55, 100, "High-Tech");
  const bloc = (h: string, id: string) => h.split(`id="${id}"`)[1]?.split('id="bloc-autres"')[0]?.split('id="hub-liens"')[0] ?? "";
  const h = rendu({ deals: [marque, autre, autreTech], annonces: [marque] });
  const titre1 = ">Offres annoncées par les enseignes<";
  const titre2 = ">Autres bons plans du moment<";
  check("édition avec offres annoncées : bloc 1 puis bloc 2, titres exacts", h.indexOf(titre1) > 0 && h.indexOf(titre1) < h.indexOf(titre2));
  check("bloc 1 : l'offre annoncée, aucune offre du bloc 2", bloc(h, "bloc-annonces").includes(marque.titre) && !bloc(h, "bloc-annonces").includes(autre.titre) && !bloc(h, "bloc-annonces").includes(autreTech.titre));
  check("bloc 2 : jamais l'offre du bloc 1", !bloc(h, "bloc-autres").includes(marque.titre) && bloc(h, "bloc-autres").includes(autre.titre));
  check("bloc 1 vide : masqué, sans titre ni conteneur", !rendu({ annonces: [] }).includes(titre1) && !rendu({ annonces: [] }).includes("bloc-annonces"));
  const hors = rendu({ deals: [autre], annonces: [marque] }, undefined, bf, null);
  check("hors édition : bloc 2 seul, sous le même titre, offres annoncées ignorées", !hors.includes(titre1) && !hors.includes(marque.titre) && hors.includes(titre2));
  const f = rendu({ deals: [marque, autre, autreTech], annonces: [marque] }, "high-tech");
  check("filtre de catégorie : appliqué aux deux blocs", bloc(f, "bloc-annonces").includes(marque.titre) && bloc(f, "bloc-autres").includes(autreTech.titre) && !bloc(f, "bloc-autres").includes(autre.titre));
  const m = rendu({ deals: [marque, autre], annonces: [marque] }, "mode");
  check("filtre sans offre annoncée dans la catégorie : bloc 1 masqué", !m.includes(titre1) && m.includes(autre.titre));
  const horsLimite = deal(10, 100, "Gaming");
  const trente = Array.from({ length: 30 }, () => deal(50, 100));
  const g = rendu({ deals: [...trente, deal(30, 100, "Gaming")] }, "gaming", bf, null);
  const listeFiltree = g.split('id="liste-evenement-deals"')[1] ?? "";
  check("filtre : appliqué à toute la sélection, avant la limite de 24", g.includes("?filtre=gaming") && (listeFiltree.match(/Produit \d+/g) ?? []).length > 0 && !listeFiltree.includes(trente[0]!.titre) && horsLimite.categorie === "Gaming");
  const toutes = CATEGORIES.filter((c) => c !== "Autre").map((c) => deal(50, 100, c));
  check("aucune restriction par rayon : chaque catégorie présente a son filtre, sur chaque événement", HUBS_EVENEMENTS.every((e) => {
    const html = rendu({ deals: toutes }, undefined, e, null);
    return categoriesDesDeals(toutes).length === toutes.length && categoriesDesDeals(toutes).every((c) => html.includes(`?filtre=${c.slug}"`));
  }));
  check("baisse High-Tech arrondie à 0 % (SEUIL-1) : gardée dans la liste, jamais « -0 % » en décor", parRemise([deal(29900, 30000, "High-Tech")]).length === 1 && remisesDistinctes([deal(29900, 30000, "High-Tech")], 3).length === 0);

  const sh = evenementParSlug("soldes-hiver")!;
  const horsSaison = textesEvenement(sh, "2026-12-16");
  check("soldes d'hiver hors saison : titre validé", horsSaison.titre === "Soldes d'hiver 2027 au Maroc");
  check("soldes d'hiver hors saison : même année dans le titre et l'introduction, toute l'année", ["2026-12-29", "2027-01-31", "2027-02-01", "2027-12-31"].every((j) => {
    const x = textesEvenement(sh, j);
    return x.titre.match(/20\d\d/)![0] === x.intro.match(/20\d\d/)![0];
  }) && textesEvenement(sh, "2027-02-01").titre === "Soldes d'hiver 2028 au Maroc");
  check("soldes d'hiver hors saison : intro validée, année suivante", horsSaison.intro === "Les soldes d'hiver commencent en général début janvier 2027, à des dates fixées par chaque enseigne. En attendant, voici les bons plans du moment.");
  check("soldes d'hiver : année de la prochaine édition (janvier, puis février)", textesEvenement(sh, "2027-01-10").intro.includes("janvier 2027,") && textesEvenement(sh, "2027-02-01").intro.includes("janvier 2028,"));
  const shEdition = { ...sh, editions: [{ debut: "2027-01-02", fin: "2027-01-31", jourJ: "2027-01-02", darija: null, messagePeuDeDeals: "" }] };
  const enSaisonSh = textesEvenement(shEdition, "2027-01-10");
  check("soldes d'hiver en saison : titre validé", enSaisonSh.titre === "Soldes d'hiver 2027 au Maroc : les bonnes affaires");
  check("soldes d'hiver en saison : intro validée", enSaisonSh.intro === "Les soldes d'hiver repérés chez les enseignes au Maroc, mis à jour chaque jour.");
  check("soldes d'hiver : aucune édition déclarée, aucun jour J", sh.editions.length === 0 && sh.joursJ.length === 0);
  check("H1 soldes d'hiver = titre validé", h1Evenement(sh, "2026-12-16") === "Soldes d'hiver 2027 au Maroc" && /<h1[^>]*>Soldes d&#x27;hiver 2027 au Maroc<\/h1>/.test(rendu({ titrePrincipal: h1Evenement(sh, "2026-12-16") }, undefined, sh, null)));
  check("H1 des autres événements inchangé", h1Evenement(bf, "2026-12-16") === "Black Friday" && h1Evenement(ram, "2026-12-16") === "Ramadan");
  check("indexation selon la présence de textes", HUBS_EVENEMENTS.every((e) => etatEvenement(e, "2026-12-16").indexable === (e.textes !== null)) && HUBS_EVENEMENTS.filter((e) => e.textes !== null).map((e) => e.slug).join() === "black-friday,soldes-hiver");
}

// ─── Amendement 54 : complément jusqu'à 24 et pagination ───────────────────
console.log("\nEV-PAGES — liste : complément jusqu'à 24, « Charger plus »");
{
  const n24 = TAILLE_LISTE_EVENEMENT;
  const lot = (n: number, categorie: Deal["categorie"] = "Maison") => Array.from({ length: n }, () => deal(50, 100, categorie));
  const autres = lot(40);
  const c = (annonces: ReturnType<typeof deal>[], filtre?: string, reste = autres) => composerListe(annonces, reste, filtre)!;
  check("aucune rattachée → 24 offres en complément", n24 === 24 && c([]).annonces.length === 0 && c([]).complement.length === 24);
  check("5 rattachées → complément de 19", c(lot(5)).annonces.length === 5 && c(lot(5)).complement.length === 19 && c(lot(5)).suite === null);
  check("24 rattachées → aucun complément, pas de page suivante", c(lot(24)).complement.length === 0 && c(lot(24)).suite === null);
  const trente = lot(30);
  const p1 = c(trente);
  const p2 = composerListe(trente, autres, undefined, p1.suite)!;
  check("30 rattachées → 24 puis « Charger plus » : les 6 suivantes, sans complément", p1.annonces.length === 24 && p1.complement.length === 0 && p2.annonces.length === 6 && p2.suite === null && p2.complement.length === 0 && new Set([...p1.annonces, ...p2.annonces].map((d) => d.publicId)).size === 30);
  const reprise = composerListe(trente.filter((d) => d.publicId !== p1.suite!.apres), autres, undefined, p1.suite)!;
  check("offre du curseur disparue : reprise sans trou ni doublon", reprise.annonces.map((d) => d.publicId).join() === p2.annonces.map((d) => d.publicId).join());
  check("curseur d'un autre filtre : refusé", composerListe(trente, autres, "maison", p1.suite) === null);
  const f = composerListe([...lot(2, "Mode"), ...lot(30)], [...lot(3, "Mode"), ...lot(10)], "mode")!;
  check("filtre : appliqué aux deux parties, seuil compté sur les rattachées filtrées", f.annonces.length === 2 && f.complement.length === 3 && [...f.annonces, ...f.complement].every((d) => d.categorie === "Mode"));
  const h = renderToStaticMarkup(<Page {...pageProps(bf, editionBf)} annonces={trente} />);
  check("page : « Charger plus de deals » quand d'autres offres rattachées restent, sans complément", h.includes("Charger plus de deals") && !h.includes('id="bloc-autres"'));
  check("page : sans suite, pas de bouton « Charger plus »", !pages.bfEnCours.includes("Charger plus"));
}

// ─── Contrôle K1 : repère « promos en cours » et visuel par événement ───────
console.log("\nEV-PAGES — compteur réel et visuel propre à chaque événement (amendement 55)");
{
  const lot = (n: number, categorie: Deal["categorie"] = "Maison") => Array.from({ length: n }, () => deal(50, 100, categorie));
  const html = (ev: typeof bf, edition: PageEvenementProps["edition"], p: Partial<Entree> = {}, filtre?: string) =>
    renderToStaticMarkup(<Page {...pageProps(ev, edition, filtre)} {...p} />);
  const repere = (h: string) => Number(/>(\d+)<\/span><span[^>]*>promos en cours</.exec(h)?.[1]);
  const sh = evenementParSlug("soldes-hiver")!;
  check("compteur : 24 offres affichées, pas la limite de 12", repere(html(sh, null, { deals: lot(40) })) === 24);
  check("compteur : suit le filtre actif", repere(html(sh, null, { deals: [...lot(5, "Mode"), ...lot(30)] }, "mode")) === 5);
  check("compteur : toutes les rattachées, même au-delà de la première page", repere(html(ram, editionRam, { deals: lot(10), annonces: lot(30) })) === 30);
  check("compteur : rattachées + complément", repere(html(ram, editionRam, { deals: lot(40), annonces: lot(5) })) === 24);
  check("compteur Black Friday en édition : même nombre", html(bf, editionBf, { deals: lot(40) }).includes("24 promos · jusqu"));

  const LUNE = 'd="M62 6a46';
  const LANTERNE = "ev-balance";
  const attendu: Record<string, "commerce" | "lunaire" | "neutre"> = {
    "black-friday": "commerce", "soldes-hiver": "neutre", "soldes-ete": "neutre", ramadan: "lunaire", aid: "lunaire", rentree: "neutre",
  };
  check("visuel : les six événements sont couverts", HUBS_EVENEMENTS.map((e) => e.slug).sort().join() === Object.keys(attendu).sort().join());
  for (const e of HUBS_EVENEMENTS) {
    const h = html(e, null, { deals: lot(8) });
    const bande = bandeau(h);
    const lune = h.includes(LUNE);
    const etoile = bande.includes(">★<");
    check(`visuel ${e.slug} : ${attendu[e.slug]}`,
      attendu[e.slug] === "lunaire" ? lune && h.includes(LANTERNE) && !etoile : !lune && !h.includes(LANTERNE) && etoile && bande.includes("anton") === (attendu[e.slug] === "commerce"));
  }
}

// ─── EV-CONTENU-a : questions fréquentes (textes validés le 16/12) ─────────
console.log("\nEV-CONTENU-a — questions fréquentes des soldes d'hiver");
{
  const attendu: [string, string][] = [
    ["Quand commencent les soldes d'hiver au Maroc ?", "Il n'y a pas de date officielle au Maroc : chaque enseigne fixe la sienne. Les soldes d'hiver commencent en général début janvier, juste après les fêtes de fin d'année."],
    ["Quelles enseignes font les soldes d'hiver ?", "Il n'y a pas de liste officielle : chaque enseigne décide de faire des soldes ou non. Quand une enseigne présente une offre comme soldes, elle apparaît en premier sur cette page."],
    ["Les offres de cette page sont-elles toutes des soldes ?", "Non. Quand des enseignes annoncent des offres comme soldes, elles apparaissent en premier. Les autres bons plans du moment complètent la page ; ils ne sont pas présentés comme des soldes."],
    ["D'où viennent les prix ?", "Chaque offre affiche le prix d'origine indiqué par l'enseigne et la remise. Les prix sont relevés chaque jour sur le site de l'enseigne."],
  ];
  const sh = evenementParSlug("soldes-hiver")!;
  check("titre du bloc exact", TITRE_BLOC_FAQ === "Questions fréquentes");
  check("questions et réponses identiques aux textes validés, dans l'ordre", JSON.stringify(sh.faq?.map((q) => [q.question, q.reponse])) === JSON.stringify(attendu));
  const echappe = (s: string) => s.replaceAll("'", "&#x27;");
  const edition = { debut: "2027-01-02", fin: "2027-01-31", jourJ: "2027-01-02", darija: null, messagePeuDeDeals: "" };
  for (const [nom, ed] of [["hors saison", null], ["en saison", edition]] as const) {
    const h = renderToStaticMarkup(<Page {...pageProps(sh, ed)} liens={[{ href: "/categorie/mode", libelle: "Mode" }]} />);
    const bloc = h.indexOf(">Questions fréquentes</h2>");
    check(`soldes d'hiver ${nom} : bloc sous la liste, avant les liens de catégorie`, bloc > h.indexOf('id="liste-evenement"') && bloc < h.indexOf('id="hub-liens"'));
    check(`soldes d'hiver ${nom} : les quatre questions et réponses rendues`, attendu.every(([q, r]) => h.includes(`>${echappe(q)}</h3>`) && h.includes(`>${echappe(r)}</p>`)));
    check(`soldes d'hiver ${nom} : aucune donnée structurée FAQPage`, !h.includes("FAQPage"));
  }
  check("aucun autre événement n'a de bloc", HUBS_EVENEMENTS.filter((e) => e.slug !== "soldes-hiver").every((e) => e.faq === null && !renderToStaticMarkup(<Page {...pageProps(e, null)} />).includes("Questions fréquentes")));
}

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
