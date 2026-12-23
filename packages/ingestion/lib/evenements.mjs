// ============================================================
// FIDWASTAFID — Offres rattachées à un événement : règles (lot EV-MARQUAGE, amendement 63)
//
// SOURCE UNIQUE des règles, partagée par la collecte (quelles pages lire, quelles étiquettes envoyer) et par le
// serveur (l'enseigne est-elle en soldes, l'édition s'ouvre-t-elle). Fonctions PURES : ni réseau, ni base, ni horloge.
//
// Seuls les libellés écrits par l'enseigne comptent (titre de page, étiquette, titre du produit) ; jamais une adresse,
// une description, un nom d'image ou une bannière.
// ============================================================

import { jourMaroc } from "@fidwastafid/schemas";
import { decoderEntitesHtml } from "./entites-html.mjs";

/** Enseigne « en soldes » : offres publiées ou publiables portant un signal qui compte. */
export const MIN_OFFRES = 10;
/** Cas 2 : produits comparés au minimum, et part minimale de prix en baisse (en %). */
export const MIN_COMPARES = 20;
export const PART_BAISSE = 30;
/** Fermeture : jours comptés sans aucune enseigne en soldes. */
export const JOURS_SANS_SIGNAL = 7;
/** Ouverture : nombre d'enseignes le même jour (une seule suffit dans le cas 1). */
export const MIN_ENSEIGNES = 2;

/** Ce que chaque source permet de lire. bringo : rayons à confirmer, donc absent. */
export const SOURCES_MARQUABLES = {
  guzelhome: { pages: true, etiquettes: true },
  kiabi: { pages: true, etiquettes: true },
  mobilia: { pages: true },
  monjouet: { pages: true, etiquettes: true },
  universparadiscount: { titres: true },
};

/**
 * Événements. `actif: false` : les règles de libellé sont prêtes, mais sans fenêtre validée rien n'est lu ni marqué.
 * `annees(e)` : écritures de l'année acceptées pour l'édition `e` (« 2027 », « 2026-2027 »).
 * `anneesGeneriques(e)` : années qui ne nomment pas l'édition sans l'exclure. Des soldes d'hiver lancées fin décembre
 * 2026 peuvent s'écrire « 2026 » : le libellé est générique, la baisse des prix décide (cas 2 seulement).
 */
export const EVENEMENTS = {
  "soldes-hiver": {
    nom: "Soldes d'hiver",
    actif: true,
    // Fenêtre du 26/12 au 28/02 ; l'édition porte l'année où elle se termine.
    fenetre: { debut: "12-26", fin: "02-28" },
    reference: "12-22",
    pageNouvelleDepuis: "12-23",
    famille: "soldes",
    saison: "hiver",
    annees: (e) => [[e], [e - 1, e]],
    anneesGeneriques: (e) => [[e - 1]],
  },
  "soldes-ete": { nom: "Soldes d'été", actif: false, famille: "soldes", saison: "ete", annees: (e) => [[e]] },
  "black-friday": { nom: "Black Friday", actif: false, famille: "black-friday", annees: (e) => [[e]] },
  ramadan: { nom: "Ramadan", actif: false, famille: "ramadan", annees: (e) => [[e]] },
  aid: { nom: "Aïd", actif: false, famille: "aid", annees: (e) => [[e]] },
  rentree: { nom: "Rentrée", actif: false, famille: "rentree", annees: (e) => [[e], [e, e + 1]] },
};

const LETTRE = "\\p{L}";
const mot = (motif) => new RegExp(`(?<!${LETTRE})(?:${motif})(?!${LETTRE})`, "u");

const SAISONS = { hiver: mot("hiver|hivernale?s?|winter"), ete: mot("ete|summer"), autre: mot("printemps|automne|mi[ -]?saisons?") };
const FAMILLES = {
  "black-friday": mot("(?:black|white)[ -]?friday"),
  ramadan: mot("ramadan"),
  aid: mot("aid"),
  rentree: mot("rentree"),
};
const SOLDES = mot("soldes");
const SOLDE = mot("solde");
/** « prix soldes », « articles soldes », « hors soldes »… : un état du produit ou une exclusion, pas l'événement. */
const FAUX_SOLDES = mot("(?:prix|articles?|produits?|modeles?|hors|non|avant|apres|bientot|pre)[ -]+(?:les? |des? )?soldes?");

/** « soldé(e)(s) » s'écarte AVANT la perte des accents, sinon il deviendrait « solde(s) ». */
const PARTICIPE = /(?<!\p{L})sold(?:é|ée|és|ées)(?!\p{L})/gu;

