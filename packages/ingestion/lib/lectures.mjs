// ============================================================
// FIDWASTAFID — Lectures de la base pour la collecte (lot DATA-3a)
//
// Ce que les scripts du pipeline lisaient directement en base (verrou quotidien, bilan de
// fin de run, séries de la veille, « Autre » de la semaine, état des sources retirées) :
// désormais des fonctions, appelées par les scripts ET par les routes GET de l'API.
// ============================================================

import { SOURCE_SQL } from "./publicationAuto.mjs";

/** Lignes du jour marocain, tous runs confondus (verrou quotidien). */
export const SQL_LIGNES_DU_JOUR = `select run_id::text, source, cause, interrompu
  from public.pipeline_runs
  where (cree_le at time zone 'UTC')::date = public.jour_maroc()`;

export async function lireLignesDuJour(client) {
  return (await client.query(SQL_LIGNES_DU_JOUR)).rows;
}

/** Bilan d'un run (signaler-fin-run). */
export async function lireBilanRun(client, runId) {
  return (
    await client.query(
      "select source, cause, extraits, retenus, inseres, doublons, interrompu from pipeline_runs where run_id = $1 order by id",
      [Number(runId)]
    )
  ).rows;
}

/** Séries d'échecs : sources vues, puis leurs derniers runs (verifier-sources-mortes). */
export async function lireSources(client) {
  return (await client.query("select distinct source from pipeline_runs order by source")).rows.map((r) => r.source);
}
export async function lireDerniersRuns(client, source, limite) {
  return (await client.query("select run_id::text, cause from pipeline_runs where source = $1 order by cree_le desc limit $2", [source, limite])).rows;
}

/** « Autre » des 7 derniers jours (resumer-autre). */
export async function lireAutres(client) {
  return (
    await client.query(
      `select (${SOURCE_SQL}) as source, d.rayon
         from deals d left join enseignes e on e.id = d.enseigne_id
        where d.categorie = 'Autre' and d.submitter_id is null and d.supprime_le is null
          and d.created_at > now() - interval '7 days'`
    )
  ).rows;
}

/** État mémorisé d'une source retirée (controler-sources-retirees). */
export async function lireEtatSourceRetiree(client, source) {
  return (await client.query("select accessible from public.sources_retirees_etat where source = $1", [source])).rows[0] ?? null;
}

/** Enregistre l'état du jour ; `change_le` ne bouge que si l'état change. */
export const SQL_ENREGISTRER_ETAT = `
  insert into public.sources_retirees_etat (source, accessible, change_le, verifie_le, detail)
  values ($1, $2, now(), now(), $3)
  on conflict (source) do update set
    accessible = excluded.accessible,
    change_le = case when public.sources_retirees_etat.accessible is distinct from excluded.accessible then now() else public.sources_retirees_etat.change_le end,
    verifie_le = now(),
    detail = excluded.detail`;

export async function ecrireEtatSourceRetiree(client, source, { accessible, detail }) {
  await client.query(SQL_ENREGISTRER_ETAT, [source, accessible, detail]);
}
