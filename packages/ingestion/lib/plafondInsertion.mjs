// ============================================================
// FIDWASTAFID — Plafond d'insertion et disjoncteur (lot SRC-2, CONTRAT-V1 §3,
// trente-troisième amendement ; seuils du cinquante-sixième amendement, lot
// DISJ-1 : disjoncteur à 20 000 publiés actifs, information Discord à 15 000,
// alerte d'anomalie au-delà de 1 500 insertions dans un run)
//
// Une enseigne peut avoir plusieurs sources (Carrefour : bringo.ma et
// carrefour.ma), insérées par des processus distincts : les compteurs du run
// vivent dans un fichier de RUNNER_TEMP, propre à chaque job GitHub. Hors
// GitHub : mémoire du processus.
// ============================================================

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PLAFOND_ENSEIGNE = 100;
export const DISJONCTEUR = 20000;
/** Information Discord (remplace la pré-alerte à 1 200) : l'insertion continue. */
export const SEUIL_INFORMATION = 15000;
/** Alerte (sans arrêt) quand un run insère plus de deals que ce seuil, toutes sources. */
export const SEUIL_ANOMALIE = 1500;

/** Ligne du rapport Discord du run, ou null. Ne bloque jamais une insertion. */
export const ligneAnomalie = (total) =>
  total > SEUIL_ANOMALIE ? `⚠️ Anomalie : ${total} deals insérés par ce run (seuil d'alerte 1 500).` : null;

const remise = (d) => {
  const promo = Number(d.prix_promo);
  const normal = Number(d.prix_normal);
  return normal > promo && promo > 0 ? 1 - promo / normal : 0;
};

/** Copie triée par remise décroissante (ordre de lecture à égalité). */
export const parRemise = (deals) => [...deals].sort((a, b) => remise(b) - remise(a));

/** Publiés actifs et programmés : tout ce qui est, ou sera dans la journée, sur le site. */
export async function compterActifs(client) {
  const { rows } = await client.query(
    `select count(*)::int as n from deals
      where statut in ('publie', 'programme') and supprime_le is null
        and (date_fin is null or date_fin >= public.jour_maroc())`
  );
  return rows[0].n;
}

/**
 * Budget d'insertion d'un processus. `actifs` : compterActifs() au démarrage ;
 * s'y ajoutent les nouveaux deals déjà insérés par le run, pas encore programmés.
 */
// `compteurs` (mode API) : { total, enseignes } cumulés des dépôts précédents du même run, lus en base ;
// le budget ne touche alors aucun fichier. `dossier` (mode direct) : fichier de RUNNER_TEMP.
export function creerBudget({ enseigne, actifs, dossier = null, compteurs: initiaux = null }) {
  const fichier = !initiaux && dossier ? join(dossier, "fidwastafid-insertions.json") : null;
  const compteurs = initiaux
    ? { total: initiaux.total ?? 0, enseignes: { ...(initiaux.enseignes ?? {}) } }
    : fichier && existsSync(fichier)
      ? JSON.parse(readFileSync(fichier, "utf8"))
      : { total: 0, enseignes: {} };
  let pris = 0;
  const utilises = () => compteurs.enseignes[enseigne] ?? 0;
  const bilan = { reportesPlafond: 0, reportesDisjoncteur: 0 };
  return {
    bilan,
    /** Places prises par ce dépôt : à cumuler pour le dépôt suivant du même run (mode API). */
    pris: () => pris,
    /** Réserve une place ; `false` = deal reporté au run suivant. */
    prendre() {
      if (actifs + compteurs.total >= DISJONCTEUR) {
        bilan.reportesDisjoncteur++;
        return false;
      }
      if (utilises() >= PLAFOND_ENSEIGNE) {
        bilan.reportesPlafond++;
        return false;
      }
      compteurs.total++;
      pris++;
      compteurs.enseignes[enseigne] = utilises() + 1;
      if (fichier) writeFileSync(fichier, JSON.stringify(compteurs));
      return true;
    },
    /** Lignes du résumé Discord, par clé : une même alerte ne sort qu'une fois par run. */
    lignes(source) {
      const total = actifs + compteurs.total;
      const lignes = {};
      if (bilan.reportesPlafond > 0) {
        lignes[`plafond-${source}`] = `⏸️ ${enseigne} (${source}) : plafond de ${PLAFOND_ENSEIGNE} nouveaux deals atteint, ${bilan.reportesPlafond} reporté(s) au prochain run.`;
      }
      if (total >= DISJONCTEUR) {
        lignes.disjoncteur = `⛔ Disjoncteur : ${total} deals actifs (limite ${DISJONCTEUR}), plus aucune insertion.`;
        if (bilan.reportesDisjoncteur > 0) {
          lignes[`disjoncteur-${source}`] = `⛔ ${enseigne} (${source}) : ${bilan.reportesDisjoncteur} deal(s) non inséré(s).`;
        }
      } else if (total >= SEUIL_INFORMATION) {
        lignes.information = `ℹ️ Information : ${total} deals actifs (seuil d'information ${SEUIL_INFORMATION}, disjoncteur à ${DISJONCTEUR}).`;
      }
      return lignes;
    },
  };
}