function normaliser(texte) {
  return decoderEntitesHtml(String(texte ?? ""))
    .normalize("NFC")
    .toLowerCase()
    .replace(PARTICIPE, " ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘`]/g, "'")
    .replace(/[_\s]+/g, " ")
    .trim();
}

/** Années écrites : [[2027]], [[2026, 2027]] pour « 2026-2027 » ou « 2026/27 ». Un montant (« 2000 DH ») n'en est pas une. */
function anneesDe(texte) {
  const trouvees = [];
  const reste = texte.replace(/(?<!\d)(20\d\d)\s*[-/–]\s*(20\d\d|\d\d)(?!\d)/g, (tout, a, b) => {
    const fin = b.length === 2 ? 2000 + Number(b) : Number(b);
    if (fin !== Number(a) + 1) return tout;
    trouvees.push([Number(a), fin]);
    return " ";
  });
  for (const m of reste.matchAll(/(?<!\d)20\d\d(?!\d)(?!\s*(?:dhs?|mad|dirhams?|€|produits|articles))/g)) trouvees.push([Number(m[0])]);
  return trouvees;
}

const memes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Ce que dit un libellé pour l'édition d'un événement :
 *  - « edition »   : il nomme l'édition (soldes avec 2027, ou hiver 2026-2027) ;
 *  - « saison »    : il nomme l'événement, sans année (« Soldes d'hiver ») ;
 *  - « generique » : il parle de soldes sans saison ni année (« SOLDES »), ou avec l'année précédente (soldes d'hiver) ;
 *  - null          : il ne concerne pas cet événement, ou une autre année.
 * @returns {"edition" | "saison" | "generique" | null}
 */
export function classerLibelle(texte, evenement, edition) {
  const regle = EVENEMENTS[evenement];
  if (!regle) throw new Error(`événement inconnu : ${evenement}`);
  const t = normaliser(texte);
  if (!t) return null;

  const annees = anneesDe(t);
  const acceptees = regle.annees(Number(edition));
  const generiques = regle.anneesGeneriques?.(Number(edition)) ?? [];
  const parmi = (a, liste) => liste.some((b) => memes(a, b));
  if (annees.some((a) => !parmi(a, acceptees) && !parmi(a, generiques))) return null; // datée d'une autre édition
  const datee = annees.length > 0;
  const anneePrecedente = annees.some((a) => parmi(a, generiques));

  // Un libellé qui nomme un autre événement ne compte pour aucun des deux.
  if (Object.entries(FAMILLES).some(([famille, motif]) => famille !== regle.famille && motif.test(t))) return null;

  if (regle.famille !== "soldes") {
    if (!FAMILLES[regle.famille].test(t)) return null;
    return datee ? "edition" : "generique";
  }

  if (FAUX_SOLDES.test(t)) return null;
  const autres = Object.entries(SAISONS).filter(([s]) => s !== regle.saison);
  if (autres.some(([, motif]) => motif.test(t))) return null;
  const saison = SAISONS[regle.saison].test(t);
  // « solde » au singulier (reste, solde de compte) n'est un signal qu'avec la saison ou l'année.
  if (!SOLDES.test(t) && !(SOLDE.test(t) && (saison || datee))) return null;
  if (anneePrecedente) return "generique"; // jamais le cas 1, même sur une page récente
  if (datee) return "edition";
  return saison ? "saison" : "generique";
}

/**
 * Éditions dont la fenêtre contient `jour` (AAAA-MM-JJ, jour marocain).
 * @returns {{ evenement: string, edition: string, nom: string, debutFenetre: string, finFenetre: string, reference: string, pageNouvelleDepuis: string }[]}
 */
export function editionsPossibles(jour) {
  const annee = Number(jour.slice(0, 4));
  const sorties = [];
  for (const [evenement, r] of Object.entries(EVENEMENTS)) {
    if (!r.actif) continue;
    const aCheval = r.fenetre.fin < r.fenetre.debut;
    for (const e of [annee, annee + 1]) {
      const avant = aCheval ? e - 1 : e;
      const debutFenetre = `${avant}-${r.fenetre.debut}`;
      const finFenetre = `${e}-${r.fenetre.fin}`;
      if (jour < debutFenetre || jour > finFenetre) continue;
      sorties.push({ evenement, edition: String(e), nom: r.nom, debutFenetre, finFenetre, reference: `${avant}-${r.reference}`, pageNouvelleDepuis: `${avant}-${r.pageNouvelleDepuis}` });
    }
  }
  return sorties;
}

