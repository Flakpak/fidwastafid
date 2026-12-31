// ============================================================
// SEUIL-0 — Simulation, en lecture seule, de nouveaux seuils de remise à
// l'insertion. Aucune écriture : base lue dans une transaction READ ONLY
// (annulée), aucun stockage, aucune requête vers un site.
//
// Lancement (DATABASE_URL en environnement) :
//   pnpm --filter pipeline exec tsx ../../scripts/audit/seuil-0/simulation.mjs <dossier d'archives>
// Données : archives d'extraction du run du 06/12/2026 (run GitHub
// 47611472017, les mêmes que BIOU-1), une archive et sa trace par source.
//
// Critères fixés AVANT le calcul (script figé dans un commit avant le
// lancement, aucun réglage après avoir vu les résultats). Une variante est
// viable si :
//   - publiés actifs projetés à 7 jours < 1 200 (pré-alerte), compte tenu du
//     plafond de 100 par enseigne et par run et du taux d'expiration mesuré ;
//   - moins de 10 % des ajouts ont un prix barré suspect (règle « prix barré
//     gonflé » du pipeline) ;
//   - moins de 15 % des ajouts ont une économie inférieure à 10 DH.
//
// Variantes (remplacent seulement la règle « remise ≥ 30 % ») :
//   0 : remise ≥ 30 % (règle actuelle) ;
//   a : ≥ 30 %, OU ≥ 15 % ET économie ≥ 300 DH ;
//   b : ≥ 30 %, OU ≥ 20 % ET économie ≥ 200 DH ;
//   c : ≥ 10 % pour tous les produits ;
//   d : paliers selon le prix promo : < 100 DH → 30 % ; 100 à 1 000 DH → 20 % ;
//       > 1 000 DH → 10 % ;
//   e : ≥ 10 % ET économie ≥ 50 DH.
// Une remise non mesurable (prix barré absent) passe, comme dans remise.mjs,
// pour toutes les variantes : elle n'est jamais un ajout.
//
// Définitions (fixées avant le calcul) :
//   - produits en promo : éléments de l'archive dont la promo n'est pas
//     terminée (retirerPromosTerminees, comme insert-deals) ;
//   - ajout : remise acceptée par la variante, refusée par la variante 0 ;
//   - rejeté quand même : ajout écarté par une autre règle du pipeline, dans
//     l'ordre d'insert-deals (validation, contenu exclu, épuisé, prix barré
//     gonflé, enseigne, mémoire de curation), fonctions du pipeline ;
//   - déjà en base : ajout retenu dont le produit a déjà une fiche active
//     (non rejetée, non expirée) ; réactivable : seule une fiche expirée ;
//   - entrant : ajout retenu, nouveau ou réactivable (consomme le plafond) ;
//   - plafond : 100 entrants par enseigne et par run (les entrants de la
//     variante 0 du 06/12 sont déjà en base) ; reportés = entrants au-delà de
//     100 au premier run ; runs nécessaires = ceil(entrants / 100) ;
//   - publiés actifs projetés à 7 jours (7 runs) :
//       A0 + flux × 7 − expirations × 7 + Σ enseignes min(entrants, 700)
//     A0 = publiés et programmés actifs (compterActifs) + brouillons dont le
//     seul motif est image_absente (rattrapés au run du 07/12) ;
//     flux = médiane des insertions quotidiennes (pipeline_runs.inseres) sur
//     les 14 derniers jours pleins, supposées toutes publiées ;
//     expirations = publiés passés en « expire » sur les 14 derniers jours
//     pleins (journal_audit : passage préalable à « publie ») / 14 ;
//     tous les entrants sont supposés publiés (règle de publication alignée
//     sur la variante : hypothèse prudente). Le chiffre « publication
//     inchangée » (20 à 80 %, publicationAuto) est donné à titre
//     d'information, sans entrer dans le critère ;
//   - part < 10 DH et part prix barré suspect : sur tous les ajouts ;
//   - exemples : 8 ajouts par variante, tirage à graine fixe (20261206).
// ============================================================

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { validateDeal } from "../../../apps/pipeline/validation.mjs";
import { estRemiseSuffisante, SEUIL_REMISE_MIN_PCT } from "../../../apps/pipeline/remise.mjs";
import { decoderEntitesHtml } from "../../../apps/pipeline/entites-html.mjs";
import { lireTrace } from "../../../apps/pipeline/_lib/traceScraper.mjs";
import { jourMarocSql, retirerPromosTerminees } from "../../../apps/pipeline/_lib/promoTerminee.mjs";
import { creerFiltreExclusion } from "../../../apps/pipeline/_lib/exclusionInsertion.mjs";
import { compterActifs, PLAFOND_ENSEIGNE, PREALERTE, DISJONCTEUR, parRemise } from "../../../apps/pipeline/_lib/plafondInsertion.mjs";
import { chargerFiches, choisirLigneReactivable, porteeRejet, remiseConforme } from "../../../apps/pipeline/_lib/ficheProduit.mjs";
import { chargerPrixAilleurs, clesPlates, clesProduit, prixBarreGonfle } from "../../../apps/pipeline/_lib/prixBarreGonfle.mjs";
import { estEpuise, indexerReleves } from "../../../apps/pipeline/_lib/disponibilite.mjs";

