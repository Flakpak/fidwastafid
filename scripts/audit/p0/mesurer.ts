// ============================================================
// FIDWASTAFID — Banc d'essai P-0 : mesures des méthodes contre la vérité terrain.
// Local, lecture seule : lit verite.json, les resultats.json du banc, la liste des
// offres Carrefour/Bringo de la base (pour I3, exportée en lecture seule) et les
// notes visuelles des images ; écrit mesures.json et des tableaux Markdown.
//
// Usage : tsx scripts/audit/p0/mesurer.ts <verite.json> <bringo.json> <notes.json|-> <sortie> <resultats.json>...
// ============================================================

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

type Rect = [number, number, number, number];
type Verite = { titre: string; prix_promo: number; prix_barre: number | null; barre_candidats?: number[]; type: string; photo: Rect | null; photo_partagee?: Rect };
type PageV = { catalogue: string; page: number; couche_texte: boolean; offres: Verite[] };
type Offre = { titre: string; prix_promo: number; prix_barre: number | null; retenue: boolean; photo: Rect | null; i1: string | null; i2?: string | null };

const [fVerite, fBringo, fNotes, sortie, ...fResultats] = process.argv.slice(2);
const verite: PageV[] = JSON.parse(readFileSync(fVerite, "utf8")).pages;
const bringo: [number, string, string][] = JSON.parse(readFileSync(fBringo, "utf8"));
const notes: Record<string, string> = fNotes !== "-" && existsSync(fNotes) ? JSON.parse(readFileSync(fNotes, "utf8")) : {};

// ---------------------------------------------------------------- texte

