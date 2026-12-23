// ============================================================
// SRC-6 — Simulation de la vérification des offres en ligne sur 30 jours (aucun réseau, aucune base)
// Usage : npx tsx ../../scripts/audit/src-6/simulation-verifications.mjs <avant|apres> [graine] (depuis apps/pipeline)
//
// Volumes : journaux des collectes du 12 au 23/12/2026 (offres en ligne, revues, insérées, candidates, expirées) et
// lectures du 23/12 pour les cinq sources SRC-6. La sélection des candidats est le VRAI code (selectionner) ;
// « avant » : une sélection commune, 300 au plus, dans le job de collecte ; « apres » : le code de la branche.
// Horloge en minutes depuis le jour 0 à 00:00 UTC. Une offre « vue » porte l'heure exacte de sa lecture.
// ============================================================
import * as base from "../../../packages/ingestion/lib/verificationsBase.mjs";
import { REGLES } from "../../../apps/pipeline/_lib/verifierDisparus.mjs";

const politique = process.argv[2] ?? "avant";
let graine = Number(process.argv[3] ?? 1);
/** Écart entre la collecte la plus courte et la plus longue, en minutes. */
const JITTER_MIN = Number(process.env.JITTER_MIN ?? 3);
const JOURS = 30;
const JOUR = 1440;
const alea = () => ((graine = (graine * 48271) % 2147483647) / 2147483647);
const tirage = (n, p) => { let k = 0; for (let i = 0; i < n; i++) if (alea() < p) k++; return k; };

// enLigne : publiées le 23/12. listees : part encore dans la liste lue chaque jour (« revue »). hasard : la liste ne montre
// qu'un échantillon tournant. entree : nouvelles par jour ; reserve : déjà dans la liste, insérées à 100 par jour au plus.
// fin : part épuisée ou retirée par jour ; sortie : part qui quitte la liste en restant en vente.
const s = (enLigne, listees, entree, fin, plus = {}) => ({ enLigne, listees, entree, fin, sortie: 0, reserve: 0, ...plus });
export const SOURCES = {
  "bringo-casablanca": s(628, 0.65, 4, 0.006, { sortie: 0.006, secondes: 1.34 }),
  universparadiscount: s(454, 0, 21, 0.012, { hasard: 56, secondes: 1.02 }),
  kiabi: s(21, 0.86, 0, 0.005, { secondes: 3 }),
  carrefour: s(9, 1, 0.5, 0.01),
  "ab-maroc": s(343, 1, 0.5, 0.002),
  aswakassalam: s(297, 1, 0, 0.001),
  biougnach: s(417, 0.99, 5, 0.006),
  guzelhome: s(198, 1, 0.5, 0.003),
  monjouet: s(684, 1, 2, 0.002, { reserve: 206 }),
  vincicosmetique: s(24, 1, 0, 0.001),
  mobilia: s(715, 1, 1, 0.001, { reserve: 122 }),
  "ambiance-design": s(94, 1, 0.5, 0.004),
  lematelas: s(58, 1, 0.5, 0.01),
  diamantine: s(51, 0.55, 4, 0.02, { sortie: 0.08 }),
  "yves-rocher": s(5, 1, 0.1, 0.02),
  excellence: s(114, 1, 1, 0.01),
  electrobousfiha: s(473, 1, 14, 0.015),
  decathlon: s(0, 0, 12, 0.02, { fiche: true, candidates: 820, stock: 0.6 }),
  lemobilier: s(0, 0, 3, 0.01, { fiche: true, candidates: 275, stock: 1 }),
  playstore: s(0, 0, 0.2, 0.02, { fiche: true, candidates: 6, stock: 1 }),
  istyle: s(0, 1, 0.3, 0.02, { reserve: 9 }),
  mojaa: s(0, 1, 6, 0.01, { reserve: 568 }),
};