const require = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url));
const pg = require("pg");

const RUNS_7J = 7;
const GRAINE = 20261206;
const EXEMPLES = 8;
const CATEGORIES = ["High-Tech", "Électroménager", "Alimentaire"];

// Même tolérance de 1e-9 que estRemiseSuffisante (remise.mjs).
const au = (pct, seuil) => pct >= seuil - 1e-9;
const VARIANTES = {
  0: (pct) => au(pct, 30),
  a: (pct, eco) => au(pct, 30) || (au(pct, 15) && eco >= 300),
  b: (pct, eco) => au(pct, 30) || (au(pct, 20) && eco >= 200),
  c: (pct) => au(pct, 10),
  d: (pct, eco, promo) => au(pct, promo < 100 ? 30 : promo <= 1000 ? 20 : 10),
  e: (pct, eco) => au(pct, 10) && eco >= 50,
};

const dossier = resolve(process.argv[2] ?? "");
if (!process.argv[2]) throw new Error("dossier d'archives manquant");
if (SEUIL_REMISE_MIN_PCT !== 30) throw new Error(`seuil du pipeline inattendu : ${SEUIL_REMISE_MIN_PCT}`);

// Mêmes fonctions qu'insert-deals (copie de chargerEnseignes / mapDeal, non exportées).
const normaliser = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const mapDeal = (d) => ({
  titre: d.titre == null ? d.titre : decoderEntitesHtml(d.titre).trim().slice(0, 200),
  enseigneRaw: d.enseigne?.trim(),
  ville: d.ville || "National",
  categorie: d.categorie,
  prix_promo: d.prix_promo,
  prix_normal: d.prix_normal,
  description: d.description?.trim().slice(0, 1000) || null,
  photo_url: d.photo_url || null,
  lien: d.lien || null,
  type: "physique", // TYPE_DEFAUT d'insert-deals
  statut: "auto_draft",
  score: 0,
  date_fin: d.date_fin || null,
  rayon: d.rayon || null,
});

function mulberry32(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mediane = (xs) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (n, d) => (d === 0 ? 0 : (100 * n) / d);

const archives = readdirSync(dossier).filter((f) => /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_.+\.json$/.test(f) && !f.endsWith(".trace.json")).sort();
if (archives.length === 0) throw new Error(`aucune archive dans ${dossier}`);

const db = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("supabase") ? { rejectUnauthorized: false } : false,
});
await db.connect();

const compteurs = async () => {
  const { rows } = await db.query(
    // Nouveaux deals ou nouveaux runs : publier_vague (pg_cron) peut changer un
    // statut pendant la simulation, ce n'est pas une écriture de celle-ci.
    `select (select count(*)::int from deals) deals, (select max(id)::text from deals) dernier_deal,
            (select count(*)::int from pipeline_runs) runs, (select max(cree_le) from pipeline_runs) dernier_run`
  );
  return rows[0];
};

const debut = new Date();
const avant = await compteurs();
await db.query("begin transaction read only");

