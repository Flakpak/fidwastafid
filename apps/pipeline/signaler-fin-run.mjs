// ============================================================
// FIDWASTAFID — Message Discord unique de fin de run (lot CONF-1, 50ᵉ amendement)
// Remplace signaler-robots.mjs et signaler-run.mjs dans le workflow : un seul
// message, toujours envoyé (« run complet / partiel / échoué »), construit par
// _lib/messageFinRun.mjs. Code 1 si l'envoi échoue.
//
// Entrées : BILANS_DOSSIER (un sous-dossier par job de collecte) et RESULTATS_JSON ({ job: résultat }), RUN_ID et
// RUN_URL, SOURCES_ATTENDUES, DISCORD_ALERTE_WEBHOOK. Envoyé par le job « message-fin », après les trois collectes (SRC-8).
// Sans BILANS_DOSSIER (essais de parité, tout dans un seul dossier) : RUNNER_TEMP et STEPS_JSON.
// Bilan d'un job absent ou abîmé : le message part quand même et le dit.
// Base illisible : le message part quand même, avec la mention de l'erreur.
// ============================================================

import { lireBilanRun } from "@fidwastafid/ingestion/lib/lectures.mjs";
import { lignesIllisibles, ligneMachines, lireBilans, lireBilansRattrapage, jobsEnEchec } from "./_lib/bilansJobs.mjs";
import { analyserIncidents, etapesAvalEnEchec, evaluerSources, JOB_PRINCIPAL, lireSourcesAttendues, messageFinRun, separerEditions } from "./_lib/messageFinRun.mjs";
import { ligneAnomalie } from "./_lib/plafondInsertion.mjs";
import { bilanRattrapage, incidentsDe } from "./_lib/rattrapage.mjs";
import { lignesPhotosNonLues } from "./_lib/photosNonLues.mjs";
import { lireAlertes, lireResume } from "./_lib/resumeRun.mjs";
import { envoyerAlerte } from "./_lib/verifierDisparus.mjs";
import { lireIncidents } from "./robots.mjs";
import { creerAcces, ErreurConfiguration } from "./_lib/acces.mjs";
import { lireBilanRun as lireBilanApi } from "./_lib/collecteApi.mjs";

const { BILANS_DOSSIER, RESULTATS_JSON, RUNNER_TEMP, RUN_ID, RUN_URL, DISCORD_ALERTE_WEBHOOK, DATABASE_URL, SOURCES_ATTENDUES, STEPS_JSON } = process.env;
if (!BILANS_DOSSIER && !RUNNER_TEMP) {
  console.error("Erreur : BILANS_DOSSIER et RUNNER_TEMP absents, incidents illisibles.");
  process.exit(1);
}

const attendues = lireSourcesAttendues(SOURCES_ATTENDUES);
const notes = [];

// Le message de fin de run part toujours : une configuration d'accès invalide est signalée dedans, pas par un arrêt.
let acces = null;
try {
  acces = creerAcces();
} catch (err) {
  if (!(err instanceof ErreurConfiguration)) throw err;
  notes.push(`⚠️ accès aux données : ${err.message}`);
}

let bilans;
let relectures = [];
if (BILANS_DOSSIER) {
  const resultats = JSON.parse(RESULTATS_JSON || "{}");
  bilans = lireBilans(BILANS_DOSSIER, resultats);
  relectures = lireBilansRattrapage(BILANS_DOSSIER, resultats);
} else {
  let etapes = {};
  try {
    etapes = STEPS_JSON ? JSON.parse(STEPS_JSON) : {};
  } catch (err) {
    notes.push(`⚠️ résultats des étapes illisibles : ${err.message}`);
  }
  bilans = [{ job: JOB_PRINCIPAL, resultat: null, lisible: true, etapes, incidents: lireIncidents(RUNNER_TEMP), alertes: lireAlertes(RUNNER_TEMP), resume: lireResume(RUNNER_TEMP), photos: lignesPhotosNonLues(RUNNER_TEMP) }];
}
// Noms d'étapes distincts d'un job à l'autre, sauf le contrôle de la clé : lui est jugé job par job.
const etapes = Object.assign({}, ...bilans.map((b) => b.etapes));
const tous = [...bilans, ...relectures];
const aval = tous.flatMap((b) => etapesAvalEnEchec(b.etapes).map((libelle) => ({ job: b.job, libelle: b.job === JOB_PRINCIPAL ? libelle : `${libelle} (${b.job})` })));

if (etapes.sources_retirees?.outcome === "failure") notes.push("⚠️ contrôle quotidien des sources retirées en échec (voir le journal du run)");

let lignes = [];
if (!acces) {
  // configuration invalide : déjà signalée ci-dessus
} else if (acces.mode === "api" ? !RUN_ID : !DATABASE_URL || !RUN_ID) {
  notes.push(acces.mode === "api" ? "⚠️ pipeline_runs non lu : RUN_ID absent." : "⚠️ pipeline_runs non lu : DATABASE_URL ou RUN_ID absent.");
} else if (acces.mode === "api") {
  try {
    lignes = await lireBilanApi(acces.api(), Number(RUN_ID));
  } catch (err) {
    notes.push(`⚠️ pipeline_runs illisible : ${err.message}`);
  }
} else {
  let client = null;
  try {
    client = await acces.ouvrirBase();
    lignes = await lireBilanRun(client, RUN_ID);
  } catch (err) {
    notes.push(`⚠️ pipeline_runs illisible : ${err.message}`);
  } finally {
    await client?.end().catch(() => {});
  }
}

// Amendement 56 : alerte d'anomalie, sans arrêt (total des insertions de toutes les sources du run).
const anomalie = ligneAnomalie(lignes.reduce((n, l) => n + (Number(l.inseres) || 0), 0));
if (anomalie) notes.push(anomalie);

// Rattrapage (77ᵉ amendement) : une source relue avec succès n'est plus un domaine injoignable du jour.
const rattrapage = bilanRattrapage({ muettes: bilans.flatMap((b) => b.muettes ?? []), resultats: Object.assign({}, ...relectures.map((b) => b.rattrapage)) });
const effaces = new Set([...rattrapage].filter(([, r]) => r.rattrapee).flatMap(([s]) => incidentsDe(s, bilans.flatMap((b) => b.incidents)).filter((i) => i.type === "injoignable")));
const incidents = analyserIncidents(tous.flatMap((b) => b.incidents).filter((i) => !effaces.has(i)));
const sources = evaluerSources({ attendues, lignes, etapes, incidents, bilans, rattrapage });
const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
const resumes = tous.map((b) => separerEditions(b.resume));
const editions = resumes.flatMap((r) => r.editions);
const reste = resumes.flatMap((r) => r.reste);
const message = messageFinRun({
  jour,
  run: RUN_URL,
  sources,
  incidents,
  aval: aval.map((a) => a.libelle),
  jobs: jobsEnEchec(tous, aval.map((a) => a.job)),
  alertes: [...lignesIllisibles(tous), ...tous.flatMap((b) => b.alertes)],
  photos: tous.flatMap((b) => b.photos),
  resume: [...notes, ...reste, ligneMachines(tous)].filter(Boolean),
  mode: acces?.mode ?? "configuration invalide",
});
for (const texte of [message, ...editions]) {
  console.log(texte);
  try {
    await envoyerAlerte(texte, DISCORD_ALERTE_WEBHOOK);
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exitCode = 1;
  }
}
