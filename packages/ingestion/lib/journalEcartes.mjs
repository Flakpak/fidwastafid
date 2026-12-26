// ============================================================
// FIDWASTAFID — Journal des écartés à l'insertion (lot SEUIL-1, CONTRAT-V1 §3,
// quarante-quatrième amendement, migration 0048)
//
// Chaque produit écarté à l'insertion est enregistré avec son motif dans
// public.pipeline_ecartes, conservé 30 jours (purge à chaque run), résumé le
// lundi par analytique.resume_hebdomadaire. Un produit déjà en base (une
// fiche, quel que soit son statut) n'est pas journalisé.
//
// Table absente (fusion avant migration) ou écriture en échec : les deals
// s'insèrent quand même, et le run le signale au résumé Discord. Jamais muet.
// ============================================================

import { pourcentageRemise } from "./remise.mjs";

export const MOTIFS_ECARTES = Object.freeze([
  "remise_insuffisante",
  "remise_excessive",
  "epuise",
  "prix_barre_gonfle",
  "contenu_exclu",
  "report_plafond",
  // 65ᵉ amendement, migration 0055.
  "non_neuf",
  "produit_pirate",
]);
export const JOURS_CONSERVATION_ECARTES = 30;

const nombre = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Collecte en mémoire des écartés d'un run, pour une source. */
export function creerJournalEcartes({ source, runId }) {
  const lignes = [];
  return {
    lignes,
    /**
     * @param {{ titre: string, lien?: string | null, categorie?: string | null, prix_promo: unknown, prix_normal?: unknown }} d
     * @param {string} motif l'un de MOTIFS_ECARTES
     */
    noter(d, motif) {
      if (!MOTIFS_ECARTES.includes(motif)) throw new Error(`motif d'écart inconnu : ${motif}`);
      const prix = nombre(d.prix_promo);
      const prixBarre = nombre(d.prix_normal);
      const remise = prix !== null && prixBarre !== null ? pourcentageRemise(prix, prixBarre) : null;
      lignes.push({
        runId,
        source,
        categorie: d.categorie ?? null,
        titre: String(d.titre ?? "").slice(0, 200),
        lien: d.lien ?? null,
        prix,
        prixBarre,
        remise: remise === null ? null : Math.round(remise * 100) / 100,
        economie: prix !== null && prixBarre !== null ? Math.round((prixBarre - prix) * 100) / 100 : null,
        motif,
      });
    },
  };
}

/** Décompte par motif, dans l'ordre de MOTIFS_ECARTES. */
export function compterParMotif(lignes) {
  const compte = {};
  for (const m of MOTIFS_ECARTES) {
    const n = lignes.filter((l) => l.motif === m).length;
    if (n > 0) compte[m] = n;
  }
  return compte;
}

/** Ligne du rapport quotidien du run, une par source. */
export function ligneResumeEcartes(source, lignes) {
  const detail = Object.entries(compterParMotif(lignes))
    .map(([m, n]) => `${m} ${n}`)
    .join(", ");
  return `🗑️ ${source} : écartés : ${lignes.length}${detail ? ` (${detail})` : ""}`;
}

/**
 * Retire les produits déjà en base : une fiche existe pour leur empreinte de
 * curation (même calcul qu'insert-deals), ou le produit vient d'être inséré.
 * @param {import("pg").Client} client
 * @param {object[]} lignes
 * @param {{ enseigneId: number | string, fiches: { parEmpreinte: Map<string, object[]> }, empreintesInserees?: Set<string> }} contexte
 */
export async function retirerDejaEnBase(client, lignes, { enseigneId, fiches, empreintesInserees = new Set() }) {
  if (lignes.length === 0) return [];
  const { rows } = await client.query(
    `select empreinte_curation(u.l, u.t, $3::bigint) as empreinte
       from unnest($1::text[], $2::text[]) with ordinality as u(l, t, ordre)
      order by u.ordre`,
    [lignes.map((l) => l.lien), lignes.map((l) => l.titre), enseigneId]
  );
  return lignes.filter((_, i) => !fiches.parEmpreinte.has(rows[i].empreinte) && !empreintesInserees.has(rows[i].empreinte));
}

/** La table existe-t-elle ? (fusion du code avant la migration 0048) */
export async function tableEcartesPresente(client) {
  const { rows } = await client.query(`select to_regclass('public.pipeline_ecartes') is not null as presente`);
  return rows[0].presente;
}

/** Motifs ajoutés par la migration 0055 : le code peut être en service avant elle. */
export const MOTIFS_0055 = Object.freeze(["non_neuf", "produit_pirate"]);

/**
 * La base connaît-elle ce motif ? En mode API, l'écriture d'un motif refusé rendrait toute la transaction du dépôt
 * inutilisable : on demande avant d'écrire.
 */
export async function motifAccepte(client, motif) {
  const { rows } = await client.query(
    `select coalesce(bool_and(strpos(pg_get_constraintdef(c.oid), quote_literal($1::text)) > 0), true) as accepte
       from pg_constraint c
      where c.conrelid = 'public.pipeline_ecartes'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%contenu_exclu%'`,
    [motif]
  );
  return rows[0].accepte;
}

/**
 * Écrit les écartés, puis purge les lignes de plus de 30 jours.
 * @returns {Promise<{ statut: "ecrit", ecrits: number, purges: number, motifsInconnus: number } | { statut: "absente" }>}
 * Toute autre erreur remonte : l'appelant la signale sans bloquer les deals.
 */
export async function enregistrerEcartes(client, toutes, { purger = true } = {}) {
  if (!(await tableEcartesPresente(client))) return { statut: "absente" };
  const inconnus = [];
  for (const motif of MOTIFS_0055) if (toutes.some((l) => l.motif === motif) && !(await motifAccepte(client, motif))) inconnus.push(motif);
  const lignes = toutes.filter((l) => !inconnus.includes(l.motif));
  const motifsInconnus = toutes.length - lignes.length;
  let ecrits = 0;
  if (lignes.length > 0) {
    const col = (cle) => lignes.map((l) => l[cle]);
    const res = await client.query(
      `insert into public.pipeline_ecartes (run_id, source, categorie, titre, lien, prix, prix_barre, remise, economie, motif)
       select * from unnest($1::bigint[], $2::text[], $3::text[], $4::text[], $5::text[], $6::numeric[], $7::numeric[], $8::numeric[], $9::numeric[], $10::text[])`,
      [col("runId"), col("source"), col("categorie"), col("titre"), col("lien"), col("prix"), col("prixBarre"), col("remise"), col("economie"), col("motif")]
    );
    ecrits = res.rowCount;
  }
  // Mode API : fws_ingestion n'a aucun DELETE, la purge à 30 jours est reprise par DATA-4b.
  if (!purger) return { statut: "ecrit", ecrits, purges: 0, motifsInconnus };
  const purge = await client.query(
    `delete from public.pipeline_ecartes where cree_le < now() - make_interval(days => $1)`,
    [JOURS_CONSERVATION_ECARTES]
  );
  return { statut: "ecrit", ecrits, purges: purge.rowCount, motifsInconnus };
}
