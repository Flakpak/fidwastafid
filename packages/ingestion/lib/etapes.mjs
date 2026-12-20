// ============================================================
// FIDWASTAFID — Étapes de base du run quotidien, partagées (lot DATA-3a)
//
// Partie « base » d'expirer-publies, publier-auto et expirer-auto-draft : le pipeline
// (scripts du même nom) et l'API d'ingestion (POST /runs/{run}/etapes/...) appellent
// ces fonctions. Aucune lecture de fichier ni de variable d'environnement.
// ============================================================

import { expirerPublies } from "./expirerPublies.mjs";
import { appliquerPublicationAuto, resumerParSource } from "./publicationAuto.mjs";
import { SEUIL_JOURS_AUTO_DRAFT } from "./expiration.mjs";

/** expirer-publies : `now()` et UPDATE dans la MÊME transaction. */
export async function etapeExpirerPublies(client) {
  await client.query("begin");
  try {
    const { rows } = await client.query("select now()::text as instant, public.jour_maroc()::text as jour");
    const { instant, jour } = rows[0];
    const expires = await expirerPublies(client, instant, jour);
    await client.query("commit");
    return { instant, jour, expires };
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  }
}

/** publier-auto : décisions et résumé par source (règles de publicationAuto.mjs). */
export async function etapePublierAuto(client) {
  await client.query("begin");
  try {
    const decisions = await appliquerPublicationAuto(client);
    await client.query("commit");
    return { decisions, resume: resumerParSource(decisions) };
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  }
}

/**
 * expirer-auto-draft : deals auto_draft non revus depuis SEUIL_JOURS_AUTO_DRAFT jours. Le délai court depuis
 * le dernier passage d'un scraper (`vu_le`) : une fiche réactivée a un created_at ancien et serait sinon
 * ré-expirée dans le run même. Ne touche jamais un deal validé (publie), rejeté ou déjà expiré.
 */
export async function etapeExpirerAutoDraft(client) {
  // make_interval(days => $1) plutôt qu'une chaîne SQL interpolée. supprime_le IS NULL (lot 1) :
  // un auto_draft soft-supprimé ne change pas de statut pendant qu'il est invisible.
  const { rows } = await client.query(
    `update deals
       set statut = 'expire', motif_expiration = 'brouillon_ancien', updated_at = now()
     where statut = 'auto_draft'
       and supprime_le is null
       and vu_le < now() - make_interval(days => $1)
     returning public_id`,
    [SEUIL_JOURS_AUTO_DRAFT]
  );
  return { expires: rows.length, seuilJours: SEUIL_JOURS_AUTO_DRAFT };
}
