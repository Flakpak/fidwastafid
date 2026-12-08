// ============================================================
// SEUIL-1 (phase 1) — Simulation, en lecture seule, de la nouvelle règle de
// remise sur les archives d'extraction du run du 06/12/2026 (run GitHub
// 47611472017). Reprend le script de SEUIL-0 (PR #267, non fusionnée).
// Aucune écriture : base lue dans une transaction READ ONLY annulée, aucune
// requête vers un site.
//
// Lancement (DATABASE_URL en environnement) :
//   pnpm --filter pipeline exec tsx ../../scripts/audit/seuil-1/simulation.mjs <dossier d'archives>
//
// Règle simulée (copie locale, écrite AVANT le code du pipeline) : retenu si
//   30 % ≤ remise ≤ 80 % ;
//   ou 10 % ≤ remise ≤ 80 % et économie (prix barré − prix) ≥ 50 DH ;
//   ou catégorie High-Tech ou Électroménager, prix barré > prix,
//      remise ≤ 80 % et économie ≥ 100 DH.
// Calcul en centimes entiers, sans division. Règle actuelle : remise ≥ 30 %
// (estRemiseSuffisante, remise.mjs). Une remise non mesurable (prix barré
// absent) passe dans les deux règles : jamais un ajout.
//
// Critères d'arrêt fixés AVANT le calcul (script figé dans un commit avant
// le lancement). Si l'un est atteint : arrêt avant la phase 2.
//   A1 — plus de 10 % des ajouts à moins de 10 % de remise ont un prix barré
//        suspect selon la règle « prix barré gonflé » du pipeline ;
//   A2 — publiés actifs projetés à 7 jours au-delà de 4 000 ;
//   A3 — une mesure technique projetée à 5 000 publiés dépasse 60 % de sa
//        limite (mesurée hors de ce script, voir le rapport).
//
// Définitions (fixées avant le calcul) :
//   - ajout : retenu par la nouvelle règle, refusé par la règle actuelle ;
//     retiré : retenu par la règle actuelle, refusé par la nouvelle (> 80 %) ;
//   - rejeté quand même : ajout écarté par une autre règle, dans l'ordre
//     d'insert-deals (validation, contenu exclu, épuisé, prix barré gonflé,
//     enseigne, mémoire de curation), avec les fonctions du pipeline ;
//   - déjà en base : fiche active (non rejetée, non expirée) ; entrant :
//     ajout retenu, nouveau ou réactivable (consomme le plafond) ;
//   - plafond : 100 entrants par enseigne et par run ; reportés = entrants
//     au-delà de 100 au premier run ; runs = ceil(entrants / 100) ;
//   - brouillons débloqués : auto_draft en base (hors soumission) dont le seul
//     motif de publication automatique est remise_hors_bornes et qui
//     satisfont la nouvelle règle (la règle s'applique aussi à la publication) ;
//   - publiés actifs projetés à 7 jours (7 runs) :
//       A0 + 7 × flux − 7 × expirations + Σ enseignes min(entrants, 700)
//          + brouillons débloqués
//     A0 = compterActifs + brouillons dont le seul motif est image_absente ;
//     flux = médiane des insertions quotidiennes (pipeline_runs.inseres) des
//     14 derniers jours pleins ; expirations = publiés passés en « expire »
//     sur les 14 derniers jours pleins / 14 ; tous les entrants sont
//     supposés publiés (hypothèse prudente) ;
//   - information : publiés actifs qui ne satisferaient pas la nouvelle règle
//     (ils n'expirent qu'à un changement de prix) ;
//   - exemples : 8 ajouts High-Tech et 8 Électroménager à moins de 10 % de
//     remise, tirage à graine fixe (20261207).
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
import { compterActifs, PLAFOND_ENSEIGNE, parRemise } from "../../../apps/pipeline/_lib/plafondInsertion.mjs";
import { chargerFiches, choisirLigneReactivable, porteeRejet } from "../../../apps/pipeline/_lib/ficheProduit.mjs";
import { chargerPrixAilleurs, clesPlates, clesProduit, prixBarreGonfle } from "../../../apps/pipeline/_lib/prixBarreGonfle.mjs";
import { estEpuise, indexerReleves } from "../../../apps/pipeline/_lib/disponibilite.mjs";

