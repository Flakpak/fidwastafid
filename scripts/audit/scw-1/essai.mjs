// ============================================================
// FIDWASTAFID — SCW-1 : quatre robots.txt lus depuis Paris (Scaleway Serverless Jobs). Essai unique, JAMAIS FUSIONNÉ.
//
// La clé du robot reste ici, dans GitHub : seuls partent des en-têtes déjà signés, valables 300 s, passés à une seule
// exécution. Une tâche temporaire, sans nouvelle tentative ni planification, supprimée à la fin même après un échec.
// Rien n'est affiché des secrets, des signatures ni des identifiants.
// Usage (GitHub seulement) : tsx scripts/audit/scw-1/essai.mjs [nettoyer]
// ============================================================
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { arretCollecte } from "../../../apps/pipeline/robots.mjs";
import { USER_AGENT } from "../../../packages/robot/client.mjs";
import { creerSignataire, DUREE_MAX_S } from "../../../packages/robot/webBotAuth.mjs";

export const NOM = "fidwastafid-scw-1-essai";
export const PROGRAMME = readFileSync(new URL("./programme.cjs", import.meta.url), "utf8");
// node:22-alpine (Node 22 officiel), linux/amd64, relevé le 26/12/2026.
export const IMAGE = "docker.io/library/node:22-alpine@sha256:b68355f52e69a1401b0dfa53f8655f4fe906cf92729e6a5a4b25966de109c975";
export const TAILLE = { cpu_limit: 140, memory_limit: 256, local_storage_capacity: 1000 };
const FINIS = ["succeeded", "failed", "interrupted"];
const ATTENTE_MAX_MS = (DUREE_MAX_S + 130) * 1000; // au-delà : signature expirée et tâche à sa limite de 2 minutes

export const LECTURES = [
  { nom: "pays", lecture: "pays", depart: "https://fidwastafid.com/cdn-cgi/trace", hotes: ["fidwastafid.com"] },
  { nom: "marjane", lecture: "robots", depart: "https://www.marjane.ma/robots.txt", hotes: ["www.marjane.ma", "marjane.ma"] },
  { nom: "marjanemall", lecture: "robots", depart: "https://www.marjanemall.ma/robots.txt", hotes: ["www.marjanemall.ma", "marjanemall.ma"] },
  { nom: "duga", lecture: "robots", depart: "https://duga.ma/robots.txt", hotes: ["duga.ma", "www.duga.ma"] },
  { nom: "acima", lecture: "robots", depart: "https://www.acima.ma/robots.txt", hotes: ["www.acima.ma", "acima.ma"] },
];
export const SENS = {
  10: "pays France", 11: "autre pays", 12: "pays non lisible", 20: "200, vrai robots.txt", 21: "200, autre contenu",
  30: "redirection non prévue", 40: "403, page « région »", 41: "403, défi Cloudflare", 42: "403, autre page", 43: "429",
  44: "autre code 4xx", 50: "code 5xx", 60: "erreur réseau ou délai", 70: "signature expirée, rien envoyé",
};

