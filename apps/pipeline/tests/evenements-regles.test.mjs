// Offres rattachées à un événement (EV-MARQUAGE, amendement 63) : règles pures, aucun réseau, aucune base.
import test from "node:test";
import assert from "node:assert/strict";
import { classerLibelle, comparerPrix, deciderEdition, editionsPossibles, evaluerEnseigne, EVENEMENTS, jugerBaisse, validerEvenements } from "@fidwastafid/ingestion/lib/evenements.mjs";

const HIVER = "soldes-hiver";
const nature = (texte, evenement = HIVER, edition = "2027") => classerLibelle(texte, evenement, edition);

test("libellés qui nomment l'édition", () => {
  for (const t of ["Soldes 2027", "Soldes d'hiver 2027", "SOLDES HIVER 2026-2027", "Soldes hiver 2026/27", "Soldes d’hiver 2027", "Solde hiver 2027"]) assert.equal(nature(t), "edition", t);
});

test("libellés de saison et libellés génériques (titres réels de l'audit du 16/12)", () => {
  for (const t of ["Soldes d'hiver", "SOLDES D&#39;HIVER", "Soldes hiver -50%"]) assert.equal(nature(t), "saison", t);
  for (const t of ["SOLDES", "Soldes", "C'est parti pour les soldes!", "SOLDES : JUSQU'À -50%", "Soldes : Jusqu'à -50 % (homme)", "Les T-shirts: SOLDES jusqu'à -50%"]) assert.equal(nature(t), "generique", t);
});

test("pièges : aucun signal", () => {
  for (const t of [
    "Soldé", "Produit soldé", "Articles soldés", "Prix soldé", "prix soldes", "Déstockage", "Promo", "Promotions", "Vente flash", "Outlet", "Hors soldes",
    "Soldes d'été", "Solde d'été -50%", "SOLDES ETE", "Soldes de printemps", "Soldes 2025", "Soldes d'hiver 2025", "Soldes 2028", "Soldes hiver 2025-2026", "Soldes 2025-2026", "Soldes d'été 2026", "Prix soldé 2026",
    "Black Friday", "Soldes Black Friday", "Solde", "Solde de tout compte", "Collection hiver 2027", "Artciles pour femmes à 100 DH!", "", null,
  ]) assert.equal(nature(t), null, String(t));
});

test("soldes d'été : jamais marqués par l'hiver, et l'inverse non plus", () => {
  assert.equal(nature("Soldes d'hiver 2027", "soldes-ete"), null);
  assert.equal(nature("Solde d'été -50%", "soldes-ete"), "saison");
});

test("« White Friday » vaut « Black Friday » ; les autres événements sont prêts mais sans fenêtre", () => {
  assert.equal(nature("White Friday", "black-friday"), "generique");
  assert.equal(nature("Black Friday 2027", "black-friday"), "edition");
  assert.equal(nature("Ramadan 2027", "ramadan"), "edition");
  assert.equal(nature("Rentrée 2026-2027", "rentree", "2026"), "edition");
  assert.deepEqual(Object.entries(EVENEMENTS).filter(([, e]) => e.actif).map(([s]) => s), [HIVER]);
});

test("fenêtre : du 26/12 au 28/02, référence au 22/12", () => {
  for (const j of ["2026-12-22", "2026-12-23", "2026-12-25", "2027-03-01", "2027-07-01"]) assert.deepEqual(editionsPossibles(j), [], j);
  for (const j of ["2026-12-26", "2026-12-31", "2027-01-01", "2027-02-28"]) {
    const [e, ...reste] = editionsPossibles(j);
    assert.equal(reste.length, 0);
    assert.deepEqual([e.edition, e.debutFenetre, e.finFenetre, e.reference, e.pageNouvelleDepuis], ["2027", "2026-12-26", "2027-02-28", "2026-12-22", "2026-12-23"], j);
  }
});

