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
const ATTENTE_NEUTRE_MS = 240_000;
const IMAGE_ETIQUETTE = "docker.io/library/node:22-alpine";
const GRANDE = { ...TAILLE, cpu_limit: 1000, memory_limit: 2048 };
const SORTIE_10 = { startup_command: ["node"], args: ["-e", "process.exit(10)"], attendu: 10 };

/** Tâches neutres : aucune adresse contactée, aucune signature, aucune variable. Dans l'ordre, un lancement chacune. */
export const NEUTRES = [
  { nom: "A", image: IMAGE, taille: TAILLE, ...SORTIE_10 },
  { nom: "B", image: IMAGE_ETIQUETTE, taille: TAILLE, ...SORTIE_10 },
  { nom: "C", image: IMAGE_ETIQUETTE, taille: GRANDE, ...SORTIE_10 },
  { nom: "D", image: "docker.io/alpine:latest", taille: GRANDE, startup_command: ["ls"], args: [], attendu: 0 },
];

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
export const masquer = (t) => String(t ?? "").replace(/[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/gi, "[id]").replace(/[A-Za-z0-9+/=_-]{32,}/g, "[…]").slice(0, 600);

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

export const taches = async (api, projet) => ((await api("liste des tâches", "GET", `/job-definitions?project_id=${encodeURIComponent(projet)}&page_size=100`)).job_definitions ?? []).filter((t) => t.name === NOM);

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

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const secondes = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 100) / 10 : null);

/** Ce qui est affiché d'une exécution : jamais ses variables, ni un identifiant. */
export const releve = (run, lance) => ({
  lanceA: new Date(lance).toISOString(), etat: run.state ?? null, raison: run.reason ? masquer(run.reason) : null, message: run.error_message ? masquer(run.error_message) : null,
  code: run.exit_code ?? null, tentatives: run.attempts ?? null, demarreeA: run.started_at ?? null, termineeA: run.terminated_at ?? null,
  lancementDemarrageS: secondes(run.created_at, run.started_at), executionS: secondes(run.started_at, run.terminated_at),
});

export const creer = async (api, projet, { image, taille, startup_command, args }) => {
  const tache = await api("création de la tâche", "POST", "/job-definitions", {
    name: NOM, project_id: projet, image_uri: image, ...taille, startup_command, args, description: "Essai temporaire", job_timeout: "120s", retry_policy: { max_retries: 0 },
  });
  if (tache.retry_policy?.max_retries) throw new ErreurScaleway("nouvelles tentatives non nulles");
  if (tache.cron_schedule) throw new ErreurScaleway("planification inattendue");
  return tache;
};

/** Un lancement, suivi jusqu'à sa fin. Trop long ou illisible : exécution arrêtée, `bloquee` vrai, dernier état connu rendu. */
export async function lancerTache({ api, tache, variables, maintenant, dormir, maxMs }) {
  const lance = maintenant();
  const rep = await api("lancement de la tâche", "POST", `/job-definitions/${tache.id}/start`, { ...(variables ? { environment_variables: variables } : {}), replicas: 1 });
  let run = rep.job_runs[0];
  let bloquee = null;
  let pannes = 0;
  while (!FINIS.includes(run.state) && !bloquee) {
    if (maintenant() - lance > maxMs) bloquee = "exécution non terminée";
    else {
      await dormir(2000);
      try {
        run = await api("lecture de l'exécution", "GET", `/job-runs/${run.id}`);
        pannes = 0;
      } catch (err) {
        if (!err.passager || ++pannes >= 3) bloquee = err.message; // lecture seule : trois pannes de suite au plus
      }
    }
  }
  if (bloquee) await api("arrêt de l'exécution", "POST", `/job-runs/${run.id}/stop`, {}).catch((e) => console.error(e.message));
  return { run, lance, bloquee };
}