/** Nature d'un libellé pour l'une au moins des éditions possibles (collecte : que lire, que envoyer), la plus précise. */
export function natureLibelle(texte, editions) {
  const natures = editions.map((e) => classerLibelle(texte, e.evenement, e.edition));
  return ["edition", "saison", "generique"].find((n) => natures.includes(n)) ?? null;
}

/** Part de baisse : au moins 30 % des produits comparés, 20 produits comparés au moins. */
export function jugerBaisse({ compares, enBaisse }) {
  if (compares < MIN_COMPARES) return "sans_conclusion";
  return enBaisse * 100 >= PART_BAISSE * compares ? "baisse" : "sans_baisse";
}

/** Compare le prix du jour au prix de référence ; sans l'un des deux, le produit est exclu du calcul. */
export function comparerPrix(produits, prix) {
  let compares = 0;
  let enBaisse = 0;
  for (const lien of new Set(produits)) {
    const p = prix.get(lien);
    if (!(p?.reference > 0) || !(p?.jour > 0)) continue;
    compares++;
    if (p.jour < p.reference) enBaisse++;
  }
  return { compares, enBaisse };
}

/**
 * Une enseigne est-elle en soldes ce jour ?
 * @param {{
 *   edition: ReturnType<typeof editionsPossibles>[number],
 *   pages: { titre: string, url: string, publieLe?: string | null, produits: string[] }[],
 *   etiquettes: { origine?: "etiquette" | "titre", libelle: string, produits: string[] }[],
 *   prix: Map<string, { jour: number | null, reference: number | null }>,
 *   offres: Map<string, string[]>,
 * }} p  `produits` et clés de `prix` et `offres` : liens canoniques ; `offres` : identifiants des deals publiés ou publiables.
 */
export function evaluerEnseigne({ edition, pages, etiquettes, prix, offres }) {
  const signaux = [];
  for (const p of pages) {
    const nature = classerLibelle(p.titre, edition.evenement, edition.edition);
    if (!nature || p.produits.length === 0) continue; // page vide : elle n'annonce rien
    const publie = p.publieLe ? new Date(p.publieLe) : null;
    const nouvelle = publie !== null && !Number.isNaN(publie.getTime()) && jourMaroc(publie) >= edition.pageNouvelleDepuis;
    signaux.push({ signal: "S1", libelle: p.titre, url: p.url, nature, explicite: nature === "edition" || (nature === "saison" && nouvelle), produits: p.produits });
  }
  // Un titre de produit ne décrit que lui : les titres de même nature forment un seul signal.
  const titres = new Map();
  for (const e of etiquettes) {
    const nature = classerLibelle(e.libelle, edition.evenement, edition.edition);
    if (!nature || e.produits.length === 0) continue;
    const explicite = nature === "edition";
    if (e.origine === "titre") {
      const groupe = titres.get(explicite) ?? { signal: "S2", libelle: "titres des produits", url: null, nature: explicite ? "edition" : "generique", explicite, produits: [], preuves: new Map() };
      for (const lien of e.produits) {
        groupe.produits.push(lien);
        groupe.preuves.set(lien, e.libelle);
      }
      titres.set(explicite, groupe);
    } else signaux.push({ signal: "S2", libelle: e.libelle, url: null, nature, explicite, produits: e.produits });
  }
  signaux.push(...titres.values());

  for (const s of signaux) {
    Object.assign(s, comparerPrix(s.produits, prix));
    s.verdict = s.explicite ? "explicite" : jugerBaisse(s);
    s.compte = s.verdict === "explicite" || s.verdict === "baisse";
  }

  // Preuve gardée par offre : signal explicite d'abord, page avant étiquette.
  const retenus = signaux.filter((s) => s.compte).sort((a, b) => Number(b.explicite) - Number(a.explicite) || a.signal.localeCompare(b.signal));
  const marques = new Map();
  let explicites = 0;
  for (const s of retenus) {
    for (const lien of s.produits) {
      for (const id of offres.get(lien) ?? []) {
        if (marques.has(id)) continue;
        marques.set(id, { signal: s.signal, libelle: s.preuves?.get(lien) ?? s.libelle, url: s.url });
        if (s.explicite) explicites++;
      }
    }
  }
  const enSoldes = marques.size >= MIN_OFFRES;
  const meilleur = [...(retenus.length ? retenus : signaux)].sort((a, b) => b.compares - a.compares)[0];
  return {
    enSoldes,
    cas: enSoldes ? (explicites > 0 ? 1 : 2) : null,
    offres: marques.size,
    compares: meilleur?.compares ?? 0,
    enBaisse: meilleur?.enBaisse ?? 0,
    marques,
    signaux: signaux.map((s) => ({ signal: s.signal, libelle: s.libelle, url: s.url, nature: s.nature, produits: new Set(s.produits).size, compares: s.compares, enBaisse: s.enBaisse, verdict: s.verdict })),
  };
}

