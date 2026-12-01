// ============================================================
// FIDWASTAFID — Reclassement des brouillons « Autre » existants (lot CLS-1)
// Usage : node reclasser-autre.mjs [--dry-run]
//
// Leur origine n'a pas été enregistrée : elle est relue chez l'enseigne (client
// unique). Puis publication automatique : les éligibles sont programmés dans les
// prochaines vagues. Tout ou rien : une transaction ; --dry-run l'annule.
// ============================================================

import * as cheerio from "cheerio";
import pg from "pg";
import { mapCategorie } from "./_lib/categoriser.mjs";
import { SEPARATEUR_ORIGINES } from "./_lib/categories-origine.mjs";
import { apiCarrefour, slugCarrefour } from "./_lib/lienCarrefour.mjs";
import { appliquerPublicationAuto, SOURCE_SQL } from "./_lib/publicationAuto.mjs";
import { reclasser } from "./_lib/reclasser.mjs";
import { requeter } from "./robots.mjs";

const aBlanc = process.argv.includes("--dry-run");
const pause = (ms) => new Promise((f) => setTimeout(f, ms));

const LECTEURS = {
  carrefour: async (lien) => {
    const res = await requeter(apiCarrefour(slugCarrefour(lien)));
    const p = JSON.parse(await res.text());
    return [p.category?.name, p.primaryCategory];
  },
  aswakassalam: async (lien) => {
    const slug = lien.split("/").filter(Boolean).pop();
    const res = await requeter(`https://aswakassalam.com/wp-json/wc/store/v1/products?slug=${slug}`);
    return (JSON.parse(await res.text())[0]?.categories ?? []).map((c) => c.name);
  },
  "bringo-casablanca": async (lien) => {
    const $ = cheerio.load(await (await requeter(lien)).text());
    return [...$(".bringo-breadcrumb a[href*='/store/']")].map((a) => $(a).text().trim());
  },
};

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
    `select d.id, d.public_id, d.titre, d.lien, (${SOURCE_SQL}) as source
       from deals d left join enseignes e on e.id = d.enseigne_id
      where d.categorie = 'Autre' and d.statut = 'auto_draft' and d.supprime_le is null and d.submitter_id is null
      order by d.id`
  );
  // Lectures réseau avant la transaction.
  for (const d of rows) {
    d.origines = [];
    if (LECTEURS[d.source] && d.lien) {
      try {
        d.origines = (await LECTEURS[d.source](d.lien)).filter(Boolean);
      } catch (err) {
        console.log(`::warning::${d.public_id} : origine illisible (${err.message})`);
      }
      await pause(1500);
    }
    d.rayon = d.origines.join(SEPARATEUR_ORIGINES) || null;
    d.categorie = mapCategorie("", d.titre, d.rayon ?? "", { source: d.source, origines: d.origines });
  }

  await client.query("begin");
  let reclasses = 0;
  for (const d of rows) {
    if (d.categorie !== "Autre" && (await reclasser(client, d))) reclasses++;
    console.log(`   ${d.categorie.padEnd(22)} ${d.source.padEnd(18)} ${d.titre} | ${d.rayon ?? "(sans origine)"} | ${d.lien}`);
  }
  const ids = new Set(rows.map((d) => d.public_id));
  const decisions = await appliquerPublicationAuto(client);
  const programmes = decisions.filter((d) => d.programme);
  const vagues = {};
  for (const d of programmes) vagues[d.vague] = (vagues[d.vague] ?? 0) + 1;
  console.log(`✅ ${reclasses} reclassé(s) sur ${rows.length}, ${programmes.length} programmé(s) ${JSON.stringify(vagues)}.`);
  for (const d of decisions.filter((x) => !x.programme)) console.log(`   non programmé ${d.publicId} : ${d.motifs.join(", ")}`);
  const etrangers = programmes.filter((d) => !ids.has(d.publicId));
  if (etrangers.length > 0) throw new Error(`${etrangers.length} deal(s) hors périmètre seraient programmés`);
  await client.query(aBlanc ? "rollback" : "commit");
  console.log(aBlanc ? "À blanc : annulé." : "Écrit.");
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("❌ Échec :", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
