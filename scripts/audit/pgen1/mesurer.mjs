// ============================================================
// FIDWASTAFID — Audit P-GEN-1, phase 5 : mesure de la méthode corrigée contre la vérité.
// Écrit et figé AVANT l'essai. Lecture seule, non branché au pipeline.
//
// Règles appliquées telles qu'elles existent, sans copie :
//   - remise SEUIL-1 : evaluerRemise de apps/pipeline/remise.mjs (branche seuil-1),
//     chemin passé en argument ;
//   - catégorie CLS-1 : mapCategorie (apps/pipeline/_lib/categoriser.mjs) sur le titre,
//     puis, si le résultat est « Autre », sur l'en-tête de rayon de la page ;
//     part « Autre » mesurée avant et après ce second passage ;
//   - exclusions alcool et porc : termeExclu (@fidwastafid/schemas) ;
//   - date de fin obligatoire (date_fin_absente, motif du catalogue) et catalogue en cours.
//
// Jeux (vérité) :
//   neuf            : scripts/audit/pgen1/verite.json ;
//   non_regression  : pages Carrefour avec couche texte de P-0, P-0b (p0/verite*.json)
//                     et de P-GEN-0 (pgen/verite.json) ;
//   tri             : pages Bricoma de P-GEN-0 (pgen/verite.json).
//   Les autres pages traitées sont comptées « hors_verite » (prix non mesurables).
//
// Appariement (règles de P-GEN-0, inchangées) : même page, même prix promo au centime,
// puis centre du prix le plus proche (vérité avec centre) ou zone contenant le prix.
//   prix juste : promo et barré identiques à la vérité ; prix faux : sinon.
// Titre (mots de 3 lettres et plus, sans accents ni casse) :
//   juste : rappel >= 0,6 et précision >= 0,5 ; incomplet : rappel >= 0,3 et précision
//   >= 0,5 ; faux : autrement. (Note automatique ; chaque titre est aussi relu à la main.)
// V3 : juste si la zone contient le prix de l'offre et aucun prix promo d'une autre
//   offre vraie de la page.
// Tri : page vraie avec offres classée page_sans_prix = erreur de tri ; motif du
//   catalogue rapporté tel quel.
//
// Usage (depuis apps/pipeline) :
//   pnpm exec tsx ../../scripts/audit/pgen1/mesurer.mjs <resultats.json> <remise.mjs> <sortie.json> [aaaa-mm-jj]
// ============================================================

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mapCategorie } from "../../../apps/pipeline/_lib/categoriser.mjs";
import { termeExclu } from "../../../packages/schemas/src/contenuExclu.ts";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "..", "..", "..");
const [, , fichierResultats, cheminRemise, sortie, jour] = process.argv;
const { evaluerRemise } = await import(pathToFileURL(cheminRemise).href);
const aujourdhui = jour ?? new Date().toISOString().slice(0, 10);
const lire = (p) => JSON.parse(readFileSync(p, "utf8"));
const resultats = lire(fichierResultats);

// ---------- vérité ----------
const vrai = new Map();
const cle = (f, p) => `${f}#${p}`;
const neuf = lire(join(ICI, "verite.json"));
for (const p of neuf.pages) vrai.set(cle(p.fichier, p.page), { jeu: "neuf", offres: p.offres });
const pgen = lire(join(ICI, "..", "pgen", "verite.json"));
for (const p of pgen.pages) {
  if (vrai.has(cle(p.fichier, p.page))) continue;
  vrai.set(cle(p.fichier, p.page), { jeu: p.enseigne === "bricoma" ? "tri" : "non_regression", offres: p.offres });
}
const parId = Object.fromEntries(Object.entries(pgen.non_regression.catalogues).map(([f, id]) => [id, f]));
for (const src of pgen.non_regression.sources) {
  for (const p of lire(join(RACINE, src)).pages) {
    const f = parId[p.catalogue];
    if (!f || !p.couche_texte || vrai.has(cle(f, p.page))) continue;
    vrai.set(cle(f, p.page), {
      jeu: "non_regression",
      offres: p.offres.map((o) => ({ titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre, centre_prix: null, zone: o.zone })),
    });
  }
}

