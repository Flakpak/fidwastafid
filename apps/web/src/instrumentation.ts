// Démarrage du serveur Next : contrôles de configuration qui doivent faire échouer le démarrage plutôt que le premier accès.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { verifierStockageAuDemarrage } = await import("./instrumentation-node");
  verifierStockageAuDemarrage();
}
