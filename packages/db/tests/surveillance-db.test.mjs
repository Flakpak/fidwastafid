// Surveillance de toutes les tâches planifiées (lot BACKUP-1, 47e amendement, migration 0049),
// sur une base de TEST migrée (CI : job integration ; local : docker, image de la CI).
// Refuse toute base distante.
//
// Tâches de test fws-test-* dans cron.job, inactives pour pg_cron (aucune exécution réelle),
// activées seulement le temps de chaque contrôle, et exécutions écrites à la main dans
// cron.job_run_details, en janvier 2020 : aucune interférence avec les vraies tâches.
import pg from "pg";

const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) {
  console.error("Base de test locale exigée (DATABASE_URL sur localhost).");
  process.exit(1);
}

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const client = new pg.Client({ connectionString: url });
await client.connect();
const un = async (sql, params = []) => (await client.query(sql, params)).rows[0];

const TACHES = {
  "fws-test-quotidien": "30 6 * * *",
  "fws-test-echec": "0 8 * * *",
  "fws-test-absent": "0 12 * * *",
  "fws-test-hebdo": "17 7 * * 1",
  "fws-test-mensuel": "17 2 1 * *",
  "fws-test-bloque": "0 21 * * *",
  "fws-test-inactif": "0 9 * * *",
};

async function nettoyer() {
  await client.query(`delete from cron.job_run_details where jobid in (select jobid from cron.job where jobname like 'fws-test-%')`);
  await client.query(`select cron.unschedule(jobname) from cron.job where jobname like 'fws-test-%'`);
}

/** Écarts pour un motif de tâches, à un instant donné. */
async function ecarts(maintenant, motif) {
  return (await un(`select http_prive.ecarts_taches($1::timestamptz, $2) as e`, [maintenant, motif])).e;
}

/** Exécution simulée. runid explicite : postgres n'a pas USAGE sur cron.runid_seq. */
async function execution(tache, debut, status, message = null) {
  await client.query(
    `insert into cron.job_run_details (jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time)
     select j.jobid, (select coalesce(max(runid), 0) + 1000000 from cron.job_run_details), 0, current_database(), current_user, j.command, $2, $3, $4::timestamptz,
            case when $2 in ('succeeded', 'failed') then $4::timestamptz + interval '1 second' end
       from cron.job j where j.jobname = $1`,
    [tache, status, message, debut],
  );
}

