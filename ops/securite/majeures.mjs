#!/usr/bin/env node
// majeures.mjs — SEC-AUTO-2 : essai mensuel des versions majeures, chacune seule avec les paquets qui montent avec elle. Jamais de fusion.
//   choisir  --sortie choix.json [--seulement "zod next"]       (réseau : npm, avis) majeures publiées depuis plus de trois jours
//   essayer  --choix choix.json --sortie resultats.json         SANS secret, dans une copie jetable : installe, types, forme, essais
//   annoncer --choix … --resultats … --etat … --sortie …        messages Discord, rien si rien n'a changé depuis la dernière fois
import { execFile, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { decouper, lireDepot, serieDe, versionsDirectes } from "./registre.mjs";
import { envoyerMessages } from "./securite.mjs";
import { DEPOTS_AVIS, avisTouchants, comparer, publicationsNpm, stable } from "./versions.mjs";

/** Paquets qui ne montent qu'ensemble. Le premier donne son nom au groupe. */
export const ENSEMBLE = [
  ["zod", "@asteasolutions/zod-to-openapi"],
  ["react", "react-dom", "@types/react", "@types/react-dom"],
  ["eslint", "@eslint/js", "eslint-plugin-react-hooks", "typescript-eslint"],
  ["typescript", "typescript-eslint"],
  ["tailwindcss", "@tailwindcss/postcss"],
  ["jsdom", "@types/jsdom"],
];
/** Ne se montent pas seuls : @types/node suit la version de Node en service ; supabase-js sera supprimé. */
const EXCLUS = ["@types/node", "@supabase/supabase-js"];

/** Groupes à essayer. `publications` : { nom: { version: date } } ; `service` : Map nom → Set(version). */
export function groupes({ service, publications, maintenant, seulement = [] }) {
  const cible = (nom) => Object.entries(publications[nom] ?? {}).filter(([v, d]) => stable(v) && new Date(maintenant) - new Date(d) >= 3 * 86_400_000).map(([v]) => v).sort(comparer).at(-1);
  const plusHaute = (nom) => [...(service.get(nom) ?? [])].sort(comparer).at(-1);
  const majeure = (nom) => { const [c, s] = [cible(nom), plusHaute(nom)]; return Boolean(c && s && comparer(c, s) > 0 && serieDe(c) !== serieDe(s)); };
  const faits = new Set(), sortie = [];
  for (const nom of service.keys()) {
    if (EXCLUS.includes(nom) || faits.has(nom)) continue;
    const e = ENSEMBLE.find((g) => g[0] === nom || (g.includes(nom) && !ENSEMBLE.some((h) => h[0] === nom))) ?? [nom];
    if (!majeure(e[0]) && !(e.includes(nom) && majeure(nom))) continue;
    if (faits.has(e[0])) continue;
    for (const n of e) faits.add(n);
    if (seulement.length && !e.some((n) => seulement.includes(n))) continue;
    sortie.push({ nom: e[0], paquets: e.filter((n) => service.has(n) && cible(n) && comparer(cible(n), plusHaute(n)) > 0).map((n) => ({ nom: n, de: plusHaute(n), vers: cible(n) })) });
  }
  return sortie;
}

/** Erreurs de types : lignes « fichier(ligne,colonne): error TS… », sous la forme brute ou préfixée par pnpm. */
export function erreursTypes(texte) {
  const l = [...texte.replace(/\x1b\[[0-9;]*m/g, "").matchAll(/^(?:(\S+) typecheck: )?(\S+?)\((\d+),\d+\): error TS\d+/gm)];
  return { erreurs: l.length, fichiers: [...new Set(l.map((m) => (m[1] ? `${m[1]}/${m[2]}` : m[2])))] };
}

/** Résultats venus d'un job qui a exécuté du code étranger : relus champ par champ, jamais recopiés tels quels. */
export function relire(brut, choix) {
  const n = (v) => (Number.isInteger(v) && v >= 0 && v < 1e6 ? v : null);
  return choix.groupes.map((g) => {
    const r = Array.isArray(brut) ? brut.find((x) => x?.nom === g.nom) : null;
    if (!r) return { ...g, etat: "non essayée" };
    if (r.installation !== true) return { ...g, etat: "travail", installation: false };
    const c = { types: n(r.types), forme: n(r.forme), essais: n(r.essais), fichiers: n(r.fichiers) };
    if (Object.values(c).includes(null)) return { ...g, etat: "non essayée" };
    return { ...g, ...c, installation: true, etat: c.types + c.forme + c.essais === 0 ? "prête" : "travail" };
  });
}

export function annoncer({ resultats, etat: ancien, maintenant, partiel = false }) {
  const etat = { ...(ancien ?? {}) };
  const lignes = [];
  for (const r of resultats) {
    const detail = r.etat === "prête" ? "✅ **prête** : types, forme et essais réussis"
      : r.etat === "non essayée" ? "⚠️ essai non terminé : aucune conclusion"
      : !r.installation ? "🔧 **demande du travail** : l'installation échoue"
      : `🔧 **demande du travail** : ${r.types} erreur(s) de types, ${r.forme} de forme, ${r.essais} groupe(s) d'essais en échec ; ${r.fichiers} fichier(s) concerné(s)`;
    const texte = `• **${r.nom}** ${r.paquets.map((p) => `${r.paquets.length > 1 ? `${p.nom} ` : ""}${p.de} → ${p.vers}`).join(", ")} ; exposé : ${r.expose ? "oui" : "non"} ; faille corrigée : ${r.failles === null ? "inconnu (avis illisibles)" : r.failles.length ? r.failles.join(", ") : "non"}. ${detail}`;
    if (etat[r.nom]?.texte === texte) continue; // rien n'a changé depuis la dernière fois
    lignes.push(texte);
    etat[r.nom] = { texte, date: maintenant.slice(0, 10) };
  }
  // essai de quelques paquets seulement : l'état des autres est gardé
  if (!partiel) for (const nom of Object.keys(etat)) if (!resultats.some((r) => r.nom === nom)) delete etat[nom];
  return { etat, messages: decouper("majeures", "🧪 **Essai des versions majeures** (rien n'est installé)", lignes) };
}

// ── exécution ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const executer = promisify(execFile);
const gh = async (c) => JSON.parse((await executer("gh", ["api", c], { maxBuffer: 1 << 28 })).stdout);

async function choisir(o) {
  const service = versionsDirectes(readFileSync("pnpm-lock.yaml", "utf8").replace(/\r/g, ""));
  const publications = {}, illisibles = [];
  const file = [...service.keys()];
  await Promise.all(Array.from({ length: 8 }, async () => { for (let n; (n = file.shift()); ) try { publications[n] = await publicationsNpm(n); } catch { illisibles.push(n); } }));
  const exposes = new Set(lireDepot().elements.filter((e) => e.expose === "oui").flatMap((e) => e.reperes).filter((r) => r.startsWith("npm:")).map((r) => r.slice(4).replace(/(.)@[^@]*$/, "$1")));
  const liste = groupes({ service, publications, maintenant: new Date().toISOString(), seulement: String(o.seulement ?? "").split(/\s+/).filter(Boolean) });
  for (const g of liste) {
    g.expose = g.paquets.some((p) => exposes.has(p.nom) && !p.nom.startsWith("@types/"));
    g.failles = [];
    for (const p of g.paquets) try {
      const officiels = DEPOTS_AVIS[p.nom] ? await gh(`repos/${DEPOTS_AVIS[p.nom]}/security-advisories?state=published&per_page=100`) : [];
      const de = async (v) => avisTouchants({ nom: p.nom, version: v, avis: [...(await gh(`advisories?ecosystem=npm&per_page=100&affects=${encodeURIComponent(`${p.nom}@${v}`)}`)), ...officiels] }).map((a) => a.cve ?? a.id);
      const encore = await de(p.vers);
      g.failles.push(...(await de(p.de)).filter((x) => !encore.includes(x)));
    } catch { g.failles = null; break; }
    if (g.failles) g.failles = [...new Set(g.failles)];
  }
  writeFileSync(o.sortie, JSON.stringify({ groupes: liste, illisibles }, null, 2));
  console.log(liste.map((g) => `${g.nom} : ${g.paquets.map((p) => `${p.nom} ${p.de} → ${p.vers}`).join(", ")} ; faille : ${g.failles?.join(", ") || (g.failles ? "non" : "?")}`).join("\n") || "aucune majeure");
  if (illisibles.length) { console.error(`versions publiées illisibles : ${illisibles.join(", ")}`); process.exitCode = 1; }
}

function essayer(o) {
  if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || process.env.DISCORD_ALERTE_WEBHOOK) throw new Error("un secret est présent : essai refusé");
  if (spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).stdout.trim()) throw new Error("copie de travail modifiée : l'essai se fait dans une copie jetable et propre");
  const { groupes: liste } = JSON.parse(readFileSync(o.choix, "utf8"));
  const manifestes = ["package.json", ...["apps", "packages"].flatMap((d) => readdirSync(d).map((x) => `${d}/${x}/package.json`)).filter(existsSync)];
  const lancer = (nom, ...a) => {
    const r = spawnSync("pnpm", a, { encoding: "utf8", maxBuffer: 1 << 28, timeout: 900_000, env: { ...process.env, CI: "true", NO_COLOR: "1" } });
    const texte = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    if (o.journaux) writeFileSync(`${o.journaux}/${nom}.txt`, texte);
    return { ok: r.status === 0, texte, sortie: r.stdout ?? "" };
  };
  const resultats = [];
  for (const g of liste) {
    console.log(`── ${g.nom} : ${g.paquets.map((p) => `${p.nom}@${p.vers}`).join(" ")}`);
    const vers = new Map(g.paquets.map((p) => [p.nom, p.vers]));
    for (const f of manifestes) {
      const m = JSON.parse(readFileSync(f, "utf8"));
      for (const c of ["dependencies", "devDependencies"]) for (const n of Object.keys(m[c] ?? {})) if (vers.has(n)) m[c][n] = `^${vers.get(n)}`;
      writeFileSync(f, `${JSON.stringify(m, null, 2)}\n`);
    }
    const r = { nom: g.nom, installation: lancer(`${g.nom}-installation`, "install", "--no-frozen-lockfile").ok };
    if (r.installation) {
      const t = lancer(`${g.nom}-types`, "-r", "--no-bail", "--if-present", "typecheck");
      const types = erreursTypes(t.texte);
      const f = lancer(`${g.nom}-forme`, "exec", "eslint", ".", "-f", "json");
      let forme = [];
      try { forme = JSON.parse(f.sortie.slice(f.sortie.indexOf("["))).filter((x) => x.errorCount); } catch { forme = f.ok ? [] : [{ filePath: "(eslint ne démarre pas)", errorCount: 1 }]; }
      const e = lancer(`${g.nom}-essais`, "-r", "--no-bail", "--if-present", "test");
      const echecs = new Set([...e.texte.matchAll(/^(\S+) test: Failed/gm)].map((m) => m[1]));
      Object.assign(r, {
        types: types.erreurs || (t.ok ? 0 : 1), forme: forme.reduce((s, x) => s + x.errorCount, 0), essais: echecs.size || (e.ok ? 0 : 1),
        fichiers: new Set([...types.fichiers, ...forme.map((x) => x.filePath.replace(`${process.cwd()}/`, ""))]).size,
      });
    }
    console.log(JSON.stringify(r));
    resultats.push(r);
    writeFileSync(o.sortie, JSON.stringify(resultats, null, 2)); // un groupe qui dépasse le temps ne perd pas les précédents
    spawnSync("git", ["checkout", "-q", "--", "."]);
  }
  if (!liste.length) writeFileSync(o.sortie, "[]");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [commande, ...reste] = process.argv.slice(2);
  const o = {};
  for (let i = 0; i < reste.length; i += 2) o[reste[i].replace(/^--/, "")] = reste[i + 1];
  const lire = (f, defaut) => (f && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : defaut);
  if (commande === "choisir") await choisir(o);
  else if (commande === "essayer") essayer(o);
  else if (commande === "annoncer") {
    const choix = lire(o.choix, null);
    if (!choix) throw new Error("choix.json absent");
    let brut = null;
    try { brut = lire(o.resultats, null); } catch { /* illisible : « non essayée » */ }
    const d = annoncer({ resultats: relire(brut, choix), etat: lire(o.etat, {}), maintenant: new Date().toISOString(), partiel: Boolean(o.partiel) });
    console.log(d.messages.map((m) => m.texte).join("\n") || "rien de nouveau depuis la dernière fois");
    await envoyerMessages(d.messages);
    writeFileSync(o.sortie, JSON.stringify(d.etat, null, 2));
  } else { console.error("commandes : choisir | essayer | annoncer"); process.exitCode = 2; }
}
