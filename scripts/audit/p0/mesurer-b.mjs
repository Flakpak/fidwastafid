// ============================================================
// FIDWASTAFID — Essai P-0b : mesures contre la vérité terrain (écrit AVANT d'avoir vu les résultats).
// Local, lecture seule : lit la vérité, resultats.json de p0b.py et les notes visuelles ;
// écrit mesures-b.json et des tableaux Markdown dans <sortie>.
//
// Usage : node scripts/audit/p0/mesurer-b.mjs <verite.json> <resultats.json> <notes.json|-> <sortie> <nom du jeu>
//
// Règles fixées avant l'essai :
//  - prix juste : prix promo ET prix barré égaux à ceux d'une offre de la vérité de la même page
//    (prix barré : valeur lue ou une des valeurs candidates) ; une offre lue deux fois est un doublon
//    (ni juste ni fausse) ; une offre retenue qui ne correspond à aucune offre est un FAUX PRIX ;
//  - offre exclue de la vérité (alcool, porc) retrouvée : comptée à part, jamais publiable ;
//  - titre correct : même règle que P-0 (2 mots significatifs communs, ou la moitié) ;
//  - visuel publié : V1 si elle existe et est notée « utilisée », sinon V2 notée « oui », sinon V3
//    notée « oui » ou « décalé mais reconnaissable » ;
//  - offre publiable complète : retenue, prix juste, titre correct, visuel publié ; dénominateur :
//    offres à prix barré de la vérité (hors exclues) ;
//  - règle actuelle : remise >= 30 % ; SEUIL-1 (44e amendement) : remise <= 80 % et (remise >= 30 %,
//    ou remise >= 10 % avec économie >= 50 DH, ou High-Tech / Électroménager avec baisse réelle et
//    économie >= 100 DH). Remise et catégorie prises de la vérité.
// ============================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [fVerite, fResultats, fNotes, sortie, jeu] = process.argv.slice(2);
const verite = JSON.parse(readFileSync(fVerite, "utf8")).pages;
const res = JSON.parse(readFileSync(fResultats, "utf8"));
const notes = fNotes !== "-" && existsSync(fNotes) ? JSON.parse(readFileSync(fNotes, "utf8")) : {};
mkdirSync(sortie, { recursive: true });

// Catégories du jeu P-0 (verite.json n'en porte pas) : électro p3 et p10 électroménager, p16 et p19 high-tech.
const CAT_P0 = { "cmumrfkvx0062fan243yj3yv3:3": "Électroménager", "cmumrfkvx0062fan243yj3yv3:10": "Électroménager", "cmumrfkvx0062fan243yj3yv3:16": "High-Tech", "cmumrfkvx0062fan243yj3yv3:19": "High-Tech" };
const categorie = (pv, v) => v.categorie ?? CAT_P0[`${pv.catalogue}:${pv.page}`] ?? "autre";

