// Démarrage du serveur Next : contrôles de configuration qui doivent faire échouer le démarrage plutôt que le premier accès.
// Le contrôle n'existe que pour l'exécution Node (la forme « === nodejs » est celle que Next remplace à la compilation).
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { verifierStockageAuDemarrage } = await import("./instrumentation-node");
    verifierStockageAuDemarrage();
  }
}