const VIDES = new Set("de du des la le les et au aux en a à pack lot x avec pour sans un une diverses divers saveurs saveur parfums dh".split(" "));
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[''`]/g, " ");
const mots = (s: string) => new Set(norm(s).split(/[^a-z0-9]+/).filter((m) => m.length >= 3 && !VIDES.has(m) && !/^\d+$/.test(m)));
/** Contenances normalisées (« 1,5L » → « 1.5l », « 200 g » → « 200g »). */
const contenances = (s: string) => new Set([...norm(s).matchAll(/(\d+(?:[.,]\d+)?)\s?(kg|g|ml|cl|l)\b/g)].map((m) => m[1].replace(",", ".") + m[2]));

function titreCorrect(extrait: string, vrai: string) {
  const a = mots(extrait), b = mots(vrai);
  if (!a.size) return false;
  const commun = [...a].filter((m) => b.has(m)).length;
  return commun >= 2 || (commun >= 1 && commun / Math.min(a.size, b.size) >= 0.5);
}

/** I3 : correspondance stricte titre normalisé + contenance + marque dans les offres Carrefour/Bringo de la base. */
const INDEX = bringo.map(([id, titre, cle]) => ({ id, titre, cle, mots: mots(titre), cont: contenances(titre) }));
function chercherI3(titre: string) {
  const m = mots(titre), c = contenances(titre);
  if (m.size < 2 || !c.size) return null; // sans contenance, pas de correspondance stricte possible
  let meilleur: (typeof INDEX)[number] | null = null, score = 0;
  for (const d of INDEX) {
    if (![...c].every((x) => d.cont.has(x))) continue;
    const commun = [...m].filter((x) => d.mots.has(x)).length;
    // Strict : les mots significatifs d'un des deux titres sont tous dans l'autre (aucun mot
    // contradictoire des deux côtés, « Crinkles » contre « Rissolées » par exemple).
    const inclus = commun === m.size || commun === d.mots.size;
    const s = commun / Math.max(m.size, d.mots.size);
    if (inclus && commun >= 2 && s >= 0.5 && s > score) { meilleur = d; score = s; }
  }
  return meilleur ? { id: meilleur.id, titre: meilleur.titre, cle: meilleur.cle, score: Math.round(score * 100) / 100 } : null;
}

// ---------------------------------------------------------------- prix

const egal = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) < 0.006;
const barreEgal = (o: Offre, v: Verite) => v.prix_barre != null && (egal(o.prix_barre, v.prix_barre) || (v.barre_candidats ?? []).some((x) => egal(o.prix_barre, x)));

function iou(a: Rect | null, b: Rect | null) {
  if (!a || !b) return 0;
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[2], b[2]), y1 = Math.min(a[3], b[3]);
  const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
  return u > 0 ? i / u : 0;
}

// ---------------------------------------------------------------- lecture des résultats

type Ligne = { cle: string; texte: boolean; methode: string; temps: number; temps_i1: number; temps_i2: number; cout: number; erreur?: string; offres: Offre[] };
const lignes: Ligne[] = [];
for (const f of fResultats) {
  const r = JSON.parse(readFileSync(f, "utf8"));
  const dossierImages = join(dirname(f), "images");
  for (const p of r.pages) {
    for (const [m, v] of Object.entries<any>(p.methodes)) {
      // Variante « m énoncé » : contrôle de l'énoncé seul (valeurs présentes n'importe où dans la couche de vérification).
      if ((v.offres ?? []).some((o: any) => "retenue_enonce" in o)) {
        lignes.push({
          cle: `${p.catalogue}:${p.page}`, texte: p.couche_texte, methode: `${m} énoncé`, temps: v.temps ?? 0, temps_i1: 0, temps_i2: 0, cout: v.cout ?? 0, erreur: v.erreur ?? undefined,
          offres: (v.offres ?? []).map((o: any) => ({ ...o, retenue: o.retenue_enonce, i1: null, i2: null })),
        });
      }
      lignes.push({
        cle: `${p.catalogue}:${p.page}`, texte: p.couche_texte, methode: m, temps: v.temps ?? 0, temps_i1: v.temps_i1 ?? 0, temps_i2: v.temps_i2 ?? 0,
        cout: v.cout ?? 0, erreur: v.erreur ?? undefined,
        offres: (v.offres ?? []).map((o: any) => ({
          ...o,
          i1: o.i1?.fichier ? join(dossierImages, o.i1.fichier) : null,
          i2: o.i2?.fichier ? join(dossierImages, o.i2.fichier) : null,
        })),
      });
    }
  }
}

// ---------------------------------------------------------------- mesures par page et méthode

const detail: any[] = [];
const agregat: Record<string, any> = {};
for (const L of lignes) {
  const pv = verite.find((p) => `${p.catalogue}:${p.page}` === L.cle);
  if (!pv) continue;
  const avecBarre = pv.offres.filter((v) => v.prix_barre != null);
  const trouvees = new Set<number>();
  let fauxRetenus = 0, fauxRattrapes = 0, retenues = 0, doublons = 0;
  const offres = L.offres.map((o) => {
    const k = pv.offres.findIndex((v, i) => !trouvees.has(i) && egal(o.prix_promo, v.prix_promo) && barreEgal(o, v));
    const juste = k >= 0;
    // Doublon : mêmes prix qu'une offre de la vérité déjà trouvée (offre lue deux fois) : ni juste ni faux.
    const doublon = !juste && pv.offres.some((v, i) => trouvees.has(i) && egal(o.prix_promo, v.prix_promo) && barreEgal(o, v));
    if (doublon) {
      if (o.retenue) doublons++;
    } else if (o.retenue) {
      retenues++;
      if (juste) trouvees.add(k);
      else fauxRetenus++;
    } else if (o.prix_barre != null && !juste) fauxRattrapes++;
    const v = juste ? pv.offres[k] : null;
    const i3 = o.retenue && juste ? chercherI3(o.titre) : null;
    return {
      titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre, retenue: o.retenue, juste, verite: v?.titre ?? null,
      titre_ok: v ? titreCorrect(o.titre, v.titre) : false,
      photo_iou: v ? Math.round(iou(o.photo, v.photo) * 100) / 100 : null,
      photo_propre: v ? v.photo != null : null,
      i1: o.i1, i2: o.i2, i3,
    };
  });
  const d = { cle: L.cle, texte: L.texte, methode: L.methode, erreur: L.erreur, verite_barre: avecBarre.length, extraites: L.offres.length, retenues, justes: trouvees.size, doublons, faux_retenus: fauxRetenus, faux_rattrapes: fauxRattrapes, temps: L.temps, temps_i1: L.temps_i1, temps_i2: L.temps_i2, cout: L.cout, offres };
  detail.push(d);
  for (const g of [`${L.methode}|${L.texte ? "texte" : "sans texte"}`, `${L.methode}|tout`]) {
    const a = (agregat[g] ??= { pages: 0, erreurs: 0, verite_barre: 0, retenues: 0, justes: 0, doublons: 0, faux_retenus: 0, faux_rattrapes: 0, temps: 0, cout: 0 });
    a.pages++; if (L.erreur) a.erreurs++;
    for (const k of ["verite_barre", "retenues", "justes", "doublons", "faux_retenus", "faux_rattrapes", "temps", "cout"] as const) a[k] += (d as any)[k];
  }
}
for (const a of Object.values<any>(agregat)) {
  a.rappel = a.verite_barre ? Math.round((1000 * a.justes) / a.verite_barre) / 10 : 0;
  a.temps_page = a.pages ? Math.round((10 * a.temps) / a.pages) / 10 : 0;
  a.cout = Math.round(a.cout * 10000) / 10000;
}

// ---------------------------------------------------------------- offres complètes (titre + prix vérifiés + image notée)

const note = (f: string | null | undefined) => (f ? notes[f.split(/[\\/]/).pop()!] ?? null : null);
const bonne = (n: string | null) => n === "correcte" || n === "acceptable";
function completes(methode: string, groupe: "texte" | "sans texte", strategie: string) {
  let n = 0, fausses = 0, nonNotees = 0, total = 0;
  for (const d of detail.filter((x) => x.methode === methode && (x.texte ? "texte" : "sans texte") === groupe)) {
    total += d.verite_barre;
    for (const o of d.offres.filter((x: any) => x.retenue && x.juste && x.titre_ok)) {
      const choix = strategie.split("+").map((s) => (s === "I1" ? note(o.i1) : s === "I2" ? note(o.i2) : s === "I3" ? (o.i3 ? notes[`I3-${o.i3.id}`] ?? null : null) : null));
      const dispo = strategie.split("+").map((s) => (s === "I1" ? o.i1 : s === "I2" ? o.i2 : o.i3));
      const k = dispo.findIndex((x) => x);
      if (k < 0) continue;
      const nt = choix[k];
      if (nt == null) nonNotees++;
      else if (bonne(nt)) n++;
      else fausses++;
    }
  }
  return { completes: n, images_fausses: fausses, non_notees: nonNotees, verite_barre: total, taux: total ? Math.round((1000 * n) / total) / 10 : 0 };
}
const methodes = [...new Set(detail.map((d) => d.methode))].sort();
const combinaisons: any[] = [];
for (const m of methodes) for (const g of ["texte", "sans texte"] as const) for (const s of ["I1", "I2", "I3", "I3+I1+I2"]) combinaisons.push({ methode: m, groupe: g, images: s, ...completes(m, g, s) });

writeFileSync(join(sortie, "mesures.json"), JSON.stringify({ agregat, combinaisons, detail }, null, 1));

// ---------------------------------------------------------------- tableaux

const t: string[] = ["| Méthode | Pages | Offres à prix barré (vérité) | Retenues | Justes | Doublons | Rappel | Faux prix retenus | Faux prix rattrapés | s/page | Coût $ |", "|---|---|---|---|---|---|---|---|---|---|---|"];
for (const [g, a] of Object.entries<any>(agregat).sort()) t.push(`| ${g.replace("|", " · ")} | ${a.pages}${a.erreurs ? ` (${a.erreurs} en échec)` : ""} | ${a.verite_barre} | ${a.retenues} | ${a.justes} | ${a.doublons} | ${a.rappel} % | ${a.faux_retenus} | ${a.faux_rattrapes} | ${a.temps_page} | ${a.cout} |`);
t.push("", "| Méthode | Pages | Images | Offres complètes | Taux | Images fausses | Non notées |", "|---|---|---|---|---|---|---|");
for (const c of combinaisons) t.push(`| ${c.methode} | ${c.groupe} | ${c.images} | ${c.completes} / ${c.verite_barre} | ${c.taux} % | ${c.images_fausses} | ${c.non_notees} |`);
writeFileSync(join(sortie, "mesures.md"), t.join("\n") + "\n");
console.log(t.join("\n"));
