// ============================================================
// FIDWASTAFID — Bilans des jobs de collecte, lus par le message de fin de collecte (lot SRC-8)
//
// Trois jobs collectent en même temps. Chacun dépose un bilan (.github/scripts/preparer-bilan.mjs) ; le job
// « message-fin » les reçoit tous et envoie le message unique. Un bilan absent ou abîmé n'arrête rien : il est dit.
// ============================================================
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { JOB_PRINCIPAL, JOBS_COLLECTE, JOBS_RATTRAPAGE } from "./messageFinRun.mjs";
import { lignesPhotosNonLues, photosHorsPublication } from "./photosNonLues.mjs";
import { FICHIER_MACHINE, lireMachineDuJob, lireMuettes, lireResultats } from "./rattrapage.mjs";
import { lireAlertes, lireResume } from "./resumeRun.mjs";
import { lireIncidents } from "../robots.mjs";

/**
 * Bilan d'un job, depuis le dossier où ses fichiers ont été déposés.
 * `resultat` : needs.<job>.result (success, failure, cancelled, skipped), ou null s'il n'est pas connu.
 */
export function lireBilan(job, dossier, resultat = null) {
  const vide = { job, resultat, lisible: false, etapes: {}, incidents: [], alertes: [], resume: {}, photos: [], machine: null, muettes: [], rattrapage: {} };
  // Un job jamais lancé n'a pas de bilan : ce n'est pas un état illisible.
  if (resultat === "skipped") return { ...vide, lisible: true };
  try {
    const fichier = join(dossier, "etapes.json");
    if (!existsSync(fichier)) return { ...vide, motif: "bilan absent" };
    const photos = lignesPhotosNonLues(dossier);
    return {
      job,
      resultat,
      lisible: true,
      etapes: JSON.parse(readFileSync(fichier, "utf8")),
      incidents: lireIncidents(dossier),
      alertes: lireAlertes(dossier),
      resume: lireResume(dossier),
      // La publication ne compte que ce qui était déposé avant elle : les photos des jobs à part ont leur propre ligne.
      photos: job === JOB_PRINCIPAL ? photos : photosHorsPublication(dossier),
      // RATTRAPAGE-1 : machine du job, sources muettes mises de côté, résultats d'un job de rattrapage.
      machine: existsSync(join(dossier, FICHIER_MACHINE)) ? lireMachineDuJob(dossier) : null,
      muettes: lireMuettes(dossier),
      rattrapage: lireResultats(dossier),
    };
  } catch (err) {
    return { ...vide, motif: `bilan abîmé : ${String(err.message).slice(0, 80)}` };
  }
}

/** Bilans des trois jobs : un sous-dossier par job dans `racine`. */
export const lireBilans = (racine, resultats = {}) => JOBS_COLLECTE.map((job) => lireBilan(job, join(racine, job), resultats[job] || null));

/** Bilans des jobs de rattrapage (77ᵉ amendement) qui ont tourné ; non lancé est leur état normal. */
export const lireBilansRattrapage = (racine, resultats = {}) =>
  JOBS_RATTRAPAGE.filter((job) => !["", "skipped", undefined].includes(resultats[job])).map((job) => lireBilan(job, join(racine, job), resultats[job]));

/** « Machines : pipeline AWS us-west-2, skechers Azure eastus2 », ou null. */
export function ligneMachines(bilans) {
  const lues = bilans.filter((b) => b.machine);
  return lues.length ? `Machines : ${lues.map((b) => `${b.job} ${b.machine.fournisseur} ${b.machine.region}`).join(", ")}` : null;
}

/** Une ligne par job dont l'état n'a pas pu être lu. */
export const lignesIllisibles = (bilans) =>
  bilans.filter((b) => !b.lisible).map((b) => `⚠️ état du job ${b.job} illisible (${b.motif}) : ses refus de sites et ses photos ne sont pas dans ce message`);

/** Jobs qui n'ont pas abouti. `nommees` : jobs dont une étape en échec est déjà citée. */
export function jobsEnEchec(bilans, nommees = []) {
  return bilans.flatMap(({ job, resultat }) => {
    if (resultat === "cancelled") return [`job ${job} annulé ou coupé avant la fin`];
    if (resultat === "skipped") return [`job ${job} non exécuté`];
    if (resultat === "failure" && !nommees.includes(job)) return [`job ${job} en échec`];
    return [];
  });
}