const VIDES = new Set("de du des la le les et au aux en a à pack lot x avec pour sans un une diverses divers saveurs saveur parfums dh".split(" "));
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[''`]/g, " ");
const mots = (s) => new Set(norm(s ?? "").split(/[^a-z0-9]+/).filter((m) => m.length >= 3 && !VIDES.has(m) && !/^\d+$/.test(m)));
function titreCorrect(extrait, vrai) {
  const a = mots(extrait), b = mots(vrai);
  if (!a.size) return false;
  const commun = [...a].filter((m) => b.has(m)).length;
  return commun >= 2 || (commun >= 1 && commun / Math.min(a.size, b.size) >= 0.5);
}
const egal = (a, b) => a != null && b != null && Math.abs(a - b) < 0.006;
const barreEgal = (o, v) => v.prix_barre != null && (egal(o.prix_barre, v.prix_barre) || (v.barre_candidats ?? []).some((x) => egal(o.prix_barre, x)));

function regles(promo, barre, cat) {
  if (barre == null || !(barre > promo)) return { actuelle: false, seuil1: false };
  const remise = (barre - promo) / barre, eco = barre - promo;
  const actuelle = remise >= 0.30 - 1e-9;
  const ht = cat === "High-Tech" || cat === "Électroménager";
  const seuil1 = remise <= 0.80 + 1e-9 && (remise >= 0.30 - 1e-9 || (remise >= 0.10 - 1e-9 && eco >= 50 - 1e-9) || (ht && eco >= 100 - 1e-9));
  return { actuelle, seuil1, remise: Math.round(remise * 1000) / 10, economie: Math.round(eco * 100) / 100 };
}

const note = (v) => (v?.fichier ? notes[v.fichier] ?? null : null);
const V3_OK = new Set(["oui", "décalé mais reconnaissable"]);

const detail = [];
const agr = {};
const parCatalogue = {};
const tailles = { V1: [], V2: [], V3: [] };
const notesCompte = { V1: {}, V2: {}, V3: {} };
const temps = [];
for (const p of res.pages) {
  const cle = `${p.catalogue}:${p.page}`;
  const pv = verite.find((x) => `${x.catalogue}:${x.page}` === cle);
  if (!pv) throw new Error(`page absente de la vérité : ${cle}`);
  const groupe = p.couche_texte ? "texte" : "sans texte";
  temps.push({ cle, groupe, ...p.temps });
  const trouvees = new Set();
  const d = { cle, groupe, verite_offres: pv.offres.filter((v) => !v.exclu).length, verite_barre: pv.offres.filter((v) => v.prix_barre != null && !v.exclu).length, verite_sans_barre: pv.offres.filter((v) => v.prix_barre == null && !v.exclu).length, extraites: p.offres.length, retenues: 0, justes: 0, doublons: 0, faux: 0, exclues: 0, sans_barre_lues: 0, completes: 0, actuelle: 0, seuil1: 0, offres: [] };
  for (const o of p.offres) {
    const k = pv.offres.findIndex((v, i) => !trouvees.has(i) && egal(o.prix_promo, v.prix_promo) && barreEgal(o, v));
    const doublon = k < 0 && pv.offres.some((v, i) => trouvees.has(i) && egal(o.prix_promo, v.prix_promo) && barreEgal(o, v));
    const v = k >= 0 ? pv.offres[k] : null;
    if (!o.retenue) {
      if (o.prix_barre == null && pv.offres.some((w) => w.prix_barre == null && egal(o.prix_promo, w.prix_promo))) d.sans_barre_lues++;
      d.offres.push({ titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre, retenue: false, juste: !!v, easyocr: o.easyocr ?? null });
      continue;
    }
    if (doublon) { d.doublons++; d.offres.push({ titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre, retenue: true, doublon: true }); continue; }
    d.retenues++;
    if (!v) { d.faux++; d.offres.push({ titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre, retenue: true, juste: false, FAUX: true, easyocr: o.easyocr ?? null }); continue; }
    trouvees.add(k);
    if (v.exclu) { d.exclues++; d.offres.push({ titre: o.titre, verite: v.titre, retenue: true, juste: true, exclue: true }); continue; }
    d.justes++;
    const titre_ok = titreCorrect(o.titre, v.titre);
    const n1 = note(o.v1), n2 = note(o.v2), n3 = note(o.v3);
    for (const [t, vis, n] of [["V1", o.v1, n1], ["V2", o.v2, n2], ["V3", o.v3, n3]]) {
      if (vis?.octets) tailles[t].push(vis.octets);
      if (vis?.fichier) notesCompte[t][n ?? "non notée"] = (notesCompte[t][n ?? "non notée"] ?? 0) + 1;
    }
    const visuel = o.v1?.fichier && n1 === "utilisée" ? "V1" : o.v2?.fichier && n2 === "oui" ? "V2" : o.v3?.fichier && V3_OK.has(n3) ? "V3" : null;
    const complete = titre_ok && visuel != null;
    const r = regles(v.prix_promo, v.prix_barre, categorie(pv, v));
    if (complete) {
      d.completes++;
      if (r.actuelle) d.actuelle++;
      if (r.seuil1) d.seuil1++;
    }
    d.offres.push({ titre: o.titre, verite: v.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre, retenue: true, juste: true, titre_ok, v1: o.v1, v2: o.v2, v3: o.v3, notes: [n1, n2, n3], visuel, complete, ...r });
  }
  detail.push(d);
  for (const g of [groupe, "tout"]) {
    const a = (agr[g] ??= { pages: 0, verite_offres: 0, verite_barre: 0, verite_sans_barre: 0, extraites: 0, retenues: 0, justes: 0, doublons: 0, faux: 0, exclues: 0, sans_barre_lues: 0, completes: 0, actuelle: 0, seuil1: 0 });
    a.pages++;
    for (const k of Object.keys(a)) if (k !== "pages") a[k] += d[k];
  }
  const c = (parCatalogue[`${p.catalogue}|${groupe}`] ??= { catalogue: p.catalogue, groupe, pages: 0, verite_barre: 0, justes: 0, faux: 0, completes: 0, actuelle: 0, seuil1: 0 });
  c.pages++;
  for (const k of ["verite_barre", "justes", "faux", "completes", "actuelle", "seuil1"]) c[k] += d[k];
}
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0);
for (const a of Object.values(agr)) { a.rappel = pct(a.justes, a.verite_barre); a.taux_completes = pct(a.completes, a.verite_barre); }
const moy = (t) => (t.length ? Math.round(t.reduce((s, x) => s + x, 0) / t.length) : 0);
const octets = Object.fromEntries(Object.entries(tailles).map(([k, t]) => [k, { n: t.length, moyenne: moy(t), total: t.reduce((s, x) => s + x, 0) }]));
const tempsGroupe = {};
for (const t of temps) {
  const g = (tempsGroupe[t.groupe] ??= { pages: 0, total: 0, max: 0 });
  g.pages++; g.total += t.page; g.max = Math.max(g.max, t.page);
}
for (const g of Object.values(tempsGroupe)) g.moyenne = Math.round((10 * g.total) / g.pages) / 10;

writeFileSync(join(sortie, `mesures-${jeu}.json`), JSON.stringify({ jeu, agregat: agr, par_catalogue: parCatalogue, octets, notes: notesCompte, temps: tempsGroupe, temps_pages: temps, detail }, null, 1));

const t = [`### Jeu ${jeu}`, "", "| Pages | Nb | Offres à prix barré (vérité) | Sans prix barré (vérité) | Retenues | Prix justes | Doublons | Faux prix | Exclues | Rappel | Complètes | Taux complètes | dont règle actuelle | dont SEUIL-1 |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"];
for (const [g, a] of Object.entries(agr)) t.push(`| ${g} | ${a.pages} | ${a.verite_barre} | ${a.verite_sans_barre} | ${a.retenues} | ${a.justes} | ${a.doublons} | ${a.faux} | ${a.exclues} | ${a.rappel} % | ${a.completes} | ${a.taux_completes} % | ${a.actuelle} | ${a.seuil1} |`);
t.push("", "| Catalogue | Pages | Prix barrés (vérité) | Prix justes | Faux | Complètes | Règle actuelle | SEUIL-1 |", "|---|---|---|---|---|---|---|---|");
for (const c of Object.values(parCatalogue)) t.push(`| ${c.catalogue.slice(-6)} (${c.groupe}) | ${c.pages} | ${c.verite_barre} | ${c.justes} | ${c.faux} | ${c.completes} | ${c.actuelle} | ${c.seuil1} |`);
t.push("", "| Visuel | Fichiers | Taille moyenne (o) | Notes |", "|---|---|---|---|");
for (const k of ["V1", "V2", "V3"]) t.push(`| ${k} | ${octets[k].n} | ${octets[k].moyenne} | ${Object.entries(notesCompte[k]).map(([n, c]) => `${n} ${c}`).join(", ")} |`);
t.push("", "| Pages | Nb | s/page (moyenne) | s/page (max) |", "|---|---|---|---|");
for (const [g, v] of Object.entries(tempsGroupe)) t.push(`| ${g} | ${v.pages} | ${v.moyenne} | ${Math.round(v.max)} |`);
writeFileSync(join(sortie, `mesures-${jeu}.md`), t.join("\n") + "\n");
console.log(t.join("\n"));
