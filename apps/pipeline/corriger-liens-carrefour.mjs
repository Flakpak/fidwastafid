// ============================================================
// FIDWASTAFID — Correction des liens carrefour.ma en base (01/12/2026)
// Usage : node corriger-liens-carrefour.mjs [--dry-run]
//
// Publiés, programmés et brouillons à l'ancien format. Chaque page corrigée est
// ouverte (client unique, 1 requête/s au plus). Son HTML ne contient pas le
// produit : le titre comparé est celui de l'API que la page elle-même affiche.
// Le lien corrigé est écrit dans tous les cas ; une réponse douteuse est comptée
// et laissée à SEO-2f. Une transaction, une trace journal_audit par deal.
// ============================================================

import pg from "pg";
import { decoderEntitesHtml } from "./entites-html.mjs";
import { apiCarrefour, estAncienLien, lienCarrefour, slugCarrefour } from "./_lib/lienCarrefour.mjs";
import { UTILISATEUR_SYSTEME_ID } from "./_lib/utilisateurSysteme.mjs";
import { requeter } from "./robots.mjs";

const aBlanc = process.argv.includes("--dry-run");
const pause = () => new Promise((f) => setTimeout(f, 1000));
const titre = (t) => decoderEntitesHtml(t ?? "").trim().replace(/\s+/g, " ").toLowerCase();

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
    `select id, public_id, titre, lien, statut from deals
      where statut in ('publie', 'programme', 'auto_draft') and supprime_le is null
        and lien ~* '^https://(www\\.)?carrefour\\.ma/produits/' order by statut, id`
  );
  const deals = rows.filter((d) => estAncienLien(d.lien));
  for (const d of deals) {
    const slug = slugCarrefour(d.lien);
    d.nouveau = lienCarrefour(slug);
    try {
      const page = await requeter(d.nouveau);
      await page.body?.cancel();
      d.codePage = page.status;
      await pause();
      const api = await requeter(apiCarrefour(slug));
      d.codeApi = api.status;
      d.titreApi = api.status === 200 ? (JSON.parse(await api.text()).name ?? null) : null;
    } catch (err) {
      d.erreur = err.message;
    }
    d.conforme = d.codePage === 200 && d.codeApi === 200 && titre(d.titreApi) === titre(d.titre);
    await pause();
  }

  await client.query("begin");
  let ecrits = 0;
  for (const d of deals) {
    const { rowCount } = await client.query(
      `with maj as (
         update deals set lien = $2, updated_at = now()
          where id = $1 and lien = $3 and statut in ('publie', 'programme', 'auto_draft') and supprime_le is null
         returning public_id
       )
       insert into journal_audit (admin_id, action, cible_type, cible_id, details)
       select $4::uuid, 'update_deal', 'deal', public_id, $5::jsonb from maj`,
      [
        d.id,
        d.nouveau,
        d.lien,
        UTILISATEUR_SYSTEME_ID,
        JSON.stringify({
          champs: { lien: { avant: d.lien, apres: d.nouveau } },
          acteur: "correctif-liens-carrefour",
          codePage: d.codePage ?? null,
          codeApi: d.codeApi ?? null,
          titreCompare: d.titreApi ?? null,
          conforme: d.conforme,
        }),
      ]
    );
    ecrits += rowCount;
    console.log(`${d.public_id} ${d.statut} | ${d.lien} → ${d.nouveau} | page ${d.codePage ?? d.erreur}, API ${d.codeApi ?? "-"} | ${d.titreApi ?? "-"} | ${d.conforme ? "conforme" : "LAISSÉ À SEO-2F"}`);
  }
  console.log(`${ecrits} corrigé(s) sur ${deals.length} ; ${deals.filter((d) => !d.conforme).length} laissé(s) à SEO-2f.`);
  if (ecrits !== deals.length) throw new Error("un deal a changé pendant la correction");
  await client.query(aBlanc ? "rollback" : "commit");
  console.log(aBlanc ? "À blanc : annulé." : "Écrit.");
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("❌ Échec :", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