/** Tâches neutres, l'une après l'autre, chacune supprimée avant la suivante. Rend le réglage Node retenu, ou null. */
export async function neutres({ api, projet, reglages = NEUTRES, arret = arretCollecte, maintenant = () => Date.now(), dormir = pause, horaire = horsHoraire }) {
  const bilan = { neutres: [], retenu: null, arret: null, supprimee: null };
  try {
    const motif = arret();
    if (motif) throw new Error(motif);
    if ((await taches(api, projet)).length) throw new ErreurScaleway("une tâche du même nom existe déjà");
    for (const g of reglages) {
      if (horaire(new Date(maintenant()))) throw new Error("hors des heures permises");
      const r = { nom: g.nom, image: g.image.replace(/@sha256:.*/, "@empreinte"), cpu: g.taille.cpu_limit, memoire: g.taille.memory_limit, reussi: false };
      bilan.neutres.push(r);
      try {
        const tache = await creer(api, projet, g);
        const { run, lance, bloquee } = await lancerTache({ api, tache, maintenant, dormir, maxMs: ATTENTE_NEUTRE_MS });
        Object.assign(r, releve(run, lance), bloquee ? { bloquee } : {}, { champsImage: Object.keys(run).filter((k) => /image|digest/i.test(k)) });
        r.reussi = !bloquee && run.exit_code === g.attendu;
      } catch (err) {
        r.erreur = err instanceof ErreurScaleway ? err.message : masquer(err.message);
        // Seul un réglage refusé (400) laisse essayer le suivant ; droits, quota ou panne : arrêt.
        if (err.statut !== 400) throw err;
      } finally {
        console.log(JSON.stringify(r));
        bilan.supprimee = await supprimer({ api, projet, dormir });
      }
      if (!bilan.supprimee) throw new ErreurScaleway("tâche neutre non supprimée");
      if (r.reussi) {
        if (g.attendu === 10) bilan.retenu = g;
        else bilan.arret = "seule la tâche D (alpine, ls) réussit";
        break;
      }
    }
    if (!bilan.retenu && !bilan.arret) bilan.arret = "aucune tâche neutre ne réussit";
  } catch (err) {
    bilan.arret = err instanceof ErreurScaleway ? err.message : masquer(err.message);
  }
  return bilan;
}

export async function essai({
  api, projet, cleRobot, lectures = LECTURES, arret = arretCollecte, maintenant = () => Date.now(), dormir = pause,
  signataire = creerSignataire(cleRobot, { duree: DUREE_MAX_S, maintenant }), reglages = {}, horaire = horsHoraire, reglage = NEUTRES[0],
}) {
  const bilan = { lectures: [], arret: null, supprimee: null, dureeMs: 0 };
  const debut = maintenant();

  const lancer = async (tache, l) => {
    // Signé juste avant le lancement, une signature par hôte admis ; la plus ancienne fixe l'expiration.
    const expire = Math.floor(maintenant() / 1000) + DUREE_MAX_S;
    const signes = Object.fromEntries(l.hotes.map((h) => [h, { "User-Agent": USER_AGENT, ...signataire.entetes(`${new URL(l.depart).protocol}//${h}/`) }]));
    const variables = { LECTURE: l.lecture, DEPART: l.depart, SIGNES: JSON.stringify(signes), EXPIRE: String(expire), ...reglages };
    const { run, lance, bloquee } = await lancerTache({ api, tache, variables, maintenant, dormir, maxMs: ATTENTE_MAX_MS });
    const r = { nom: l.nom, ...releve(run, lance), sens: SENS[run.exit_code] ?? "aucun code prévu" };
    bilan.lectures.push(r);
    console.log(JSON.stringify(r));
    if (bloquee || !SENS[run.exit_code]) throw new ErreurScaleway(`${l.nom} : ${bloquee ?? "exécution sans code prévu"} (état ${r.etat}, raison ${r.raison}, message ${r.message}, code ${r.code})`);
    return run.exit_code;
  };

  try {
    const motif = arret();
    if (motif) throw new Error(motif);
    if ((await taches(api, projet)).length) throw new ErreurScaleway("une tâche du même nom existe déjà");
    const tache = await creer(api, projet, { ...reglage, startup_command: ["node"], args: ["-e", PROGRAMME] });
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
  // Tâches neutres d'abord ; les cinq lectures seulement avec un réglage qui a rendu le code 10.
  const { retenu, ...n } = await neutres({ api, projet });
  const l = retenu ? await essai({ api, projet, cleRobot, reglage: retenu }) : null;
  const b = { ...n, retenu: retenu?.nom ?? null, lectures: l?.lectures ?? [], arret: l ? l.arret : n.arret, supprimee: l ? l.supprimee : n.supprimee };
  console.log(JSON.stringify(b, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, "```json\n" + JSON.stringify(b, null, 1) + "\n```\n");
  process.exit(b.supprimee && !b.arret ? 0 : 1);
}