/**
 * Décision sur une édition, à partir des constats déjà écrits (celui du jour compris).
 * Un jour ne compte comme « sans signal » que si toutes les enseignes déjà constatées en soldes ont été lues
 * entièrement ce jour-là : une collecte manquée ou une source injoignable n'y contribue pas.
 * @param {{ etat: string, jour: string, finFenetre: string, constats: { jour: string, enseigne: string, enSoldes: boolean, cas: number | null, lectureComplete: boolean }[] }} p
 * @returns {{ action: "ouvrir", debut: string } | { action: "fermer", motif: "sans_signal" | "fin_fenetre", fin: string } | { action: null, joursSansSignal?: number }}
 */
export function deciderEdition({ etat, jour, finFenetre, constats }) {
  const positifs = constats.filter((c) => c.enSoldes);
  if (etat !== "ouverte") {
    const duJour = positifs.filter((c) => c.jour === jour);
    if (jour > finFenetre || !(duJour.length >= MIN_ENSEIGNES || duJour.some((c) => c.cas === 1))) return { action: null };
    return { action: "ouvrir", debut: positifs.map((c) => c.jour).sort()[0] };
  }
  if (jour > finFenetre) return { action: "fermer", motif: "fin_fenetre", fin: finFenetre };
  const dernier = positifs.map((c) => c.jour).sort().at(-1);
  const membres = new Set(positifs.map((c) => c.enseigne));
  const lues = new Map();
  for (const c of constats) {
    if (c.jour <= dernier || !c.lectureComplete || !membres.has(c.enseigne)) continue;
    lues.set(c.jour, (lues.get(c.jour) ?? new Set()).add(c.enseigne));
  }
  const joursSansSignal = [...lues.values()].filter((e) => e.size === membres.size).length;
  if (joursSansSignal >= JOURS_SANS_SIGNAL) return { action: "fermer", motif: "sans_signal", fin: jour };
  return { action: null, joursSansSignal };
}

/** Limites du champ facultatif `trace.evenements` d'un dépôt. */
export const LIMITES_EVENEMENTS = { pages: 60, etiquettes: 3000, produits: 20_000 };

/**
 * Contrôle du champ reçu. Une forme invalide lève : l'appelant la signale et la source continue sans marquage.
 * Forme : { version: 1, lecture: "complete" | "partielle" | "echec", pages: [...], etiquettes: [...] }.
 */
export function validerEvenements(e) {
  const refus = (raison) => {
    throw new Error(`champ « evenements » invalide : ${raison}`);
  };
  if (e === null || typeof e !== "object") refus("objet attendu");
  if (e.version !== 1) refus(`version ${e.version}`);
  if (!["complete", "partielle", "echec"].includes(e.lecture)) refus(`lecture ${e.lecture}`);
  if (!Array.isArray(e.pages) || e.pages.length > LIMITES_EVENEMENTS.pages) refus("pages");
  if (!Array.isArray(e.etiquettes) || e.etiquettes.length > LIMITES_EVENEMENTS.etiquettes) refus("etiquettes");
  const texte = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
  let produits = 0;
  const liens = (l) => {
    if (!Array.isArray(l) || !l.every((x) => texte(x, 2000))) refus("produits");
    produits += l.length;
  };
  for (const p of e.pages) {
    if (!texte(p?.titre, 500) || !texte(p?.url, 2000) || !/^https:\/\//.test(p.url)) refus("page sans titre ou sans adresse");
    if (p.publieLe !== undefined && p.publieLe !== null && typeof p.publieLe !== "string") refus("publieLe");
    liens(p.produits);
  }
  for (const t of e.etiquettes) {
    if (!texte(t?.libelle, 500)) refus("etiquette sans libellé");
    if (t.origine !== undefined && !["etiquette", "titre"].includes(t.origine)) refus(`origine ${t.origine}`);
    liens(t.produits);
  }
  if (produits > LIMITES_EVENEMENTS.produits) refus(`${produits} liens`);
  return e;
}