let id = 0;
const lienDe = (source) => {
  const h = base.HOTES_VERIFIABLES[source];
  return `https://${h}/p/${id}`;
};
const nouvelle = (source, vu, listee) => ({ id: String(++id), source, lien: lienDe(source), vu, listee, vendue: false, soumis: false });
const offres = [];
const pool = {}; // sources à stock sur fiche : candidates de la liste, triées par remise
for (const [source, c] of Object.entries(SOURCES)) {
  for (let i = 0; i < c.enLigne; i++) {
    const listee = c.hasard ? false : alea() < c.listees;
    offres.push(nouvelle(source, listee ? 320 : 320 - Math.floor(alea() * 4) * JOUR, listee));
  }
  if (c.fiche) pool[source] = Array.from({ length: c.candidates }, () => ({ enStock: alea() < c.stock, offre: null }));
}
const secondesPar = (source) => (SOURCES[source].secondes ?? 1.1) * (REGLES[source]?.api ? 2 : 1);
const ageMax = (liste, t) => liste.reduce((m, o) => Math.max(m, (t - (o.lu ?? o.vu)) / JOUR), 0);
const parSource = () => Object.fromEntries(Object.keys(SOURCES).map((k) => [k, offres.filter((o) => o.source === k).length]));

const jours = [];
for (let j = 1; j <= JOURS; j++) {
  const debut = j * JOUR + 308; // 05:08 UTC
  let inseresSrc6 = 0;
  const sources = Object.entries(SOURCES);
  // 1. La vie du catalogue depuis la veille.
  for (const o of offres) {
    const c = SOURCES[o.source];
    if (!o.vendue && alea() < c.fin) { o.vendue = true; o.listee = false; }
    else if (o.listee && alea() < c.sortie) o.listee = false;
  }
  // 2. La collecte : offres revues dans la liste, nouvelles insérées.
  sources.forEach(([source, c], i) => {
    const t = debut + 1 + (i / sources.length) * 12;
    const siennes = offres.filter((o) => o.source === source);
    if (c.fiche) {
      const p = pool[source];
      for (let n = tirage(24, c.entree / 24); n > 0; n--) p.splice(Math.floor(alea() * p.length), 0, { enStock: alea() < c.stock, offre: null });
      for (const x of p) if (x.offre?.vendue) x.enStock = false;
      const libres = politique === "apres" ? p.filter((x) => !x.offre || x.offre.expiree) : p;
      const reste = libres.slice(100);
      const tranches = Math.max(1, Math.ceil(reste.length / 50));
      const lues = [...libres.slice(0, 100), ...reste.slice((j % tranches) * 50, (j % tranches) * 50 + 50)];
      let n = 0;
      for (const x of lues) {
        if (!x.enStock) continue;
        if (x.offre && !x.offre.expiree) x.offre.vu = t;
        else if (n < 100) { x.offre = nouvelle(source, t, false); offres.push(x.offre); n++; inseresSrc6++; }
      }
      return;
    }
    if (c.hasard) for (let k = 0; k < c.hasard; k++) { const o = siennes[Math.floor(alea() * siennes.length)]; if (o && !o.vendue) o.vu = t; }
    for (const o of siennes) if (o.listee) o.vu = t;
    const arrivees = tirage(48, c.entree / 48);
    const n = Math.min(100, c.reserve + arrivees);
    c.reserve = c.reserve + arrivees - n;
    for (let k = 0; k < n; k++) offres.push(nouvelle(source, t, !c.hasard && alea() < (c.listees || 1)));
    if (["istyle", "mojaa"].includes(source)) inseresSrc6 += n;
  });
  // Mesuré le 23/12 : 13,9 min avant la vérification pour 18 sources ; SRC-6 : 10 min de lecture, 1,7 s par insertion.
  const collecte = 13.9 + (alea() - 0.5) * JITTER_MIN + 10 + (inseresSrc6 * 1.7) / 60;
  // 3. La vérification.
  const tv = debut + collecte + (politique === "apres" ? 1 : 0);
  for (const o of offres) o.lu = Math.max(o.lu ?? 0, o.vu);
  const vue = (t) => offres.map((o) => ({ ...o, age: (t - o.vu) / JOUR }));
  const sel = base.selectionner(vue(tv));
  const reel = new Map(offres.map((o) => [o.id, o]));
  const avantVerif = ageMax(offres, tv);
  const files = {};
  let verifiees = 0;
  let expirees = 0;
  let laissees = 0;
  let aConfirmer = 0;
  let ageLecture = 0;
  const expirer = new Set();
  for (const c of sel.candidats) {
    const f = (files[c.source] ??= { t: 0, n: 0 });
    const o = reel.get(c.id);
    if (politique === "apres" && f.t > base.BUDGET_SITE_MS / 1000) { laissees++; continue; }
    f.t += secondesPar(c.source);
    f.n++;
    verifiees++;
    ageLecture = Math.max(ageLecture, (tv + f.t / 60 - o.lu) / JOUR);
    o.lu = tv + f.t / 60;
    if (o.vendue && c.age <= base.JOURS_CANDIDAT) aConfirmer++; // lue trop tôt pour expirer : reste en ligne jusqu'au lendemain
    else if (o.vendue) { expirer.add(o.id); o.expiree = true; expirees++; }
    else o.vu = tv + f.t / 60;
  }
  const verification = Math.max(0, ...Object.values(files).map((f) => f.t)) / 60;
  for (let i = offres.length - 1; i >= 0; i--) if (expirer.has(offres[i].id)) offres.splice(i, 1);
  const fin = tv + verification;
  jours.push({
    j,
    enLigne: offres.length,
    candidats: sel.totalCandidats,
    verifiees,
    laissees,
    aConfirmer,
    expirees,
    epuisees: offres.filter((o) => o.vendue).length,
    // Le pire instant de la journée est juste avant la lecture : âge au début de la vérification, puis au lendemain.
    plusDe4j: offres.filter((o) => fin - o.lu > 4 * JOUR).length,
    epuiseesPlus4j: offres.filter((o) => o.vendue && fin - o.vu > 4 * JOUR).length,
    // Mesure stricte : date de dernière confirmation (vu_le), donc aussi les offres lues épuisées trop tôt pour expirer.
    plusDe4jVu: offres.filter((o) => fin - o.vu > 4 * JOUR).length,
    ageMaxAvant: avantVerif,
    ageMaxApres: ageMax(offres, fin),
    collecte,
    verification,
    ageLecture,
    // Minutes facturées si le dépôt était privé : chaque job est arrondi à la minute, 0,6 min d'installation par job.
    minutes: politique === "apres" ? Math.ceil(collecte + 0.6) + Math.ceil(verification + 0.6) : Math.ceil(collecte + verification + 0.6),
    plusLongs: Object.entries(files).sort((a, b) => b[1].t - a[1].t).slice(0, 3).map(([k, f]) => `${k} ${f.n} fiches, ${(f.t / 60).toFixed(1)} min`),
    parSource: parSource(),
    vieilles: Object.fromEntries(Object.keys(SOURCES).map((k) => [k, offres.filter((o) => o.source === k && fin - o.lu > 4 * JOUR).length]).filter(([, n]) => n > 0)),
  });
}

