/**
 * Rejette le contenu exclu (lot EV-1a) : alcool et porc.
 * Usage : tsx src/rejeterContenuExclu.ts <statuts,séparés> [--ecrire]
 * Sans --ecrire : liste seulement. Une fiche fusionnée perd sa fusion : la base
 * n'en admet que sur une fiche expirée. Une transaction, une trace journal_audit par deal.
 */
import { contenuExclu, MOTIF_CONTENU_EXCLU, termeExclu, VERSION_CONTENU_EXCLU } from "@fidwastafid/schemas";
import { closePool, query, withTransaction } from "./client.js";

const STATUTS_PERMIS = ["publie", "programme", "auto_draft", "expire"];
const SYSTEME = "00000000-0000-0000-0000-000000000001";

async function main() {
  const statuts = (process.argv[2] ?? "").split(",").filter(Boolean);
  const ecrire = process.argv.includes("--ecrire");
  if (statuts.length === 0 || statuts.some((s) => !STATUTS_PERMIS.includes(s))) {
    throw new Error(`statuts attendus parmi ${STATUTS_PERMIS.join(", ")}`);
  }
  const deals = await query<{
    id: string; public_id: string; titre: string; rayon: string | null; categorie: string; statut: string; enseigne: string | null;
  }>(
    `select d.id, d.public_id, d.titre, d.rayon, d.categorie, d.statut, e.slug as enseigne
       from deals d left join enseignes e on e.id = d.enseigne_id
      where d.statut = any($1::text[]) order by d.statut, d.titre`,
    [statuts]
  );
  const exclus = deals.filter((d) => contenuExclu(d.titre, d.rayon, d.categorie));
  for (const d of exclus) {
    console.log([d.public_id, d.titre, d.enseigne ?? "-", d.statut, termeExclu(d.titre, d.rayon, d.categorie)].join(" | "));
  }
  console.log(`${exclus.length} exclu(s) sur ${deals.length} (${statuts.join(", ")}).`);
  if (!ecrire) return;
  await withTransaction(async (client) => {
    for (const d of exclus) {
      const { rowCount } = await client.query(
        `with maj as (
           update deals set statut = 'rejete', motif_rejet = $2, motif_expiration = null, fusionne_dans = null, updated_at = now()
            where id = $1 and statut = $3 and titre = $4
           returning public_id
         )
         insert into journal_audit (admin_id, action, cible_type, cible_id, details)
         select $5::uuid, 'update_deal', 'deal', public_id, $6::jsonb from maj`,
        [
          d.id,
          MOTIF_CONTENU_EXCLU,
          d.statut,
          d.titre,
          SYSTEME,
          JSON.stringify({
            statut: { avant: d.statut, apres: "rejete" },
            champs: { motifRejet: { avant: null, apres: MOTIF_CONTENU_EXCLU } },
            acteur: "contenu-exclu",
            versionRegles: VERSION_CONTENU_EXCLU,
            terme: termeExclu(d.titre, d.rayon, d.categorie),
          }),
        ]
      );
      if (rowCount !== 1) throw new Error(`${d.public_id} a changé pendant l'opération : tout est annulé`);
    }
  });
  console.log(`✅ ${exclus.length} rejeté(s).`);
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