const egal = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.005);
const centre = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
const dedans = (pt, r) => !!r && pt[0] >= r[0] && pt[0] <= r[2] && pt[1] >= r[1] && pt[1] <= r[3];
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

function apparier(o, offresVraies) {
  const memes = offresVraies.filter((v) => egal(v.prix_promo, o.prix_promo));
  if (memes.length <= 1) return memes[0] ?? null;
  const c = centre(o.ancre);
  const avecCentre = memes.filter((v) => v.centre_prix);
  if (avecCentre.length) return avecCentre.reduce((m, v) => (d2(v.centre_prix, c) < d2(m.centre_prix, c) ? v : m));
  return memes.find((v) => dedans(c, v.zone)) ?? memes[0];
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
  const propre = v?.centre_prix ?? centre(o.ancre);
  if (!dedans(propre, o.zone)) return "faux";
  const autres = offresVraies.filter((x) => x !== v).map((x) => x.centre_prix).filter(Boolean);
  return autres.some((c) => dedans(c, o.zone)) ? "faux" : "juste";
}

const nouveau = () => ({
  pages_mesurees: 0, pages_vraies_avec_offres: 0, erreurs_tri: [], offres_methode: 0, motifs: {}, barre_ecarte: 0,
  retenues: 0, prix_justes: 0, prix_faux: 0, prix_faux_detail: [], barres_vrais: 0, barres_trouves: 0,
  titres: { juste: 0, incomplet: 0, faux: 0 }, v3: { juste: 0, faux: 0 }, v1: { produite: 0, motifs: {} }, v2: 0,
  categorie_titre: {}, categorie_finale: {}, publiables: 0, publiables_par_categorie: {}, ecartees_regles: {},
});
const enseigneDe = (f) => f.split("-")[0];
const stats = {}; // "<enseigne>/<jeu>"
const catalogues = [];
const lignes = [];
const ajouter = (o, k) => { o[k] = (o[k] ?? 0) + 1; };

