// Essai SOLDES-2 : l'accueil des sources en service, lu par le code du pipeline depuis un exécuteur GitHub.
// Une page d'accueil par source, aucune page liée, ni dépôt, ni base, ni alerte. Arrêt d'un site au premier refus.
// Lancement : workflow src-ht-essai, entrée sites = « accueils ».
import { ACCUEILS, editionsPossibles, natureLibelle } from "../../../packages/ingestion/lib/evenements.mjs";
import { lireAccueil } from "../../../apps/pipeline/_lib/accueil.mjs";

if (process.env.CONTROLE_CLE_EXIGE !== "oui") {
  console.error("Essai réservé au workflow src-ht-essai : aucune requête envoyée.");
  process.exit(1);
}
const jour = process.env.JOUR_ESSAI || new Date().toISOString().slice(0, 10);
const editions = editionsPossibles(jour);
if (editions.length === 0) {
  console.error(`Aucune édition possible le ${jour}.`);
  process.exit(1);
}
// Essai seulement : un robots.txt sans réponse est redemandé une fois, deux minutes plus tard, 10 minutes d'attente au plus
// pour tous les sites. Dans la collecte, un accueil ne le fait jamais.
const PLAFOND_ESSAI_MS = 10 * 60 * 1000;
const lignes = [];
for (const [source, { url, raison }] of Object.entries(ACCUEILS)) {
  if (!url) {
    lignes.push([source, "non lu", raison, "", ""]);
    continue;
  }
  const debut = Date.now();
  const r = await lireAccueil(source, { releves: [], jour, accueilSeul: true, plafondAttentesRobotsMs: PLAFOND_ESSAI_MS });
  const libelles = r.libelles.map((l) => `« ${l.libelle} » (${natureLibelle(l.libelle, editions)}${l.url ? `, ${new URL(l.url).pathname}` : ", sans lien"})`);
  lignes.push([source, r.lecture === "echec" ? "NON" : "oui", r.lecture === "echec" ? r.motif : "", libelles.join(" ; ") || "aucun", `${((Date.now() - debut) / 1000).toFixed(1)} s`]);
}
console.log("\n| Source | Accueil lu | Motif | Libellés | Durée |\n|---|---|---|---|---|");
for (const l of lignes) console.log(`TABLEAU | ${l.join(" | ")} |`);