const require = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url));
const pg = require("pg");

const RUNS_7J = 7;
const GRAINE = 20261207;
const EXEMPLES = 8;
const SEUIL_A1 = 10; // %
const SEUIL_A2 = 4000;
const CATEGORIES_BAISSE = ["High-Tech", "Électroménager"];

const centimes = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100));

/** Nouvelle règle, copie locale du texte du 44ᵉ amendement (centimes entiers). */
function nouvelleRegle(prix, barre, categorie) {
  const p = centimes(prix);
  const b = centimes(barre);
  if (p === null || b === null || b <= 0) return { mesurable: false, ok: true };
  const eco = b - p;
  const max80 = 5 * p >= b; // remise ≤ 80 %
  if (eco > 0 && !max80) return { mesurable: true, ok: false, motif: "remise_excessive" };
  if (eco > 0 && 10 * eco >= 3 * b) return { mesurable: true, ok: true };
  if (eco > 0 && 10 * eco >= b && eco >= 5000) return { mesurable: true, ok: true };
  if (eco > 0 && CATEGORIES_BAISSE.includes(categorie) && eco >= 10000) return { mesurable: true, ok: true };
  return { mesurable: true, ok: false, motif: "remise_insuffisante" };
}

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

// Nouveaux deals ou nouveaux runs : publier_vague (pg_cron) peut changer un
// statut pendant la simulation, ce n'est pas une écriture de celle-ci.
const compteurs = async () => {
  const { rows } = await db.query(
    `select (select count(*)::int from deals) deals, (select max(id)::text from deals) dernier_deal,
            (select count(*)::int from pipeline_runs) runs, (select max(cree_le) from pipeline_runs) dernier_run`
  );
  return rows[0];
};

const debut = new Date();
const avant = await compteurs();
await db.query("begin transaction read only");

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
const { rows: brouillonsRemise } = await db.query(
  `select prix_promo, prix_normal, categorie from deals
    where statut = 'auto_draft' and supprime_le is null and submitter_id is null
      and motifs_publication_auto = array['remise_hors_bornes']::text[]`
);
const { rows: publiesActifs } = await db.query(
  `select prix_promo, prix_normal, categorie from deals
    where statut in ('publie', 'programme') and supprime_le is null and submitter_id is null`
);
const brouillonsDebloques = brouillonsRemise.filter((r) => nouvelleRegle(r.prix_promo, r.prix_normal, r.categorie).ok).length;
const publiesHorsRegle = publiesActifs.filter((r) => !nouvelleRegle(r.prix_promo, r.prix_normal, r.categorie).ok).length;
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

