// ============================================================
// FIDWASTAFID — Audit P-GEN-0, phase 4 : mesure de la méthode contre la vérité terrain.
// Écrit et figé AVANT l'essai. Lecture seule, non branché au pipeline.
//
// Règles appliquées telles qu'elles existent dans le pipeline, sans copie :
//   - remise SEUIL-1 : evaluerRemise de apps/pipeline/remise.mjs (branche seuil-1),
//     chemin passé en argument ;
//   - catégorie CLS-1 : mapCategorie (apps/pipeline/_lib/categoriser.mjs) ;
//   - exclusions alcool et porc : termeExclu (@fidwastafid/schemas).
//
// Appariement d'une offre de la méthode à la vérité : même page, même prix promo
// (au centime), puis centre du prix le plus proche (jeu neuf) ou zone contenant
// le prix (non-régression).
//   prix juste  : promo et barré identiques à la vérité ;
//   prix faux   : offre retenue dont le couple (promo, barré) n'existe pas sur la page.
// Titre (règle fixée d'avance, mots de 3 lettres et plus, sans accents ni casse) :
//   juste     : rappel ≥ 0,6 des mots du titre vrai et précision ≥ 0,5 ;
//   incomplet : rappel ≥ 0,3 et précision ≥ 0,5, sans être juste ;
//   faux      : autrement.
// V3 (cadre) : juste si la zone contient le prix de l'offre et aucun prix promo
//   d'une autre offre vraie de la page ; faux sinon.
//
// Usage (depuis apps/pipeline) :
//   pnpm exec tsx ../../scripts/audit/pgen/mesurer.mjs <resultats.json> <remise.mjs> <sortie.json> [aaaa-mm-jj]
// ============================================================

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mapCategorie } from "../../../apps/pipeline/_lib/categoriser.mjs";
import { termeExclu } from "../../../packages/schemas/src/contenuExclu.ts";

const ICI = dirname(fileURLToPath(import.meta.url));
const [, , fichierResultats, cheminRemise, sortie, jour] = process.argv;
const { evaluerRemise } = await import(pathToFileURL(cheminRemise).href);
const aujourdhui = jour ?? new Date().toISOString().slice(0, 10);
const lire = (p) => JSON.parse(readFileSync(p, "utf8"));

const resultats = lire(fichierResultats);
const verite = lire(join(ICI, "verite.json"));

// ---------- vérité : jeu neuf + non-régression, indexée par fichier et page ----------
const vrai = new Map();
const cle = (f, p) => `${f}#${p}`;
for (const p of verite.pages) vrai.set(cle(p.fichier, p.page), { jeu: "neuf", enseigne: p.enseigne, offres: p.offres });
const parId = Object.fromEntries(Object.entries(verite.non_regression.catalogues).map(([f, id]) => [id, f]));
for (const src of verite.non_regression.sources) {
  for (const p of lire(join(ICI, "..", "..", "..", src)).pages) {
    const f = parId[p.catalogue];
    if (!f || !p.couche_texte || vrai.has(cle(f, p.page))) continue;
    vrai.set(cle(f, p.page), {
      jeu: "non_regression", enseigne: "carrefour",
      offres: p.offres.map((o) => ({ titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre, centre_prix: null, zone: o.zone })),
    });
  }
}

const egal = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.005);
const centre = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
const dedans = (pt, r) => pt[0] >= r[0] && pt[0] <= r[2] && pt[1] >= r[1] && pt[1] <= r[3];
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

function apparier(o, offresVraies) {
  const memes = offresVraies.filter((v) => egal(v.prix_promo, o.prix_promo));
  if (memes.length <= 1) return memes[0] ?? null;
  const c = centre(o.ancre);
  const avecCentre = memes.filter((v) => v.centre_prix);
  if (avecCentre.length) return avecCentre.reduce((m, v) => (d2(v.centre_prix, c) < d2(m.centre_prix, c) ? v : m));
  return memes.find((v) => v.zone && dedans(c, v.zone)) ?? memes[0];
}

const mots = (t) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().match(/[a-z؀-ۿ]{3,}|\d+[a-z]*/g) ?? [];
function noterTitre(titre, titreVrai) {
  const m = new Set(mots(titre));
  const v = new Set(mots(titreVrai));
  if (!m.size || !v.size) return "faux";
  const rappel = [...v].filter((w) => m.has(w)).length / v.size;
  const precision = [...m].filter((w) => v.has(w)).length / m.size;
  if (rappel >= 0.6 && precision >= 0.5) return "juste";
  if (rappel >= 0.3 && precision >= 0.5) return "incomplet";
  return "faux";
}

function noterV3(o, v, offresVraies) {
  const z = o.zone;
  const propre = v?.centre_prix ?? centre(o.ancre);
  if (!dedans(propre, z)) return "faux";
  const autres = offresVraies.filter((x) => x !== v).map((x) => x.centre_prix ?? null).filter(Boolean);
  return autres.some((c) => dedans(c, z)) ? "faux" : "juste";
}