const n1 = (x) => x.toFixed(1);
console.log(`Politique « ${politique} », graine ${process.argv[3] ?? 1}`);
console.log("jour | en ligne | candidates | vérifiées | expirées | >4 j après vérif. | âge max avant / après (j) | collecte min | vérif. min");
for (const x of jours) if ([1, 2, 3, 5, 7, 10, 15, 20, 25, 30].includes(x.j)) console.log(`${x.j} | ${x.enLigne} | ${x.candidats} | ${x.verifiees} | ${x.expirees} | ${x.plusDe4j} | ${x.ageMaxAvant.toFixed(3)} / ${x.ageMaxApres.toFixed(3)} | ${n1(x.collecte)} | ${n1(x.verification)}`);
const etabli = jours.filter((x) => x.j > 10);
const max = (f, l = etabli) => Math.max(...l.map(f));
console.log("RÉGIME ÉTABLI (jours 11 à 30) :", JSON.stringify({ plusDe4jMax: max((x) => x.plusDe4j), plusDe4jVuMax: max((x) => x.plusDe4jVu), ageMaxLecture: +max((x) => Math.max(x.ageLecture, x.ageMaxApres)).toFixed(4), verifMax: +n1(max((x) => x.verification)), verifMoyenne: +n1(etabli.reduce((n, x) => n + x.verification, 0) / etabli.length), minutesMoyenne: +n1(etabli.reduce((n, x) => n + x.minutes, 0) / etabli.length), collecteMax30j: +n1(max((x) => x.collecte, jours)), candidatesMax: max((x) => x.candidats), epuiseesEnLigneMoyenne: Math.round(etabli.reduce((n, x) => n + x.epuisees, 0) / etabli.length), aConfirmerMax: max((x) => x.aConfirmer), laisseesMax: max((x) => x.laissees) }));
console.log("En ligne J30 :", JSON.stringify(jours.at(-1).parSource));
console.log("Non revues > 4 j, J30 :", JSON.stringify(jours.at(-1).vieilles));
if (process.argv[4] === "detail") for (const x of etabli) console.log(x.j, x.plusLongs.join(" | "));