const elements = [];
const sources = {};
for (const f of archives) {
  const chemin = join(dossier, f);
  const source = f.replace(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_/, "").replace(/\.json$/, "");
  const deals = JSON.parse(readFileSync(chemin, "utf8"));
  const trace = lireTrace(chemin);
  const { dealsEnCours } = retirerPromosTerminees({ deals, releves: trace.releves }, jour);
  const enseigneTrace = enseignes.get(normaliser(trace.enseigne));
  if (!enseigneTrace) throw new Error(`enseigne de la trace inconnue en base : "${trace.enseigne}"`);
  const cleEnseigne = normaliser(trace.enseigne);
  const ordonnes = parRemise(dealsEnCours);
  const mappes = ordonnes.map(mapDeal);
  const fiches = await chargerFiches(db, { paires: mappes.map((d) => ({ lien: d.lien, titre: d.titre ?? "" })), enseigneId: enseigneTrace });
  const relevesParLien = indexerReleves(trace.releves);
  const clesDe = (raw) => {
    const r = relevesParLien.get(raw.lien) ?? {};
    return clesPlates(clesProduit({ ean: raw.ean ?? r.ean, sku: raw.sku ?? r.sku, titre: raw.titre }));
  };
  const prixAilleurs = await chargerPrixAilleurs(db, { enseigneId: enseigneTrace, cles: dealsEnCours.flatMap(clesDe) });
  const exclusion = creerFiltreExclusion();
  sources[source] = {
    enseigne: cleEnseigne, lus: trace.lus, plafondAtteint: trace.plafondAtteint, archive: deals.length, enCours: dealsEnCours.length,
    sha256: createHash("sha256").update(readFileSync(chemin)).digest("hex"),
  };
  for (let i = 0; i < ordonnes.length; i++) {
    const raw = ordonnes[i];
    const d = mappes[i];
    const actuelle = estRemiseSuffisante(d.prix_promo, d.prix_normal);
    const nouvelle = nouvelleRegle(d.prix_promo, d.prix_normal, d.categorie);
    const e = {
      source, enseigne: cleEnseigne, titre: d.titre, categorie: d.categorie,
      prix_promo: Number(d.prix_promo), prix_normal: d.prix_normal == null ? null : Number(d.prix_normal),
      mesurable: actuelle.mesurable, pct: actuelle.pct,
      economie: actuelle.mesurable ? Number(d.prix_normal) - Number(d.prix_promo) : null,
      actuelle: actuelle.ok, nouvelle: nouvelle.ok, motifNouvelle: nouvelle.motif ?? null,
      motif: null, base: null, gonfle: false,
    };
    const v = validateDeal(d);
    if (!v.ok) e.motif = "validation";
    else if (exclusion.ecarter(d)) e.motif = "contenu_exclu";
    else if (estEpuise(raw, relevesParLien)) e.motif = "epuise";
    e.gonfle = Boolean(prixBarreGonfle({ prixNormal: d.prix_normal, cles: clesDe(raw) }, prixAilleurs));
    if (!e.motif && e.gonfle) e.motif = "prix_barre_gonfle";
    if (!e.motif && !enseignes.get(normaliser(d.enseigneRaw))) e.motif = "enseigne";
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

// --- Agrégats.
const vide = () => ({ promo: 0, retenusActuel: 0, retenusNouvelle: 0, ajouts: 0, ajoutsSous10: 0, rejetes: 0, base: 0, entrants: 0, retires: 0, suspectsSous10: 0 });
const parSource = {};
const parCategorie = {};
const ajouts = [];
const entrantsParEnseigne = {};
const dedup = new Map();
for (const e of elements) {
  const cibles = [(parSource[e.source] ??= vide()), (parCategorie[e.categorie ?? "(aucune)"] ??= vide())];
  const ajout = e.mesurable && e.nouvelle && !e.actuelle;
  const retire = e.mesurable && e.actuelle && !e.nouvelle;
  const sous10 = ajout && e.pct < 10;
  for (const c of cibles) {
    c.promo++;
    if (e.actuelle && !e.motif) c.retenusActuel++;
    if (e.nouvelle && !e.motif) c.retenusNouvelle++;
    if (retire && !e.motif) c.retires++;
    if (!ajout) continue;
    c.ajouts++;
    if (sous10) c.ajoutsSous10++;
    if (sous10 && e.gonfle) c.suspectsSous10++;
    if (e.motif) c.rejetes++;
  }
  if (!ajout) continue;
  ajouts.push(e);
  if (e.motif) continue;
  let statut = "entrant";
  if (e.base === "active" || e.base === "soumission") statut = "base";
  else {
    const vues = dedup.get(e.enseigne) ?? new Set();
    dedup.set(e.enseigne, vues);
    if (vues.has(e.empreinte)) statut = "base";
    vues.add(e.empreinte);
  }
  for (const c of cibles) c[statut === "base" ? "base" : "entrants"]++;
  if (statut === "entrant") {
    const t = (entrantsParEnseigne[e.enseigne] ??= { entrants: 0, parSource: {} });
    t.entrants++;
    t.parSource[e.source] = (t.parSource[e.source] ?? 0) + 1;
  }
}
let absorbes7 = 0, reportes = 0, runsMax = 0;
for (const t of Object.values(entrantsParEnseigne)) {
  absorbes7 += Math.min(t.entrants, PLAFOND_ENSEIGNE * RUNS_7J);
  t.reportes = Math.max(0, t.entrants - PLAFOND_ENSEIGNE);
  t.runs = Math.ceil(t.entrants / PLAFOND_ENSEIGNE);
  reportes += t.reportes;
  runsMax = Math.max(runsMax, t.runs);
}
const projete7j = Math.round(A0 + RUNS_7J * fluxJour - RUNS_7J * expirationsJour + absorbes7 + brouillonsDebloques);
const sous10 = ajouts.filter((e) => e.pct < 10);
const suspectsSous10 = sous10.filter((e) => e.gonfle).length;
const arrets = {
  A1: { attendu: `≤ ${SEUIL_A1} % des ajouts < 10 % avec prix barré suspect`, obtenu: pct(suspectsSous10, sous10.length), atteint: pct(suspectsSous10, sous10.length) > SEUIL_A1 },
  A2: { attendu: `publiés actifs projetés à 7 jours ≤ ${SEUIL_A2}`, obtenu: projete7j, atteint: projete7j > SEUIL_A2 },
};
const exemples = {};
for (const cat of CATEGORIES_BAISSE) {
  const alea = mulberry32(GRAINE);
  const pool = sous10.filter((e) => e.categorie === cat);
  const tires = [];
  while (tires.length < EXEMPLES && pool.length) {
    const e = pool.splice(Math.floor(alea() * pool.length), 1)[0];
    tires.push({ source: e.source, titre: e.titre, prix_promo: e.prix_promo, prix_normal: e.prix_normal, remise: Number(e.pct.toFixed(1)), economie: Number(e.economie.toFixed(2)), issue: e.motif ?? e.base });
  }
  exemples[cat] = tires;
}

const rapport = {
  debut: debut.toISOString(), fin: new Date().toISOString(), dossier, sources,
  capacite: { actifs, brouillonsImage, A0, expires14, expirationsJour, flux14, fluxJour, brouillonsRemise: brouillonsRemise.length, brouillonsDebloques, publiesActifs: publiesActifs.length, publiesHorsRegle },
  ecriture: { avant, apres, identique: JSON.stringify(avant) === JSON.stringify(apres) },
  totaux: {
    ajouts: ajouts.length, ajoutsSous10: sous10.length, suspectsSous10, rejetes: ajouts.filter((e) => e.motif).length,
    rejetesParMotif: ajouts.filter((e) => e.motif).reduce((m, e) => ((m[e.motif] = (m[e.motif] ?? 0) + 1), m), {}),
    entrants: Object.values(entrantsParEnseigne).reduce((n, t) => n + t.entrants, 0), reportes, runsMax, projete7j,
    medianeEconomieAjouts: mediane(ajouts.map((e) => e.economie)),
  },
  arrets,
  parSource, parCategorie, entrantsParEnseigne, exemples,
};
writeFileSync(new URL("./resultats.json", import.meta.url), JSON.stringify(rapport, null, 1));

const ligne = (n, c) => `| ${n} | ${c.promo} | ${c.ajouts} | ${c.ajoutsSous10} | ${c.suspectsSous10} | ${c.rejetes} | ${c.base} | ${c.entrants} | ${c.retires} |`;
console.log([
  "| Clé | Promo | Ajouts | dont < 10 % | suspects < 10 % | Rejetés | Déjà en base | Entrants | Retirés (> 80 %) |",
  "|---|---|---|---|---|---|---|---|---|",
  ...Object.entries(parSource).map(([n, c]) => ligne(n, c)),
  ...Object.entries(parCategorie).map(([n, c]) => ligne(n, c)),
  "",
  JSON.stringify({ totaux: rapport.totaux, capacite: { ...rapport.capacite, flux14: undefined }, arrets, ecriture: rapport.ecriture.identique }),
].join("\n"));
if (!rapport.ecriture.identique) {
  console.error("❌ Les compteurs de la base ont changé pendant la simulation.");
  process.exit(1);
}