// --- Base : capacité et flux mesurés.
const actifs = await compterActifs(db);
const { rows: [{ n: brouillonsImage }] } = await db.query(
  `select count(*)::int n from deals where statut = 'auto_draft' and supprime_le is null
      and motifs_publication_auto = array['image_absente']::text[]`
);
const { rows: [{ n: expires14 }] } = await db.query(
  `select count(*)::int n from deals d
    where d.statut = 'expire' and d.supprime_le is null
      and d.updated_at >= date_trunc('day', now()) - interval '14 days' and d.updated_at < date_trunc('day', now())
      and exists (select 1 from journal_audit a where a.cible_type = 'deal' and a.cible_id = d.public_id
                   and a.details -> 'statut' ->> 'apres' = 'publie' and a.created_at < d.updated_at)`
);
const { rows: flux14 } = await db.query(
  `select j::date as jour, coalesce(sum(r.inseres), 0)::int as inseres
     from generate_series(date_trunc('day', now()) - interval '14 days', date_trunc('day', now()) - interval '1 day', interval '1 day') j
     left join pipeline_runs r on r.cree_le >= j and r.cree_le < j + interval '1 day'
    group by j order by j`
);
const expirationsJour = expires14 / 14;
const fluxJour = mediane(flux14.map((r) => r.inseres));
const A0 = actifs + brouillonsImage;

const { rows: ens } = await db.query("select id, slug, nom from enseignes");
const enseignes = new Map();
for (const r of ens) {
  enseignes.set(normaliser(r.slug), r.id);
  enseignes.set(normaliser(r.nom), r.id);
}
const jour = await jourMarocSql(db);

// --- Évaluation de chaque élément, par source, avec les fonctions du pipeline.
const elements = [];
const sources = {};
const empreintesVues = new Map(); // enseigne -> Set d'empreintes (dédoublonnage du run)
for (const f of archives) {
  const chemin = join(dossier, f);
  const source = f.replace(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_/, "").replace(/\.json$/, "");
  const deals = JSON.parse(readFileSync(chemin, "utf8"));
  const trace = lireTrace(chemin);
  const { dealsEnCours, relevesEnCours } = retirerPromosTerminees({ deals, releves: trace.releves }, jour);
  const enseigneTrace = enseignes.get(normaliser(trace.enseigne));
  if (!enseigneTrace) throw new Error(`enseigne de la trace inconnue en base : "${trace.enseigne}"`);
  const cleEnseigne = normaliser(trace.enseigne);

  const ordonnes = parRemise(dealsEnCours);
  const mappes = ordonnes.map(mapDeal);
  const fiches = await chargerFiches(db, {
    paires: mappes.map((d) => ({ lien: d.lien, titre: d.titre ?? "" })),
    enseigneId: enseigneTrace,
  });
  const relevesParLien = indexerReleves(trace.releves);
  const clesDe = (raw) => {
    const r = relevesParLien.get(raw.lien) ?? {};
    return clesPlates(clesProduit({ ean: raw.ean ?? r.ean, sku: raw.sku ?? r.sku, titre: raw.titre }));
  };
  const prixAilleurs = await chargerPrixAilleurs(db, { enseigneId: enseigneTrace, cles: dealsEnCours.flatMap(clesDe) });
  const exclusion = creerFiltreExclusion();
  const vues = empreintesVues.get(cleEnseigne) ?? new Set();
  empreintesVues.set(cleEnseigne, vues);

  sources[source] = {
    enseigne: cleEnseigne,
    lus: trace.lus,
    plafondAtteint: trace.plafondAtteint,
    interrompu: trace.interrompu,
    archive: deals.length,
    enCours: dealsEnCours.length,
    releves: relevesEnCours.length,
    sha256: createHash("sha256").update(readFileSync(chemin)).digest("hex"),
  };

  for (let i = 0; i < ordonnes.length; i++) {
    const raw = ordonnes[i];
    const d = mappes[i];
    const r = estRemiseSuffisante(d.prix_promo, d.prix_normal);
    const e = {
      source,
      enseigne: cleEnseigne,
      titre: d.titre,
      categorie: d.categorie,
      prix_promo: Number(d.prix_promo),
      prix_normal: d.prix_normal == null ? null : Number(d.prix_normal),
      mesurable: r.mesurable,
      pct: r.mesurable ? r.pct : null,
      economie: r.mesurable ? Number(d.prix_normal) - Number(d.prix_promo) : null,
      publiableActuel: remiseConforme(d.prix_promo, d.prix_normal),
      motif: null, // règle qui écarte le produit, hors remise
      base: null, // "active" | "reactivable" | "nouveau" | "doublon_run" | "soumission"
      gonfle: false,
    };
    // Ordre d'insert-deals ; la remise est jugée à part, par variante.
    const v = validateDeal(d);
    if (!v.ok) e.motif = "validation";
    else if (exclusion.ecarter(d)) e.motif = "contenu_exclu";
    else if (estEpuise(raw, relevesParLien)) e.motif = "epuise";
    e.gonfle = Boolean(prixBarreGonfle({ prixNormal: d.prix_normal, cles: clesDe(raw) }, prixAilleurs));
    if (!e.motif && e.gonfle) e.motif = "prix_barre_gonfle";
    const enseigneId = enseignes.get(normaliser(d.enseigneRaw));
    if (!e.motif && !enseigneId) e.motif = "enseigne";
    if (!e.motif) {
      const empreinte = fiches.empreintes[i];
      const rejet = porteeRejet(fiches, empreinte);
      if (rejet === "jamais_publie" || rejet === "retire") e.motif = "memoire_curation";
      else {
        const lignes = (fiches.parEmpreinte.get(empreinte) ?? []).filter((l) => l.statut !== "rejete");
        if (lignes.some((l) => l.statut !== "expire")) e.base = "active";
        else if (choisirLigneReactivable(lignes)) e.base = "reactivable";
        else if (lignes.length > 0) e.base = "soumission";
        else e.base = "nouveau";
        e.empreinte = empreinte;
      }
    }
    elements.push(e);
  }
}

