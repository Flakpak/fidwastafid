// ============================================================
// FIDWASTAFID — Plafond d'insertion et disjoncteur (lot SRC-2, CONTRAT-V1 §3,
// trente-troisième amendement ; seuils du quarante-quatrième amendement, lot
// SEUIL-1 : disjoncteur à 3 000 publiés actifs, information Discord à 2 500)
//
// Une enseigne peut avoir plusieurs sources (Carrefour : bringo.ma et
// carrefour.ma), insérées par des processus distincts : les compteurs du run
// vivent dans un fichier de RUNNER_TEMP, propre à chaque job GitHub. Hors
// GitHub : mémoire du processus.
// ============================================================

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PLAFOND_ENSEIGNE = 100;
export const DISJONCTEUR = 3000;
/** Information Discord (remplace la pré-alerte à 1 200) : l'insertion continue. */
export const SEUIL_INFORMATION = 2500;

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
export function creerBudget({ enseigne, actifs, dossier = null }) {
  const fichier = dossier ? join(dossier, "fidwastafid-insertions.json") : null;
  const compteurs = fichier && existsSync(fichier) ? JSON.parse(readFileSync(fichier, "utf8")) : { total: 0, enseignes: {} };
  const utilises = () => compteurs.enseignes[enseigne] ?? 0;
  const bilan = { reportesPlafond: 0, reportesDisjoncteur: 0 };
  return {
    bilan,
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
