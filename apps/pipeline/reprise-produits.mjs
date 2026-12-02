// ============================================================
// FIDWASTAFID — Reprise des produits et de l'historique (lot SEO-5a, 02/12/2026)
// Usage : tsx reprise-produits.mjs [--ecrire]
//
// Aucune requête vers une enseigne : tout vient de la base.
//   1. chaque deal scrapé est rattaché à son produit (créé s'il manque) ;
//   2. chaque changement de prix tracé par le pipeline dans journal_audit
//      (details.champs.prixPromo) devient un relevé au jour de l'événement ;
//   3. chaque deal donne un relevé au jour de son dernier vu_le, à son prix actuel.
// Relevés `source_releve = 'reprise'`, mêmes règles de qualité qu'un run.
// Sans --ecrire : tout est fait dans une transaction annulée (comptes seulement).
// Idempotent : un second passage réécrit les mêmes lignes.
// ============================================================

import pg from "pg";
import { enregistrerReleves, lierDeals } from "./_lib/produits.mjs";
import { SOURCE_SQL } from "./_lib/publicationAuto.mjs";

const jourDe = (instant) => new Date(instant).toISOString().slice(0, 10);

/** Relevés de reprise d'une source, du plus ancien au plus récent. Pure. */
export function relevesReprise(deals, evenements) {
  const parPublicId = new Map(deals.map((d) => [d.public_id, d]));
  const releves = [];
  for (const e of evenements) {
    const d = parPublicId.get(e.public_id);
    if (!d) continue;
    releves.push({
      titre: d.titre,
      lien: d.lien,
      prix: e.prix,
      prixNormal: e.prix_normal ?? null,
      jour: jourDe(e.instant),
      releveLe: e.instant,
      origine: d.rayon,
      categorie: d.categorie,
      type: "journal",
    });
  }
  for (const d of deals) {
    const base = { titre: d.titre, lien: d.lien, origine: d.rayon, categorie: d.categorie };
    if (d.vu_le) {
      releves.push({ ...base, prix: d.prix, prixNormal: d.prix_normal, jour: jourDe(d.vu_le), releveLe: d.vu_le, type: "vu_le" });
    } else {
      releves.push({ ...base, prix: null, sansReleve: true, releveLe: d.created_at, type: "produit" });
    }
  }
  return releves.sort((a, b) => new Date(a.releveLe) - new Date(b.releveLe));
}

async function main() {
  const ecrire = process.argv.includes("--ecrire");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL manquante");
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
  });
  await client.connect();
  try {
    await client.query("begin");
    const { rows: deals } = await client.query(
      `select d.public_id, d.enseigne_id, (${SOURCE_SQL}) as source, d.lien, d.titre, d.rayon, d.categorie,
              d.prix_promo::float8 as prix, d.prix_normal::float8 as prix_normal, d.vu_le, d.created_at
         from deals d left join enseignes e on e.id = d.enseigne_id
        where d.submitter_id is null and d.enseigne_id is not null`
    );
    // Événements du pipeline seulement (acteur renseigné), jamais une saisie admin.
    const { rows: evenements } = await client.query(
      `select ja.cible_id as public_id, ja.created_at as instant,
              (ja.details -> 'champs' -> 'prixPromo' ->> 'apres') as prix,
              (ja.details -> 'champs' -> 'prixNormal' ->> 'apres') as prix_normal
         from journal_audit ja
        where ja.cible_type = 'deal' and ja.details -> 'champs' ? 'prixPromo' and ja.details ->> 'acteur' is not null`
    );
    const sources = new Map();
    for (const d of deals) {
      const s = sources.get(d.source) ?? { enseigneId: Number(d.enseigne_id), deals: [] };
      s.deals.push(d);
      sources.set(d.source, s);
    }
    const total = { deals: 0, produits: 0, lies: 0, journal: 0, vuLe: 0, ecrits: 0, rejetes: 0, suspects: 0, sansIdentite: 0 };
    for (const [source, { enseigneId, deals: lot }] of [...sources].sort()) {
      const releves = relevesReprise(lot, evenements);
      const { bilan, liens } = await enregistrerReleves(client, { source, enseigneId, releves, sourceReleve: "reprise" });
      const { lies } = await lierDeals(client, enseigneId, liens);
      const journal = releves.filter((r) => r.type === "journal").length;
      const vuLe = releves.filter((r) => r.type === "vu_le").length;
      console.log(
        `${source} : ${lot.length} deal(s), ${bilan.produits} produit(s), ${lies} deal(s) rattaché(s), ` +
          `relevés ${journal} (journal) + ${vuLe} (vu_le) → ${bilan.ecrits} écrit(s), ${bilan.rejetes} rejeté(s)` +
          `${Object.keys(bilan.motifs).length ? ` ${JSON.stringify(bilan.motifs)}` : ""}, ${bilan.suspects} suspect(s), ` +
          `${bilan.sansIdentite} sans identité.`
      );
      Object.assign(total, {
        deals: total.deals + lot.length,
        produits: total.produits + bilan.produits,
        lies: total.lies + lies,
        journal: total.journal + journal,
        vuLe: total.vuLe + vuLe,
        ecrits: total.ecrits + bilan.ecrits,
        rejetes: total.rejetes + bilan.rejetes,
        suspects: total.suspects + bilan.suspects,
        sansIdentite: total.sansIdentite + bilan.sansIdentite,
      });
    }
    console.log(`REPRISE_JSON=${JSON.stringify(total)}`);
    await client.query(ecrire ? "commit" : "rollback");
    console.log(ecrire ? "✅ Reprise écrite." : "↩️  À blanc : transaction annulée.");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

if (process.argv[1]?.endsWith("reprise-produits.mjs")) {
  main().catch((err) => {
    console.error("❌", err.message);
    process.exit(1);
  });
}
