// ============================================================
// FIDWASTAFID — RATTRAPAGE-1 : quatre robots.txt lus une seule fois depuis Paris (Scaleway). JAMAIS FUSIONNÉ.
//
// But : savoir si Paris peut servir de solution durable quand des sites ne répondent pas aux machines AWS de GitHub.
// Tout vient de SCW-1 : la clé reste dans GitHub, seuls partent des en-têtes signés 300 s, seul le code de sortie parle.
// Ni page, ni dépôt. Un site muet n'arrête pas les suivants : chacun reçoit exactement une demande (robots.txt).
// Usage (GitHub seulement) : tsx scripts/audit/rattrapage-1/paris.mjs [nettoyer]
// ============================================================
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { creerApi, essai, supprimer } from "../scw-1/essai.mjs";

export const LECTURES_PARIS = [
  { nom: "pays", lecture: "pays", depart: "https://fidwastafid.com/cdn-cgi/trace", hotes: ["fidwastafid.com"] },
  { nom: "yves-rocher", lecture: "robots", depart: "https://www.yves-rocher.ma/robots.txt", hotes: ["www.yves-rocher.ma"] },
  { nom: "ab-maroc", lecture: "robots", depart: "https://ab-maroc.com/robots.txt", hotes: ["ab-maroc.com", "www.ab-maroc.com"] },
  { nom: "ambiance-design", lecture: "robots", depart: "https://ambiance-design.ma/robots.txt", hotes: ["ambiance-design.ma", "www.ambiance-design.ma"] },
  { nom: "skechers", lecture: "robots", depart: "https://skechers.ma/robots.txt", hotes: ["skechers.ma", "www.skechers.ma"] },
];
/** Accord de Kamel du 30/12/2026 : essai avancé avant 13:25, ce jour-là seulement. Aucun départ après 11:15 à Paris. */
export const FIN_PERMISE = Date.parse("2026-12-30T11:15:00+01:00");
export const horaireDuJour = (date = new Date()) => date.getTime() >= FIN_PERMISE;
/** Comme le robot : 2,5 s par adresse, et non 250 ms (REPRISE-1), sinon un site lent passerait pour muet. */
export const REGLAGES = { NODE_OPTIONS: "--network-family-autoselection-attempt-timeout=2500" };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SCW_SECRET_KEY: cle, SCW_DEFAULT_PROJECT_ID: projet, WEB_BOT_AUTH_PRIVATE_KEY: cleRobot } = process.env;
  if (!cle || !projet) throw new Error("secrets Scaleway absents");
  const api = creerApi({ cle });
  if (process.argv[2] === "nettoyer") {
    const ok = await supprimer({ api, projet, dormir: (ms) => new Promise((r) => setTimeout(r, ms)) });
    console.log(`tâche supprimée : ${ok ? "oui" : "NON"}`);
    process.exit(ok ? 0 : 1);
  }
  const b = await essai({ api, projet, cleRobot, lectures: LECTURES_PARIS, reglages: REGLAGES, horaire: horaireDuJour });
  const texte = JSON.stringify(b, null, 1);
  console.log(texte);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, "```json\n" + texte + "\n```\n");
  process.exit(b.supprimee && !b.arret ? 0 : 1);
}