const enseigneDe = (f) => f.split("-")[0];
const parEnseigne = {};
const lignes = [];
for (const cat of resultats.catalogues) {
  const ens = enseigneDe(cat.fichier);
  const E = (parEnseigne[ens] ??= {
    catalogues: [], pages_mesurees: 0, offres_methode: 0, motifs: {}, sans_prix_barre: 0,
    retenues: 0, prix_justes: 0, prix_faux: 0, prix_faux_detail: [], barres_vrais: 0, barres_trouves: 0,
    titres: { juste: 0, incomplet: 0, faux: 0 }, v3: { juste: 0, faux: 0 }, v1: { produite: 0, motifs: {} }, v2: 0,
    publiables: 0, publiables_par_categorie: {}, ecartees_regles: {}, temps_pages: [], octets_visuels: 0,
  });
  const valide = cat.fin && cat.fin >= aujourdhui;
  E.catalogues.push({
    fichier: cat.fichier, pages: cat.pages_total, part_exploitable: cat.part_exploitable, motif: cat.motif,
    fin: cat.fin, source_fin: cat.source_fin, en_cours: !!valide, temps_s: cat.temps, part_discordant: cat.part_discordant,
  });
  for (const pg of cat.pages) {
    if (pg.temps?.page != null) E.temps_pages.push(pg.temps.page);
    const v = vrai.get(cle(cat.fichier, pg.page));
    const offresVraies = v?.offres ?? [];
    if (v) {
      E.pages_mesurees++;
      E.barres_vrais += offresVraies.filter((x) => x.prix_barre != null).length;
    }
    for (const o of pg.offres ?? []) {
      E.offres_methode++;
      const motif = o.motif ?? "retenue";
      E.motifs[motif] = (E.motifs[motif] ?? 0) + 1;
      if (o.motif === "sans_prix_barre") E.sans_prix_barre++;
      for (const k of ["v1", "v2", "v3"]) if (o[k]?.octets) E.octets_visuels += o[k].octets;
      if (o.motif) continue;
      E.retenues++;
      // règles éditoriales
      const categorie = mapCategorie("", o.titre ?? "", "", null);
      const exclu = termeExclu(o.titre ?? "", "", categorie);
      const remise = evaluerRemise(o.prix_promo, o.prix_barre, categorie);
      const regle = exclu ? "contenu_exclu" : !remise.retenu ? remise.motif : cat.motif ? cat.motif : !valide ? "catalogue_expire" : null;
      if (regle) E.ecartees_regles[regle] = (E.ecartees_regles[regle] ?? 0) + 1;
      else {
        E.publiables++;
        E.publiables_par_categorie[categorie] = (E.publiables_par_categorie[categorie] ?? 0) + 1;
      }
      if (o.v1?.fichier) E.v1.produite++;
      else if (o.v1?.motif) E.v1.motifs[o.v1.motif] = (E.v1.motifs[o.v1.motif] ?? 0) + 1;
      if (o.v2?.fichier) E.v2++;
      if (!v) continue;
      const t = apparier(o, offresVraies);
      const juste = t && egal(t.prix_barre, o.prix_barre);
      const ligne = {
        fichier: cat.fichier, page: pg.page, jeu: v.jeu, titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre,
        vrai: t ? { titre: t.titre, prix_promo: t.prix_promo, prix_barre: t.prix_barre } : null,
        prix: juste ? "juste" : "faux", categorie, regle,
        v1: o.v1?.fichier ?? null, v2: o.v2?.fichier ?? null, v3: o.v3?.fichier ?? null,
      };
      if (juste) {
        E.prix_justes++;
        E.barres_trouves++;
        ligne.titre_note = noterTitre(o.titre, t.titre);
        E.titres[ligne.titre_note]++;
        ligne.v3_note = noterV3(o, t, offresVraies);
        E.v3[ligne.v3_note]++;
      } else {
        E.prix_faux++;
        E.prix_faux_detail.push(ligne);
      }
      lignes.push(ligne);
    }
  }
}

for (const E of Object.values(parEnseigne)) {
  const t = E.temps_pages;
  E.temps_page_moyen_s = t.length ? +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(2) : null;
  delete E.temps_pages;
  E.part_autre = E.publiables ? +((E.publiables_par_categorie.Autre ?? 0) / E.publiables).toFixed(3) : null;
  const notes = E.titres.juste + E.titres.incomplet + E.titres.faux;
  E.titres_part = notes ? { juste: +(E.titres.juste / notes).toFixed(3), faux: +(E.titres.faux / notes).toFixed(3) } : null;
  const v3 = E.v3.juste + E.v3.faux;
  E.v3_part_faux = v3 ? +(E.v3.faux / v3).toFixed(3) : null;
  E.rappel_barres = E.barres_vrais ? +(E.barres_trouves / E.barres_vrais).toFixed(3) : null;
}

writeFileSync(sortie, JSON.stringify({ aujourdhui, parEnseigne, lignes }, null, 1));
for (const [ens, E] of Object.entries(parEnseigne)) {
  console.log(`${ens} : ${E.pages_mesurees} pages mesurées, ${E.retenues} retenues, prix justes ${E.prix_justes} / faux ${E.prix_faux}, ` +
    `rappel barrés ${E.rappel_barres}, titres ${JSON.stringify(E.titres)}, V3 ${JSON.stringify(E.v3)}, publiables ${E.publiables}, Autre ${E.part_autre}`);
}
