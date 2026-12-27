// choisir-essais.mjs — CI-ECO : quels essais lancer pour une liste de fichiers modifiés. SEULE définition de la règle,
// utilisée par ci.yml (tri.mjs) et par les essais sur le poste (ops/essais/local.sh). Aucune dépendance, aucun réseau.
//
// Règle prudente : un fichier qui n'entre dans aucune ligne ci-dessous lance TOUS les essais ; .github/ aussi.
// Ajouter une ligne ici = ajouter son cas dans tests/choisir-essais.test.mjs.
import { pathToFileURL } from "node:url";

export const ESSAIS = ["qualite", "integration", "migrations", "image", "ops", "base", "caddy", "coupure"];
/** Essais reportés tant que la PR est en brouillon : la fusion reste impossible sans eux (voir verdict.mjs). */
export const LOURDS = ["image", "base", "caddy", "coupure"];

const SITE = ["qualite", "integration", "image"];
const REGLES = [
  // Lu par ops/vps/ci/repetition-essai.sh : ce n'est pas « de la documentation seule ».
  [/^docs\/migration\/bascule-ordre\.md$/, ["base"]],
  // Documentation : aucun essai de code. Le seul contrôle du dépôt qui lit ces fichiers (ancien User-Agent) est dans tri.mjs.
  [/^docs\/.*\.(md|json|html|png|jpe?g|svg|webp|pdf)$/, []],
  [/^(CLAUDE|README|CONTRIBUTING)\.md$|^LICENSE$|^\.claude\/skills\/.*\.md$|^\.github\/pull_request_template\.md$/, []],
  [/^ops\/([\w-]+\/)*README\.md$/, []],

  // ops/ : toujours les contrôles du serveur et l'essai complet de la base ; le reste s'ajoute (toutes les lignes comptent).
  [/^ops\//, ["ops", "base"]],
  [/^ops\/.*\.(mjs|js|ts)$/, ["qualite"]],
  [/^ops\/caddy\/|^ops\/vps\/(verifier|provision)\.sh$|^ops\/vps\/etc\/(Caddyfile-fws|compose-fws\.yml)$|^ops\/vps\/ci\/caddy-/, ["caddy"]],
  // « Coupure » : seulement si Caddy change réellement (image, Caddyfile, Compose), ou l'essai lui-même.
  [/^ops\/caddy\/(Dockerfile|version\.env|modules-a-relever\.txt|[\w-]+\.sh)$|^ops\/vps\/etc\/(Caddyfile-fws|compose-fws\.yml)$|^ops\/vps\/ci\/caddy-(coupure\.sh|image\.sh|faux-site\.py)$/, ["coupure"]],
  // lus par ops/vps/ci/recette-ingestion-test.sh (essai d'intégration) et par l'essai de l'image du site
  [/^ops\/vps\/etc\/(base-droits|recette-anonymiser|recette-ingestion)\.sql$|^ops\/vps\/ci\/recette-ingestion-test\.sh$/, ["integration"]],
  [/^ops\/vps\/ci\/web-demarrage-test\.sh$/, ["image"]],

  [/^packages\/(auth|db|ingestion|robot|schemas)\//, SITE],
  [/^packages\/db\/migrations(-auth|-serveur)?\//, ["migrations", "ops", "base"]],
  [/^packages\/ingestion\//, ["base"]], // stockageImages.mjs, lu par bascule-essai-complet.sh
  [/^packages\/db\/src\/checkMigrationsSync\.ts$/, ["migrations"]],
  [/^apps\/web\//, SITE],
  [/^apps\/web\/src\/app\/page\.tsx$/, ["ops"]], // lu par ops/vps/ci/sonde-test.sh
  [/^apps\/pipeline\//, SITE], // le site importe apps/pipeline/remise.mjs
  [/^apps\/pipeline\/purger-(images|lignes)\.mjs$/, ["base"]], // lus par ops/vps/ci/taches-test.sh
  [/^scripts\//, ["qualite"]],
  // SEC-AUTO-2 : versions npm. Aucun essai de ops/, de la base ou de Caddy n'installe de paquet npm (vérifié par tests/ci-eco.test.mjs).
  // pnpm-workspace.yaml (surcharges, âge minimal) et package.json de la racine (scripts, pnpm) restent en passage complet.
  [/^pnpm-lock\.yaml$/, SITE],
];

/** Essais d'un fichier ; null = fichier non classé. */
export function classer(fichier) {
  const lignes = REGLES.filter(([motif]) => motif.test(fichier));
  if (lignes.length === 0) return null;
  // Une ligne « documentation » l'emporte (elle précède les autres) : ops/…/README.md n'est pas du code.
  if (lignes[0][1].length === 0 || fichier.startsWith("docs/")) return lignes[0][1];
  return ESSAIS.filter((e) => lignes.some(([, essais]) => essais.includes(e)));
}

/** @returns {{essais: string[], motif: string}} */
export function choisir(fichiers) {
  if (!Array.isArray(fichiers) || fichiers.length === 0) return { essais: [...ESSAIS], motif: "aucun fichier lu : passage complet" };
  const inconnus = fichiers.filter((f) => classer(f) === null);
  if (inconnus.length > 0) return { essais: [...ESSAIS], motif: `passage complet : ${inconnus[0]}${inconnus.length > 1 ? ` et ${inconnus.length - 1} autre(s)` : ""} (non classé ou .github/)` };
  const essais = ESSAIS.filter((e) => fichiers.some((f) => classer(f).includes(e)));
  return { essais, motif: essais.length ? "selon les fichiers modifiés" : "documentation seule : aucun essai de code" };
}

// usage : git diff --name-only … | node choisir-essais.mjs   → essais, séparés par des espaces (motif sur la sortie d'erreur)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let entree = "";
  for await (const m of process.stdin) entree += m;
  const r = choisir(entree.split("\n").map((l) => l.trim()).filter(Boolean));
  console.error(r.motif);
  console.log(r.essais.join(" "));
}