try {
  await nettoyer();
  for (const [nom, horaire] of Object.entries(TACHES)) {
    await client.query(`select cron.schedule($1, $2, 'select 1')`, [nom, horaire]);
  }
  // Inactives pour pg_cron : rien ne tourne réellement. Les contrôles ci-dessous lisent
  // cron.job.active : on active le temps de chaque appel, dans une transaction annulée.
  await client.query(`select cron.alter_job(jobid, active := false) from cron.job where jobname like 'fws-test-%'`);

  async function ecartsActifs(maintenant, motif) {
    await client.query("begin");
    try {
      await client.query(`select cron.alter_job(jobid, active := true) from cron.job where jobname like 'fws-test-%' and jobname <> 'fws-test-inactif'`);
      return await ecarts(maintenant, motif);
    } finally {
      await client.query("rollback");
    }
  }

  // Fenêtre : du mardi 14/01/2020 06:00 au mercredi 15/01/2020 05:45 UTC.
  const MERCREDI = "2020-01-15T06:00:00Z";
  await execution("fws-test-quotidien", "2020-01-14T06:30:01Z", "succeeded");
  await execution("fws-test-echec", "2020-01-14T08:00:00Z", "failed", "ERROR:  division by zero");
  await execution("fws-test-bloque", "2020-01-14T21:00:00Z", "running");

  console.log("Horaires cron");
  const corr = async (h, t) => (await un(`select http_prive.cron_correspond($1, $2::timestamp) as c`, [h, t])).c;
  check("« 0 8,12,17,21 * * * » à 12:00", await corr("0 8,12,17,21 * * *", "2020-01-14 12:00"));
  check("« */15 * * * * » à 10:45, pas à 10:50", (await corr("*/15 * * * *", "2020-01-14 10:45")) && !(await corr("*/15 * * * *", "2020-01-14 10:50")));
  check("« 17 7 * * 1 » le lundi seulement", (await corr("17 7 * * 1", "2020-01-13 07:17")) && !(await corr("17 7 * * 1", "2020-01-14 07:17")));
  check("« 0 0 * * 7 » le dimanche (7 = 0)", await corr("0 0 * * 7", "2020-01-12 00:00"));
  check("« 0 0 1 * 1 » : jour du mois OU lundi", (await corr("0 0 1 * 1", "2020-01-13 00:00")) && (await corr("0 0 1 * 1", "2020-01-01 00:00")));
  let leve = false;
  try { await corr("@daily", "2020-01-14 00:00"); } catch { leve = true; }
  check("horaire non reconnu : erreur, jamais « rien d'attendu »", leve);

  console.log("Tâches surveillées (mercredi 15/01/2020, 06:00)");
  const e = await ecartsActifs(MERCREDI, "fws-test-%");
  const avec = (tache, texte) => e.some((m) => m.startsWith(tache + " :") && m.includes(texte));
  check("tâche en échec détectée, avec son message", avec("fws-test-echec", "échec le 14/01 à 08:00 UTC (ERROR: division by zero)"));
  check("tâche attendue sans exécution détectée", avec("fws-test-absent", "aucune exécution le 14/01 à 12:00 UTC"));
  check("tâche bloquée détectée", avec("fws-test-bloque", "toujours « running » depuis le 14/01 à 21:00 UTC"));
  check("tâche réussie non signalée", !e.some((m) => m.startsWith("fws-test-quotidien")));
  check("hebdomadaire non signalée hors de son jour", !e.some((m) => m.startsWith("fws-test-hebdo")));
  check("mensuelle non signalée hors de son jour", !e.some((m) => m.startsWith("fws-test-mensuel")));
  check("tâche inactive non surveillée", !e.some((m) => m.startsWith("fws-test-inactif")));
  check("exactement 3 écarts", e.length === 3);

  console.log("Tâches hebdomadaire et mensuelle le jour venu");
  const mardi = await ecartsActifs("2020-01-14T06:00:00Z", "fws-test-hebdo");
  check("hebdomadaire absente le lundi signalée", mardi.length === 1 && mardi[0].includes("aucune exécution le 13/01 à 07:17 UTC"));
  const fevrier = await ecartsActifs("2020-02-01T06:00:00Z", "fws-test-mensuel");
  check("mensuelle absente le 1er signalée", fevrier.length === 1 && fevrier[0].includes("aucune exécution le 01/02 à 02:17 UTC"));
  await execution("fws-test-mensuel", "2020-02-01T02:17:00Z", "succeeded");
  check("mensuelle exécutée : rien", (await ecartsActifs("2020-02-01T06:00:00Z", "fws-test-mensuel")).length === 0);

  console.log("Tout va bien");
  check("aucun écart si la seule tâche a tourné", (await ecartsActifs(MERCREDI, "fws-test-quotidien")).length === 0);
  check("aucun message si aucun écart", (await un(`select cardinality(http_prive.message_controle('{}'::text[], '2020-01-15')) as n`)).n === 0);

  console.log("Message groupé");
  const msg = (await un(`select http_prive.message_controle($1::text[], '2020-01-15') as m`, [e])).m;
  check("un seul message pour 3 écarts", msg.length === 1);
  check("en-tête avec date et nombre", msg[0].startsWith("⚠️ fidwastafid — contrôle de 06:00 du 15/01/2020 : 3 écart(s)"));
  check("un écart par ligne", e.every((x) => msg[0].includes("• " + x)));
  const beaucoup = Array.from({ length: 60 }, (_, i) => `fws-x${i} : ${"y".repeat(60)}`);
  const decoupe = (await un(`select http_prive.message_controle($1::text[], '2020-01-15') as m`, [beaucoup])).m;
  check("découpé seulement au-delà de la limite Discord", decoupe.length > 1 && decoupe.every((m) => m.length <= 1900));

  console.log("Contrôle de 06:00");
  const job = await un(`select schedule, command from cron.job where jobname = 'fws-verifier-declenchements'`);
  check("fws-verifier-declenchements toujours à 06:00", job?.schedule === "0 6 * * *" && job.command.includes("verifier_declenchements"));
  // Base de test sans secret Vault : le contrôle doit lever, jamais se taire.
  let absent = false;
  try {
    await client.query("select public.verifier_declenchements()");
  } catch (err) {
    absent = /discord_alerte_webhook absent de Vault/.test(err.message);
  }
  check("webhook absent : erreur explicite", absent);
  const droits = await un(
    `select has_function_privilege('anon', 'public.verifier_declenchements()', 'execute') as anon,
            has_function_privilege('authenticated', 'public.verifier_declenchements()', 'execute') as auth`,
  );
  check("contrôle non exécutable par anon ni authenticated", !droits.anon && !droits.auth);
} finally {
  await nettoyer();
  await client.end();
}

console.log(echecs === 0 ? "\nTous les tests passent." : `\n${echecs} test(s) en échec.`);
process.exit(echecs === 0 ? 0 : 1);