const [EDITION] = editionsPossibles("2027-01-05");
/** `n` produits, dont `baisses` moins chers que leur référence ; une offre publiée pour chacun des `offres` premiers. */
function cas({ n = 100, baisses = 0, offres = 60, titre = "SOLDES", publieLe = null, sansReference = 0, etiquettes = [], pages } = {}) {
  const liens = Array.from({ length: n }, (_, i) => `/products/p${i}`);
  const prix = new Map(liens.map((l, i) => [l, { jour: i < baisses ? 70 : 100, reference: i >= n - sansReference ? null : 100 }]));
  return evaluerEnseigne({
    edition: EDITION,
    pages: pages ?? (titre ? [{ titre, url: "https://exemple.test/collections/s", publieLe, produits: liens }] : []),
    etiquettes: etiquettes.map((e) => ({ produits: liens, ...e })),
    prix,
    offres: new Map(liens.slice(0, offres).map((l, i) => [l, [String(i + 1)]])),
  });
}

test("cas 2 : 29 % ne suffit pas, 30 % suffit", () => {
  assert.equal(cas({ baisses: 29 }).enSoldes, false);
  const r = cas({ baisses: 30 });
  assert.deepEqual([r.enSoldes, r.cas, r.compares, r.enBaisse, r.offres], [true, 2, 100, 30, 60]);
});

test("cas 2 : 19 produits comparés, pas de conclusion ; 20, conclusion", () => {
  const r = cas({ n: 40, baisses: 19, sansReference: 21, offres: 40 });
  assert.deepEqual([r.enSoldes, r.compares, r.signaux[0].verdict], [false, 19, "sans_conclusion"]);
  const s = cas({ n: 40, baisses: 20, sansReference: 20, offres: 40 });
  assert.deepEqual([s.enSoldes, s.cas, s.compares], [true, 2, 20]);
  assert.equal(jugerBaisse({ compares: 20, enBaisse: 5 }), "sans_baisse");
});

test("produit sans référence, sans prix du jour ou en double : exclu du calcul ; prix égal ou en hausse : pas une baisse", () => {
  const prix = new Map([["a", { jour: 50, reference: null }], ["b", { jour: null, reference: 100 }], ["c", { jour: 100, reference: 100 }], ["d", { jour: 120, reference: 100 }], ["e", { jour: 99, reference: 100 }]]);
  assert.deepEqual(comparerPrix(["a", "b", "c", "d", "e", "e", "inconnu"], prix), { compares: 3, enBaisse: 1 });
});

test("page permanente sans baisse : jamais en soldes, même avec 60 offres publiées", () => {
  const r = cas({ baisses: 1 });
  assert.deepEqual([r.enSoldes, r.cas, r.marques.size], [false, null, 0]);
});

test("dix offres au moins", () => {
  assert.equal(cas({ baisses: 100, offres: 9 }).enSoldes, false);
  assert.equal(cas({ baisses: 100, offres: 10 }).enSoldes, true);
  assert.equal(cas({ titre: "Soldes 2027", offres: 9 }).enSoldes, false);
});

test("cas 1 : page ou étiquette nommant l'édition, sans aucune baisse mesurée", () => {
  const page = cas({ titre: "Soldes d'hiver 2027" });
  assert.deepEqual([page.enSoldes, page.cas], [true, 1]);
  assert.deepEqual(page.marques.get("1"), { signal: "S1", libelle: "Soldes d'hiver 2027", url: "https://exemple.test/collections/s" });
  const etiquette = cas({ titre: null, etiquettes: [{ origine: "etiquette", libelle: "Soldes 2027" }] });
  assert.deepEqual([etiquette.enSoldes, etiquette.cas, etiquette.marques.get("1").signal, etiquette.marques.get("1").url], [true, 1, "S2", null]);
});

test("« Soldes d'hiver » sans année : cas 1 si la page date du 23/12 ou après, sinon cas 2", () => {
  assert.equal(cas({ titre: "Soldes d'hiver", publieLe: "2026-12-23T00:00:00Z" }).cas, 1);
  assert.equal(cas({ titre: "Soldes d'hiver", publieLe: "2026-12-22T23:59:00Z" }).enSoldes, false);
  assert.equal(cas({ titre: "Soldes d'hiver" }).enSoldes, false); // date absente
  assert.equal(cas({ titre: "Soldes d'hiver", publieLe: "pas une date" }).enSoldes, false);
  assert.equal(cas({ titre: "Soldes d'hiver", baisses: 40 }).cas, 2);
  assert.equal(cas({ titre: "Soldes", publieLe: "2027-01-02T00:00:00Z" }).enSoldes, false); // générique : jamais cas 1
});