await db.query("rollback");
const apres = await compteurs();
await db.end();

// --- Variantes.
const resultats = {};
for (const [nom, regle] of Object.entries(VARIANTES)) {
  const passe = (e) => !e.mesurable || regle(e.pct, e.economie, e.prix_promo);
  const parSource = {};
  const ajouts = [];
  const entrantsParEnseigne = {};
  const dedup = new Map();
  for (const e of elements) {
    const s = (parSource[e.source] ??= { promo: 0, retenus: 0, ajouts: 0, ajoutsBase: 0, ajoutsRejetes: 0, ajoutsEntrants: 0, ajoutsHT: 0, ajoutsEM: 0, ajoutsAlim: 0, ajoutsAutres: 0, economies: [] });
    s.promo++;
    const ok = passe(e);
    const retenu = ok && !e.motif;
    if (retenu) s.retenus++;
    const ajout = ok && !VARIANTES[0](e.pct ?? 100) && e.mesurable;
    if (!ajout) continue;
    ajouts.push(e);
    s.ajouts++;
    s.economies.push(e.economie);
    if (e.categorie === CATEGORIES[0]) s.ajoutsHT++;
    else if (e.categorie === CATEGORIES[1]) s.ajoutsEM++;
    else if (e.categorie === CATEGORIES[2]) s.ajoutsAlim++;
    else s.ajoutsAutres++;
    if (e.motif) {
      s.ajoutsRejetes++;
      continue;
    }
    if (e.base === "active" || e.base === "soumission") {
      s.ajoutsBase++;
      continue;
    }
    const vues = dedup.get(e.enseigne) ?? new Set();
    dedup.set(e.enseigne, vues);
    if (vues.has(e.empreinte)) {
      s.ajoutsBase++;
      continue;
    }
    vues.add(e.empreinte);
    s.ajoutsEntrants++;
    const t = (entrantsParEnseigne[e.enseigne] ??= { entrants: 0, publiablesActuel: 0 });
    t.entrants++;
    if (e.publiableActuel) t.publiablesActuel++;
  }
  let absorbes7 = 0, absorbesActuel7 = 0, reportes = 0, runsMax = 0;
  for (const t of Object.values(entrantsParEnseigne)) {
    absorbes7 += Math.min(t.entrants, PLAFOND_ENSEIGNE * RUNS_7J);
    absorbesActuel7 += Math.min(t.publiablesActuel, PLAFOND_ENSEIGNE * RUNS_7J);
    reportes += Math.max(0, t.entrants - PLAFOND_ENSEIGNE);
    t.runs = Math.ceil(t.entrants / PLAFOND_ENSEIGNE);
    runsMax = Math.max(runsMax, t.runs);
  }
  const base7 = A0 + RUNS_7J * fluxJour - RUNS_7J * expirationsJour;
  const projete = Math.round(base7 + absorbes7);
  const projeteActuel = Math.round(base7 + absorbesActuel7);
  const sous10 = ajouts.filter((e) => e.economie < 10).length;
  const suspects = ajouts.filter((e) => e.gonfle).length;
  const criteres = {
    capacite: { obtenu: projete, ok: projete < PREALERTE },
    prixBarre: { obtenu: pct(suspects, ajouts.length), ok: pct(suspects, ajouts.length) < 10 },
    sous10DH: { obtenu: pct(sous10, ajouts.length), ok: pct(sous10, ajouts.length) < 15 },
  };
  const alea = mulberry32(GRAINE);
  const pool = [...ajouts];
  const exemples = [];
  while (exemples.length < EXEMPLES && pool.length) {
    const e = pool.splice(Math.floor(alea() * pool.length), 1)[0];
    exemples.push({
      source: e.source, titre: e.titre, categorie: e.categorie, prix_promo: e.prix_promo, prix_normal: e.prix_normal,
      remise: Number(e.pct.toFixed(1)), economie: Number(e.economie.toFixed(2)), issue: e.motif ?? e.base,
    });
  }
  for (const s of Object.values(parSource)) {
    s.medianeEconomie = mediane(s.economies);
    delete s.economies;
  }
  const tot = (k) => Object.values(parSource).reduce((n, s) => n + s[k], 0);
  resultats[nom] = {
    totaux: {
      promo: tot("promo"), retenus: tot("retenus"), ajouts: ajouts.length, ajoutsHT: tot("ajoutsHT"), ajoutsEM: tot("ajoutsEM"),
      ajoutsAlim: tot("ajoutsAlim"), ajoutsAutres: tot("ajoutsAutres"), ajoutsBase: tot("ajoutsBase"),
      ajoutsRejetes: tot("ajoutsRejetes"), ajoutsEntrants: tot("ajoutsEntrants"), medianeEconomie: mediane(ajouts.map((e) => e.economie)),
      reportesPlafond: reportes, runsNecessaires: runsMax, projete7j: projete, projete7jPublicationInchangee: projeteActuel,
      partSous10DH: pct(sous10, ajouts.length), partPrixBarreSuspect: pct(suspects, ajouts.length),
      ajoutsRejetesParMotif: ajouts.filter((e) => e.motif).reduce((m, e) => ((m[e.motif] = (m[e.motif] ?? 0) + 1), m), {}),
    },
    criteres,
    viable: Object.values(criteres).every((c) => c.ok),
    parSource,
    entrantsParEnseigne,
    exemples,
  };
}

