// ============================================================
// FIDWASTAFID — Détecte les sources en série d'échecs (lot supervision du
// 12/08/2026, migration 0020, table pipeline_runs).
// Usage : node verifier-sources-mortes.mjs
//
// Lit les runs les plus récents de CHAQUE source déjà connue de
// pipeline_runs et calcule la SÉRIE de runs consécutifs (depuis le plus
// récent) partageant la MÊME cause non-'ok'. Un 'ok' remet la série à zéro
// — une source qui recommence à insérer n'est plus en série d'échec, quelle
// que soit son histoire passée.
//
// SEUILS PAR CAUSE — les trois n'ont pas la même gravité :
//   injoignable  (2) — panne technique, ne se résout pas seule.
//   rien_retenu  (5) — état de marché possible, pas une panne en soi.
//   deja_en_base (7) — catalogue figé chez le marchand, le moins urgent.
// PAS d'exemption par source : bestmark n'est PAS retiré de ce contrôle —
// son zéro n'est pas un état normal documenté, c'est une panne réseau
// depuis dix jours (cause 'injoignable', seuil 2, comme les autres).
//
// Sortie : une ligne ALERTE=<json> par source en série ≥ son seuil, sur
// stdout — le workflow la capture et ouvre/complète une issue par source
// (label alerte-source-<source>) via .github/actions/alerte-issue, SANS
// dupliquer ce mécanisme.
//
// SOURCE JAMAIS VUE (14/08/2026, septième occurrence du motif « livré en
// prod, rien ne le signale » — scraper-carrefour.mjs, PR #134, fusionné et
// déployé le 14/08 sans jamais être appelé par le cron). `select distinct
// source from pipeline_runs` ci-dessus ne peut structurellement PAS détecter
// ce cas : une source jamais appelée n'écrit aucune ligne, donc n'apparaît
// jamais dans cette liste — l'alerte de série ne se déclenche que sur une
// source qui ÉCHOUE, jamais sur une source ABSENTE.
//
// SOURCES_ATTENDUES (variable d'env, liste séparée par des virgules) :
// définie dans pipeline-quotidien.yml, job verification-sources — LE MÊME
// FICHIER que les étapes de scraping elles-mêmes, pour qu'ajouter/retirer une
// source sans mettre à jour cette liste soit visible dans le MÊME diff de
// PR, pas dans un fichier séparé qu'on oublie d'ouvrir (même leçon que
// docs/SUIVI.md, cf. son en-tête). Absente (exécution locale/manuelle) :
// ce contrôle est sauté proprement, le reste du script est inchangé.
//
// Variable d'env DATABASE_URL requise, même convention qu'insert-deals.mjs.
// Exit 0 dans tous les cas — ce script RAPPORTE, il ne fait jamais échouer
// le job lui-même (l'alerte est portée par l'issue GitHub, pas le run).
// ============================================================

import { lireDerniersRuns, lireSources } from "@fidwastafid/ingestion/lib/lectures.mjs";
import { horsDoublons, RUNS_DOUBLONS, serieActuelle } from "./_lib/seriesSources.mjs";
import { estRetiree, sourcesASurveiller } from "./_lib/sourcesRetirees.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { lireSeries } from "./_lib/collecteApi.mjs";

const SEUILS = {
  injoignable: 2,
  rien_retenu: 5,
  deja_en_base: 7,
};

const acces = demarrer();
acces.exigerBase();
let client = null;


try {
  // Mode « api » : une seule route rend les sources et leurs derniers runs (la même limite pour toutes).
  const limiteRuns = 20 + RUNS_DOUBLONS.length;
  let series = null;
  if (acces.mode === "api") series = await lireSeries(acces.api(), limiteRuns);
  else client = await acces.ouvrirBase();

  const sourcesRows = (series ? series.sources : await lireSources(client)).map((source) => ({ source }));
  // Sources retirées (51ᵉ amendement) : aucune alerte de série. Elles sont contrôlées chaque jour par
  // controler-sources-retirees.mjs, qui n'alerte qu'à leur retour. Liste unique : _lib/sourcesRetirees.mjs.
  const toutes = sourcesRows.map((r) => r.source);
  const sources = sourcesASurveiller(toutes);
  for (const s of toutes.filter(estRetiree)) console.log(`  retirée - ${s} : ignorée (contrôle quotidien des sources retirées).`);

  if (sources.length === 0) {
    console.log("Aucune source dans pipeline_runs pour l'instant — rien à vérifier.");
  }

  for (const source of sources) {
    // 20 lignes : large marge au-dessus du plus haut seuil (7), pour ne
    // jamais tronquer une série qui le dépasserait largement. Runs doublons
    // (_lib/seriesSources.mjs, STAB-1) retirés avant le calcul.
    const rows = series ? series.runs[source] : await lireDerniersRuns(client, source, limiteRuns);
    const causes = horsDoublons(rows)
      .slice(0, 20)
      .map((r) => r.cause);
    const etat = serieActuelle(causes);

    if (!etat) {
      console.log(`  ok    - ${source} : dernier run 'ok' (ou aucun run), pas de série en cours.`);
      continue;
    }

    const seuil = SEUILS[etat.cause];
    console.log(`  info  - ${source} : série de ${etat.serie} run(s) '${etat.cause}' (seuil ${seuil}).`);

    if (etat.serie >= seuil) {
      console.log(`ALERTE=${JSON.stringify({ source, cause: etat.cause, serie: etat.serie, seuil })}`);
    }
  }

  // Source jamais vue — voir en-tête. `sources` (ci-dessus) est l'ensemble
  // de ce qui a DÉJÀ écrit au moins une ligne, jamais périmé par une fenêtre
  // de temps : une source qui tournait puis a cessé garde son historique
  // (couvert par la série ci-dessus dès qu'elle re-tourne et échoue) — le
  // seul trou réel est l'absence TOTALE, jamais couverte par ailleurs.
  const attendues = (process.env.SOURCES_ATTENDUES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (attendues.length === 0) {
    console.log("  info  - SOURCES_ATTENDUES non fournie — contrôle « source jamais vue » sauté.");
  } else {
    const vues = new Set(sources);
    for (const source of attendues) {
      if (!vues.has(source)) {
        console.log(`  ALERTE - ${source} : attendue par le cron mais AUCUNE ligne dans pipeline_runs — jamais appelée, ou nom divergent.`);
        console.log(`ALERTE=${JSON.stringify({ source, cause: "jamais_vue", serie: 0, seuil: 0 })}`);
      }
    }
  }
} catch (err) {
  console.error("❌ Échec :", err.message);
  process.exit(1);
} finally {
  await client?.end();
}