test("année précédente (« Soldes d'hiver 2026 », « Soldes 2026 ») : générique, donc cas 2 seulement", () => {
  for (const titre of ["Soldes d'hiver 2026", "Soldes 2026"]) {
    assert.equal(nature(titre), "generique", titre);
    const baisse = cas({ titre, baisses: 90, offres: 10 });
    assert.deepEqual([baisse.enSoldes, baisse.cas, baisse.compares, baisse.enBaisse, baisse.offres], [true, 2, 100, 90, 10], titre);
    assert.equal(cas({ titre, baisses: 0 }).enSoldes, false, titre);
    // Page publiée après le 23/12 : toujours cas 2, jamais cas 1.
    const recente = { titre, publieLe: "2026-12-27T10:00:00Z" };
    assert.equal(cas(recente).enSoldes, false, titre);
    assert.equal(cas({ ...recente, baisses: 90 }).cas, 2, titre);
    // Même règle pour une étiquette et pour des titres de produits.
    for (const origine of ["etiquette", "titre"]) assert.equal(cas({ titre: null, etiquettes: [{ origine, libelle: titre }], baisses: 90 }).cas, 2, origine);
    // Une seule enseigne ainsi : l'édition n'ouvre pas.
    assert.equal(decider("surveillee", "2027-01-05", [c("2027-01-05", "a", baisse.cas)]).action, null, titre);
  }
  assert.equal(nature("Soldes 2026-2027"), "edition");
  assert.equal(nature("Soldes 2026", "soldes-ete"), null); // les autres événements ne changent pas
  assert.equal(nature("Black Friday 2026", "black-friday"), null);
});

test("page datée de 2025, soldes d'été, « prix soldé », collection vide : rien, même avec une forte baisse", () => {
  for (const titre of ["Soldes 2025", "Soldes d'hiver 2025", "Soldes 2025-2026", "Soldes d'été", "Soldes d'été 2026", "Prix soldé"]) assert.equal(cas({ titre, baisses: 100 }).signaux.length, 0, titre);
  assert.equal(cas({ pages: [{ titre: "Soldes 2027", url: "https://exemple.test/x", produits: [] }] }).signaux.length, 0);
});

test("titres de produits : regroupés pour le calcul, preuve gardée par produit", () => {
  const liens = Array.from({ length: 30 }, (_, i) => `/p/${i}`);
  const r = evaluerEnseigne({
    edition: EDITION,
    pages: [],
    etiquettes: liens.map((l, i) => ({ origine: "titre", libelle: `SOLDES Crème ${i}`, produits: [l] })),
    prix: new Map(liens.map((l, i) => [l, { jour: i < 9 ? 50 : 100, reference: 100 }])),
    offres: new Map(liens.map((l, i) => [l, [String(i)]])),
  });
  assert.deepEqual([r.enSoldes, r.cas, r.compares, r.enBaisse, r.marques.get("4").libelle], [true, 2, 30, 9, "SOLDES Crème 4"]);
});

test("une page en baisse ne valide pas une autre page qui ne baisse pas", () => {
  const a = Array.from({ length: 40 }, (_, i) => `/a/${i}`);
  const b = Array.from({ length: 40 }, (_, i) => `/b/${i}`);
  const r = evaluerEnseigne({
    edition: EDITION,
    pages: [{ titre: "Soldes femme", url: "https://e.test/a", produits: a }, { titre: "Soldes homme", url: "https://e.test/b", produits: b }],
    etiquettes: [],
    prix: new Map([...a.map((l) => [l, { jour: 50, reference: 100 }]), ...b.map((l) => [l, { jour: 100, reference: 100 }])]),
    offres: new Map([...a, ...b].map((l) => [l, [l]])),
  });
  assert.equal(r.offres, 40);
  assert.ok([...r.marques.keys()].every((id) => id.startsWith("/a/")));
});

// ───── éditions, dates simulées
const c = (jour, enseigne, casConstate, lectureComplete = true) => ({ jour, enseigne, enSoldes: casConstate !== null, cas: casConstate, lectureComplete });
const decider = (etat, jour, constats) => deciderEdition({ etat, jour, finFenetre: "2027-02-28", constats });