const rapport = {
  debut: debut.toISOString(),
  fin: new Date().toISOString(),
  dossier,
  sources,
  capacite: { actifs, brouillonsImage, A0, expires14, expirationsJour, flux14, fluxJour, prealerte: PREALERTE, disjoncteur: DISJONCTEUR },
  ecriture: { avant, apres, identique: JSON.stringify(avant) === JSON.stringify(apres) },
  resultats,
};
writeFileSync(new URL("./resultats.json", import.meta.url), JSON.stringify(rapport, null, 1));

const f1 = (x) => (x == null ? "—" : x.toFixed(1));
const lignes = [
  "| Variante | Ajouts | dont HT | dont EM | Rejetés quand même | Déjà en base | Entrants | Reportés (plafond) | Runs | Projetés 7 j | < 10 DH | Prix barré suspect | Viable |",
  "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ...Object.entries(resultats).map(([n, r]) => {
    const t = r.totaux;
    return `| ${n} | ${t.ajouts} | ${t.ajoutsHT} | ${t.ajoutsEM} | ${t.ajoutsRejetes} | ${t.ajoutsBase} | ${t.ajoutsEntrants} | ${t.reportesPlafond} | ${t.runsNecessaires} | ${t.projete7j} | ${f1(t.partSous10DH)} % | ${f1(t.partPrixBarreSuspect)} % | ${r.viable ? "oui" : "non"} |`;
  }),
  "",
  `A0 = ${A0} (actifs ${actifs} + brouillons image ${brouillonsImage}), flux ${fluxJour}/j, expirations ${expirationsJour.toFixed(2)}/j. Écriture : ${rapport.ecriture.identique ? "aucune" : "COMPTEURS DIFFÉRENTS"}.`,
];
console.log(lignes.join("\n"));
if (!rapport.ecriture.identique) {
  console.error("❌ Les compteurs de la base ont changé pendant la simulation.");
  process.exit(1);
}
