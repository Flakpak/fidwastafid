// Dimanche (UTC) : origines absentes de categories-origine.mjs qui ont produit
// des « Autre » sur 7 jours, dans le résumé Discord du run (lot CLS-1).

import pg from "pg";
import { compterOrigines, messageOrigines } from "./_lib/categories-origine.mjs";
import { lireAutres } from "@fidwastafid/ingestion/lib/lectures.mjs";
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
  const rows = await lireAutres(client);
  const message = messageOrigines(compterOrigines(rows));
  if (message) noterResume({ autre: message });
  else console.log(`${rows.length} « Autre » sur 7 jours, rien à signaler.`);
} catch (err) {
  console.error("❌ Échec :", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