test("ouverture : une enseigne en cas 1 ouvre, une seule en cas 2 n'ouvre pas, deux en cas 2 ouvrent", () => {
  assert.deepEqual(decider("surveillee", "2027-01-05", [c("2027-01-05", "a", 1)]), { action: "ouvrir", debut: "2027-01-05" });
  assert.equal(decider("surveillee", "2027-01-05", [c("2027-01-05", "a", 2)]).action, null);
  assert.equal(decider("surveillee", "2027-01-05", [c("2027-01-05", "a", 2), c("2027-01-05", "b", 2)]).action, "ouvrir");
});

test("ouverture : deux enseignes à des jours différents n'ouvrent pas ; le début est la première constatation", () => {
  assert.equal(decider("surveillee", "2027-01-06", [c("2027-01-05", "a", 2), c("2027-01-06", "b", 2)]).action, null);
  assert.deepEqual(decider("surveillee", "2027-01-06", [c("2027-01-04", "a", 2), c("2027-01-06", "a", 2), c("2027-01-06", "b", 2)]), { action: "ouvrir", debut: "2027-01-04" });
  assert.equal(decider("surveillee", "2027-03-01", [c("2027-03-01", "a", 1)]).action, null);
});

const jourN = (n) => new Date(Date.UTC(2027, 0, 10 + n)).toISOString().slice(0, 10);
test("fermeture : au 7e jour sans signal, pas au 6e", () => {
  const constats = (n) => [c(jourN(0), "a", 1), ...Array.from({ length: n }, (_, i) => c(jourN(i + 1), "a", null))];
  assert.deepEqual(decider("ouverte", jourN(6), constats(6)), { action: null, joursSansSignal: 6 });
  assert.deepEqual(decider("ouverte", jourN(7), constats(7)), { action: "fermer", motif: "sans_signal", fin: jourN(7) });
});

test("fermeture : collecte manquée, source injoignable ou lecture partielle ne comptent pas", () => {
  const manquee = [c(jourN(0), "a", 1), ...[1, 2, 3, 5, 6, 7].map((n) => c(jourN(n), "a", null))]; // aucun constat le jour 4
  assert.equal(decider("ouverte", jourN(7), manquee).joursSansSignal, 6);
  const partielle = [c(jourN(0), "a", 1), ...[1, 2, 3, 4, 5, 6, 7].map((n) => c(jourN(n), "a", null, n !== 4))];
  assert.equal(decider("ouverte", jourN(7), partielle).joursSansSignal, 6);
  // Deux enseignes : la seconde est injoignable chaque jour, l'autre sans signal → aucun jour compté.
  const deux = [c(jourN(0), "a", 2), c(jourN(0), "b", 2), ...Array.from({ length: 10 }, (_, i) => c(jourN(i + 1), "a", null))];
  assert.deepEqual(decider("ouverte", jourN(10), deux), { action: null, joursSansSignal: 0 });
});

test("fermeture : un signal revenu remet le compte à zéro ; fin de fenêtre", () => {
  const retour = [c(jourN(0), "a", 1), ...[1, 2, 3, 4, 5, 6].map((n) => c(jourN(n), "a", null)), c(jourN(7), "a", 1), c(jourN(8), "a", null)];
  assert.deepEqual(decider("ouverte", jourN(8), retour), { action: null, joursSansSignal: 1 });
  assert.equal(decider("ouverte", "2027-02-28", [c("2027-02-28", "a", 1)]).action, null);
  assert.deepEqual(decider("ouverte", "2027-03-01", [c("2027-02-28", "a", 1)]), { action: "fermer", motif: "fin_fenetre", fin: "2027-02-28" });
});

test("champ reçu : forme contrôlée", () => {
  const bon = { version: 1, lecture: "complete", pages: [{ titre: "Soldes", url: "https://e.test/s", publieLe: null, produits: ["https://e.test/p"] }], etiquettes: [] };
  assert.equal(validerEvenements(bon), bon);
  for (const faux of [null, "x", {}, { ...bon, version: 2 }, { ...bon, lecture: "oui" }, { ...bon, pages: null }, { ...bon, pages: [{ titre: "x", url: "javascript:1", produits: [] }] }, { ...bon, etiquettes: [{ libelle: "", produits: [] }] }, { ...bon, etiquettes: [{ libelle: "x", produits: Array(20_001).fill("l") }] }]) {
    assert.throws(() => validerEvenements(faux), /champ « evenements » invalide/);
  }
});
