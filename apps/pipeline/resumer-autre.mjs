// Dimanche (UTC) : origines absentes de categories-origine.mjs qui ont produit
// des « Autre » sur 7 jours, dans le résumé Discord du run (lot CLS-1).

import pg from "pg";
import { compterOrigines, messageOrigines } from "./_lib/categories-origine.mjs";
import { SOURCE_SQL } from "./_lib/publicationAuto.mjs";
import { noterResume } from "./_lib/resumeRun.mjs";

if (new Date().getUTCDay() !== 0) {
  console.log("Résumé des « Autre » : le dimanche seulement.");
  process.exit(0);
}
if (!process.env.DATABASE_URL) {
  console.error("Erreur : variable d'environnement DATABASE_URL manquante.");
  process.exit(1);
}
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
});
try {
  await client.connect();
  const { rows } = await client.query(
    `select (${SOURCE_SQL}) as source, d.rayon
       from deals d left join enseignes e on e.id = d.enseigne_id
      where d.categorie = 'Autre' and d.submitter_id is null and d.supprime_le is null
        and d.created_at > now() - interval '7 days'`
  );
  const message = messageOrigines(compterOrigines(rows));
  if (message) noterResume({ autre: message });
  else console.log(`${rows.length} « Autre » sur 7 jours, rien à signaler.`);
} catch (err) {
  console.error("❌ Échec :", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