for (const cat of resultats.catalogues) {
  const ens = enseigneDe(cat.fichier);
  const enCours = !!(cat.fin && cat.fin >= aujourdhui);
  const temps = (cat.pages ?? []).map((p) => p.temps?.page).filter((t) => t != null);
  catalogues.push({
    fichier: cat.fichier, enseigne: ens, pages: cat.pages_total, part_exploitable: cat.part_exploitable, motif: cat.motif,
    fin: cat.fin, source_fin: cat.source_fin, en_cours: enCours, temps_s: cat.temps, part_discordant: cat.part_discordant,
    temps_page_moyen_s: temps.length ? +(temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(2) : null,
    octets_visuels: (cat.pages ?? []).flatMap((p) => p.offres ?? []).reduce((s, o) => s + ["v1", "v2", "v3"].reduce((t, k) => t + (o[k]?.octets ?? 0), 0), 0),
  });
  for (const pg of cat.pages ?? []) {
    const v = vrai.get(cle(cat.fichier, pg.page));
    const jeu = v?.jeu ?? "hors_verite";
    const E = (stats[`${ens}/${jeu}`] ??= nouveau());
    const offresVraies = v?.offres ?? [];
    if (v) {
      E.pages_mesurees++;
      E.barres_vrais += offresVraies.filter((x) => x.prix_barre != null).length;
      if (offresVraies.length) {
        E.pages_vraies_avec_offres++;
        if (pg.motif) E.erreurs_tri.push({ fichier: cat.fichier, page: pg.page, motif: pg.motif, offres_vraies: offresVraies.length });
      }
    }
    for (const o of pg.offres ?? []) {
      E.offres_methode++;
      ajouter(E.motifs, o.motif ?? "retenue");
      if (o.barre_ecarte != null) E.barre_ecarte++;
      if (o.motif) continue;
      E.retenues++;
      const catTitre = mapCategorie("", o.titre ?? "", "", null);
      const categorie = catTitre === "Autre" && pg.en_tete ? mapCategorie("", pg.en_tete, "", null) : catTitre;
      ajouter(E.categorie_titre, catTitre);
      ajouter(E.categorie_finale, categorie);
      const exclu = termeExclu(o.titre ?? "", "", categorie);
      const remise = evaluerRemise(o.prix_promo, o.prix_barre, categorie);
      const regle = exclu ? "contenu_exclu" : !remise.retenu ? remise.motif : cat.motif ? cat.motif : !enCours ? "catalogue_expire" : null;
      if (regle) ajouter(E.ecartees_regles, regle);
      else {
        E.publiables++;
        ajouter(E.publiables_par_categorie, categorie);
      }
      if (o.v1?.fichier) E.v1.produite++;
      else if (o.v1?.motif) ajouter(E.v1.motifs, o.v1.motif);
      if (o.v2?.fichier) E.v2++;
      const ligne = {
        fichier: cat.fichier, page: pg.page, jeu, titre: o.titre, prix_promo: o.prix_promo, prix_barre: o.prix_barre,
        barre_trait: o.barre_trait, barre_devise: o.barre_devise, en_tete: pg.en_tete ?? "",
        categorie_titre: catTitre, categorie, regle, v1: o.v1?.fichier ?? null, v2: o.v2?.fichier ?? null, v3: o.v3?.fichier ?? null,
      };
      if (v) {
        const t = apparier(o, offresVraies);
        const juste = !!t && egal(t.prix_barre, o.prix_barre);
        ligne.vrai = t ? { titre: t.titre, prix_promo: t.prix_promo, prix_barre: t.prix_barre } : null;
        ligne.prix = juste ? "juste" : "faux";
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
      }
      lignes.push(ligne);
    }
  }
}

for (const E of Object.values(stats)) {
  E.part_autre_avant = E.retenues ? +((E.categorie_titre.Autre ?? 0) / E.retenues).toFixed(3) : null;
  E.part_autre_apres = E.retenues ? +((E.categorie_finale.Autre ?? 0) / E.retenues).toFixed(3) : null;
  const notes = E.titres.juste + E.titres.incomplet + E.titres.faux;
  E.titres_part = notes ? { juste: +(E.titres.juste / notes).toFixed(3), faux: +(E.titres.faux / notes).toFixed(3) } : null;
  const v3 = E.v3.juste + E.v3.faux;
  E.v3_part_faux = v3 ? +(E.v3.faux / v3).toFixed(3) : null;
  E.rappel_barres = E.barres_vrais ? +(E.barres_trouves / E.barres_vrais).toFixed(3) : null;
}

writeFileSync(sortie, JSON.stringify({ aujourdhui, catalogues, stats, lignes }, null, 1));
for (const c of catalogues) console.log(`${c.fichier} : exploitable ${c.part_exploitable}, motif ${c.motif}, fin ${c.fin} (${c.source_fin}), discordants ${c.part_discordant}, ${c.temps_s} s`);
for (const [k, E] of Object.entries(stats)) {
  console.log(`${k} : ${E.pages_mesurees} pages vraies, erreurs de tri ${E.erreurs_tri.length}, ${E.retenues} retenues, prix justes ${E.prix_justes} / faux ${E.prix_faux}, ` +
    `rappel barrés ${E.rappel_barres}, titres ${JSON.stringify(E.titres)}, V3 ${JSON.stringify(E.v3)}, V1 ${E.v1.produite}, publiables ${E.publiables}, ` +
    `Autre ${E.part_autre_avant} → ${E.part_autre_apres}, motifs ${JSON.stringify(E.motifs)}`);
}