/** Vrai entre 05:20 et 13:25 à Paris : aucune lecture ne démarre. */
export function horsHoraire(date = new Date()) {
  const [h, m] = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date).split(":").map(Number);
  const t = h * 60 + m;
  return t >= 5 * 60 + 20 && t < 13 * 60 + 25;
}
/** Texte sans identifiant : UUID et longues suites remplacés. */
export const masquer = (t) => String(t ?? "").replace(/[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/gi, "[id]").replace(/[A-Za-z0-9+/=_-]{32,}/g, "[…]").slice(0, 300);

export class ErreurScaleway extends Error {}

/** API Scaleway : lève avec le code et, pour un refus de droit, l'action et la ressource. Aucune répétition d'une écriture. */
export function creerApi({ cle, base = "https://api.scaleway.com/serverless-jobs/v1alpha2/regions/fr-par", envoi = fetch }) {
  return async (action, methode, chemin, corps) => {
    let res;
    try {
      res = await envoi(`${base}${chemin}`, { method: methode, headers: { "X-Auth-Token": cle, ...(corps ? { "Content-Type": "application/json" } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}), signal: AbortSignal.timeout(30_000) });
    } catch (err) {
      throw Object.assign(new ErreurScaleway(`${action} : Scaleway injoignable (${masquer(err?.cause?.code ?? err?.name)})`), { passager: true });
    }
    const texte = await res.text();
    if (res.ok) return texte ? JSON.parse(texte) : null;
    let d = {};
    try {
      d = JSON.parse(texte);
    } catch {
      /* corps illisible : le code suffit */
    }
    const droits = (d.details ?? []).map((x) => [x.action, x.resource, x.argument_name, x.reason, x.help_message].filter(Boolean).join(" ")).join(", ");
    throw Object.assign(new ErreurScaleway(`${action} : HTTP ${res.status} ${masquer([d.type, d.message, droits].filter(Boolean).join(" ; "))}`), { statut: res.status, passager: res.status >= 500 });
  };
}

const taches = async (api, projet) => ((await api("liste des tâches", "GET", `/job-definitions?project_id=${encodeURIComponent(projet)}&page_size=100`)).job_definitions ?? []).filter((t) => t.name === NOM);

/** Supprime la tâche d'essai (reconnue par son nom exact) et rend vrai si l'API confirme qu'il n'en reste aucune. */
export async function supprimer({ api, projet, dormir }) {
  for (let essai = 1; essai <= 3; essai++) {
    try {
      const restantes = await taches(api, projet);
      if (!restantes.length) return true;
      for (const t of restantes) await api("suppression de la tâche", "DELETE", `/job-definitions/${t.id}`);
    } catch (err) {
      console.error(`suppression, essai ${essai} : ${err.message}`);
    }
    await dormir(3000);
  }
  try {
    return (await taches(api, projet)).length === 0;
  } catch {
    return false;
  }
}

export async function essai({
  api, projet, cleRobot, lectures = LECTURES, arret = arretCollecte, maintenant = () => Date.now(),
  dormir = (ms) => new Promise((r) => setTimeout(r, ms)), signataire = creerSignataire(cleRobot, { duree: DUREE_MAX_S, maintenant }), reglages = {}, horaire = horsHoraire,
}) {
  const bilan = { lectures: [], arret: null, supprimee: null, dureeMs: 0 };
  const debut = maintenant();
  let run = null;

  const lancer = async (tache, l) => {
    // Signé juste avant le lancement, une signature par hôte admis ; la plus ancienne fixe l'expiration.
    const expire = Math.floor(maintenant() / 1000) + DUREE_MAX_S;
    const signes = Object.fromEntries(l.hotes.map((h) => [h, { "User-Agent": USER_AGENT, ...signataire.entetes(`${new URL(l.depart).protocol}//${h}/`) }]));
    const lance = maintenant();
    const rep = await api("lancement de la tâche", "POST", `/job-definitions/${tache.id}/start`, {
      environment_variables: { LECTURE: l.lecture, DEPART: l.depart, SIGNES: JSON.stringify(signes), EXPIRE: String(expire), ...reglages }, replicas: 1,
    });
    run = rep.job_runs[0];
    if (rep.job_runs.length !== 1) throw new ErreurScaleway("lancement : une seule exécution attendue");
    let pannes = 0;
    while (!FINIS.includes(run.state)) {
      if (maintenant() - lance > ATTENTE_MAX_MS) throw new ErreurScaleway(`exécution non terminée (état ${run.state})`);
      await dormir(2000);
      try {
        run = await api("lecture de l'exécution", "GET", `/job-runs/${run.id}`);
        pannes = 0;
      } catch (err) {
        if (!err.passager || ++pannes >= 3) throw err; // lecture seule : trois pannes de suite au plus
      }
    }
    const fini = run;
    run = null;
    const s = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 100) / 10 : null);
    const r = { nom: l.nom, etat: fini.state, code: fini.exit_code ?? null, sens: SENS[fini.exit_code] ?? "code non prévu", tentatives: fini.attempts ?? null,
      lancementDemarrageS: s(fini.created_at, fini.started_at), executionS: s(fini.started_at, fini.terminated_at), totalS: Math.round((maintenant() - lance) / 100) / 10 };
    bilan.lectures.push(r);
    console.log(JSON.stringify(r));
    if (!SENS[fini.exit_code]) throw new ErreurScaleway(`${l.nom} : état ${fini.state}, raison ${masquer(fini.reason)}, code ${fini.exit_code ?? "absent"}`);
    return fini.exit_code;
  };

  try {
    const motif = arret();
    if (motif) throw new Error(motif);
    if ((await taches(api, projet)).length) throw new ErreurScaleway("une tâche du même nom existe déjà");
    const tache = await api("création de la tâche", "POST", "/job-definitions", {
      name: NOM, project_id: projet, image_uri: IMAGE, ...TAILLE, startup_command: ["node"], args: ["-e", PROGRAMME],
      environment_variables: {}, description: "Essai temporaire", job_timeout: "120s", retry_policy: { max_retries: 0 },
    });
    if (tache.retry_policy?.max_retries) throw new ErreurScaleway("nouvelles tentatives non nulles");
    if (tache.cron_schedule) throw new ErreurScaleway("planification inattendue");
    for (const l of lectures) {
      if (horaire(new Date(maintenant()))) throw new Error("hors des heures permises");
      let code = await lancer(tache, l);
      if (code === 70) code = await lancer(tache, l); // rien n'était parti : un seul nouveau lancement
      if (l.lecture === "pays" && code !== 10) {
        bilan.arret = `pays : ${SENS[code]}, aucune enseigne lue`;
        break;
      }
    }
  } catch (err) {
    bilan.arret = err instanceof ErreurScaleway ? err.message : masquer(err.message);
    if (run?.id) await api("arrêt de l'exécution", "POST", `/job-runs/${run.id}/stop`, {}).catch((e) => console.error(e.message));
  } finally {
    bilan.supprimee = await supprimer({ api, projet, dormir });
  }
  bilan.dureeMs = maintenant() - debut;
  return bilan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SCW_SECRET_KEY: cle, SCW_DEFAULT_PROJECT_ID: projet, WEB_BOT_AUTH_PRIVATE_KEY: cleRobot } = process.env;
  if (!cle || !projet) throw new Error("secrets Scaleway absents");
  const api = creerApi({ cle });
  if (process.argv[2] === "nettoyer") {
    const ok = await supprimer({ api, projet, dormir: (ms) => new Promise((r) => setTimeout(r, ms)) });
    console.log(`tâche supprimée : ${ok ? "oui" : "NON"}`);
    process.exit(ok ? 0 : 1);
  }
  const b = await essai({ api, projet, cleRobot });
  console.log(JSON.stringify(b, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, "```json\n" + JSON.stringify(b, null, 1) + "\n```\n");
  process.exit(b.supprimee && !b.arret ? 0 : 1);
}
