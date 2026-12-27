// verdict.mjs — CI-ECO, dernier job de ci.yml (« openapi-check », exigé par la protection de main) : réussit seulement si
// chaque essai a donné le résultat prévu par le tri. Un essai prévu mais ignoré, annulé ou en échec = échec.
// Écrit preuve.json quand tout est bon (lue par tri.mjs).
import { appendFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ESSAIS } from "./choisir-essais.mjs";

/** Job de ci.yml → essais qu'il porte. « migrations » n'y est pas : consultatif, comme avant. */
export const JOBS = { quality: ["qualite"], integration: ["integration"], docker: ["image"], ops: ["ops"], base: ["base"], caddy: ["caddy", "coupure"] };

export function juger(besoins, maintenant) {
  const erreurs = [];
  const tri = besoins.tri;
  if (tri?.result !== "success") return { erreurs: [`tri : ${tri?.result ?? "absent"}`], preuve: null };
  const s = tri.outputs ?? {};
  const joues = [];
  for (const [job, essais] of Object.entries(JOBS)) {
    const r = besoins[job]?.result;
    if (essais.some((e) => s[e] !== "oui" && s[e] !== "non")) erreurs.push(`${job} : décision du tri absente`);
    const prevu = essais.some((e) => s[e] === "oui");
    if (r !== (prevu ? "success" : "skipped")) erreurs.push(`${job} : ${r ?? "absent"} (attendu : ${prevu ? "success" : "skipped"})`);
    else if (prevu) joues.push(...essais.filter((e) => s[e] === "oui"));
  }
  // Dependabot n'a pas les secrets : l'essai d'intégration y est joué contre une authentification simulée, donc jamais prouvé (main
  // rejoue le vrai). Toute autre réponse que « oui » compte comme partielle.
  const complet = besoins.integration?.outputs?.complet;
  const partiel = joues.includes("integration") && complet !== "oui";
  const essais = ESSAIS.filter((e) => (joues.includes(e) && !(e === "integration" && partiel)) || (s.prouves ?? "").split(" ").includes(e) || (e === "migrations" && s.migrations === "oui"));
  return { erreurs, preuve: erreurs.length ? null : {
    arbre: s.arbre, essais, date: s.date_preuve || maintenant,
    // lus par ops/securite/fusion.mjs : ce que CE passage exigeait, ce qui a été joué, et comment l'intégration l'a été
    requis: ESSAIS.filter((e) => s[e] === "oui" || [s.prouves, s.reportes].some((l) => (l ?? "").split(" ").includes(e))),
    joues: ESSAIS.filter((e) => joues.includes(e) || (s.prouves ?? "").split(" ").includes(e) || (e === "migrations" && s.migrations === "oui")),
    integration: partiel ? (complet === "simule" ? "simule" : "saute") : "complet",
  } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { erreurs, preuve } = juger(JSON.parse(process.env.BESOINS), new Date().toISOString());
  for (const e of erreurs) console.error(`::error::${e}`);
  if (erreurs.length) process.exit(1);
  writeFileSync("preuve.json", JSON.stringify(preuve));
  const reportes = JSON.parse(process.env.BESOINS).tri.outputs.reportes;
  const texte = reportes ? `Contrôles rapides réussis. Essais reportés tant que la PR est en brouillon : ${reportes}. Fusion impossible sans eux.` : `Tous les essais exigés sont réussis ou déjà prouvés : ${preuve.essais.join(", ") || "aucun essai de code nécessaire"}.`;
  console.log(texte);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, texte + "\n");
}
