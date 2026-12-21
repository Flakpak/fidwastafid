import { lireMoteur } from "@fidwastafid/ingestion/lib/stockageImages.mjs";

/**
 * STOCKAGE_IMAGES inconnu : le site REFUSE de démarrer (DATA-4b). Avant ce contrôle, l'erreur n'apparaissait qu'au premier
 * accès à une image. Aucun repli sur un moteur par défaut. `sortir` est remplaçable pour l'essai unitaire.
 */
export function verifierStockageAuDemarrage(
  env: Record<string, string | undefined> = process.env,
  sortir: (code: number) => void = (code) => process.exit(code)
): void {
  try {
    lireMoteur(env as NodeJS.ProcessEnv);
  } catch (e) {
    console.error(`DÉMARRAGE REFUSÉ : ${(e as Error).message}`);
    sortir(1);
    throw e;
  }
}
