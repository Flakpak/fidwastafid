#!/usr/bin/env node
// versions.mjs — SEC-AUTO-2, amendements 71 et 72 : compare chaque jour les versions EN SERVICE aux dernières versions publiées, lit les
// avis de sécurité directement dans les dépôts officiels et dans la base GitHub, et suit le registre docs/VERSIONS.md. Aucune dépendance.
// Le retard est jugé sans base de failles : c'est la protection principale. Une source illisible est une alerte, jamais « rien à signaler ».
//
//   relever   --lock f --node X --alpine X --caddy X --postgres X [--next X] --sortie releve.json     (réseau, lecture seule)
//   analyser  --releve f --etat f --maintenant ISO --interrupteur V --sortie decision.json            (aucun réseau)
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { interrupteur } from "./interrupteur.mjs";
import { alertesRegistre, bloquer, dateFr, decouper, joursEntre, lireDepot, serieDe, versionsDirectes } from "./registre.mjs";

export const DELAI_JOURS = 3;
const nombres = (v) => String(v).replace(/^[^\d]*/, "").split("-")[0].split(".").map(Number);
export const stable = (v) => /^v?\d+(\.\d+){1,2}$/.test(v);
export function comparer(a, b) {
  const [x, y] = [nombres(a), nombres(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  const [p, q] = [a, b].map((v) => String(v).includes("-"));
  return p === q ? 0 : p ? -1 : 1;
}
const tete = (v, n) => nombres(v).slice(0, n).join(".");

/**
 * `version` dans la plage d'un avis (« >= 15.5.0, <= 15.5.29 », « < 7.2 || >= 8, < 8.1 ») ? null = illisible. Les avis officiels sont
 * écrits à la main (« =>14.0 <14.2.25 », « >15.0.4 and <15.2.0 », « >= 16.0.0 < 16.3.? ») : une borne lue qui exclut la version suffit.
 */
export function dansPlage(version, plage, corrigee) {
  const ou = String(plage ?? "").split("||").map((s) => s.trim()).filter(Boolean);
  if (!ou.length) return null;
  const motif = /(>=|=>|<=|=<|>|<|=)?\s*v?(\d[\w.\-+]*)(?![\w.?*])/g;
  const resultats = ou.map((bloc) => {
    const bornes = [...bloc.matchAll(motif)].map(([, op = "=", v]) => [op.replace("=>", ">=").replace("=<", "<="), v]);
    // plage sans borne haute : la version corrigée la ferme
    if (bornes.length && bornes.every(([op]) => op[0] === ">") && /^\s*v?\d+(\.\d+)+\s*$/.test(corrigee ?? "")) bornes.push(["<", corrigee.trim()]);
    const tests = bornes.map(([op, v]) => { const c = comparer(version, v); return op === ">=" ? c >= 0 : op === "<=" ? c <= 0 : op === ">" ? c > 0 : op === "<" ? c < 0 : c === 0; });
    if (tests.includes(false)) return false;
    return !tests.length || bloc.replace(motif, "").replace(/\band\b|[\s,]/g, "") !== "" ? null : true;
  });
  return resultats.includes(true) ? true : resultats.includes(null) ? null : false;
}

/** Retard dans la série : { derniere, depuis, jours } ou null. `profondeur` 2 = même x.y ; 1 = même majeure (Node). */
export function retard({ service, publications, maintenant, profondeur = 2 }) {
  const manquees = Object.entries(publications)
    .filter(([v, d]) => stable(v) && d <= maintenant && tete(v, profondeur) === tete(service, profondeur) && comparer(v, service) > 0)
    .sort((a, b) => a[1].localeCompare(b[1]));
  if (!manquees.length) return null;
  const derniere = manquees.map(([v]) => v).sort(comparer).at(-1).replace(/^v/, "");
  return { derniere, depuis: manquees[0][1].slice(0, 10), jours: (new Date(maintenant) - new Date(manquees[0][1])) / 86_400_000, publiee: publications[derniere] ?? publications[`v${derniere}`] };
}

// Dépôts officiels des éléments exposés : leurs avis sont lus directement (les avis de Next.js du 15/12/2026 n'existaient que là).
export const DEPOTS_AVIS = {
  next: "vercel/next.js", react: "facebook/react", "react-dom": "facebook/react", zod: "colinhacks/zod", "better-auth": "better-auth/better-auth",
  sharp: "lovell/sharp", pg: "brianc/node-postgres", nanoid: "ai/nanoid", qrcode: "soldair/node-qrcode", node: "nodejs/node", caddy: "caddyserver/caddy",
  "@asteasolutions/zod-to-openapi": "asteasolutions/zod-to-openapi", tailscale: "tailscale/tailscale",
};
const NOMS_AVIS = { caddy: /caddyserver\/caddy/, node: /^node(\.js)?$/i, tailscale: /tailscale/i };
/** Sans correspondance dans la base npm des avis. */
const HORS_NPM = ["node", "caddy", "tailscale"];

/** Avis graves ou critiques qui touchent une version en service. Plage illisible : gardé, marqué « à vérifier ». */
export function avisTouchants({ nom, version, avis }) {
  const vus = new Map();
  for (const a of avis) {
    if (!["high", "critical"].includes(a.severity)) continue;
    const lignes = (a.vulnerabilities ?? []).filter((v) => (NOMS_AVIS[nom] ? NOMS_AVIS[nom].test(v.package?.name ?? "") : v.package?.name === nom));
    const touchees = lignes.map((v) => ({ v, dedans: dansPlage(version, v.vulnerable_version_range, v.patched_versions) })).filter((x) => x.dedans !== false);
    if (!touchees.length) continue;
    // une version corrigée de la même majeure, déjà atteinte : l'avis est réglé, même si une autre ligne est trop large (« < 16.3.3 »)
    const deLaMajeure = lignes.map((v) => String(v.patched_versions ?? v.first_patched_version ?? "").trim()).filter((c) => /^v?\d+(\.\d+)+$/.test(c) && serieDe(c) === serieDe(version));
    if (deLaMajeure.length && deLaMajeure.every((c) => comparer(version, c) >= 0)) continue;
    const corrigees = touchees.flatMap(({ v }) => String(v.patched_versions ?? v.first_patched_version?.identifier ?? v.first_patched_version ?? "").match(/\d+(\.\d+)+/g) ?? []);
    const serie = corrigees.filter((c) => serieDe(c) === serieDe(version)).sort(comparer)[0];
    vus.set(a.ghsa_id, { id: a.ghsa_id, cve: a.cve_id ?? null, sev: a.severity, corrigee: serie ?? corrigees.sort(comparer)[0] ?? null, majeure: !serie && corrigees.length > 0, incertain: touchees.every((x) => x.dedans === null) });
  }
  return [...vus.values()];
}

const RECONSTRUITS = { node: "site", alpine: "site", caddy: "caddy" };
const NOMS = { node: "Node (image du site)", alpine: "Alpine (image du site)", caddy: "Caddy", postgres: "PostgreSQL" };

export function analyser({ releve, registre, etat: ancien, maintenant, valeurInterrupteur, refusees = [], fusions = [] }) {
  const etat = JSON.parse(JSON.stringify(ancien ?? {}));
  etat.alertes ??= {}; etat.reconstructions ??= {}; etat.majeures ??= {};
  const jour = maintenant.slice(0, 10);
  const inter = interrupteur(valeurInterrupteur, maintenant);
  const messages = [];
  if (inter.message && etat.interrupteur !== jour) messages.push({ type: "interrupteur", texte: inter.message });
  etat.interrupteur = jour;

  const actives = new Map(); // clé → { texte, tousLes (jours), fin }
  const illisibles = [...(releve.erreurs ?? [])];
  const reconstruire = { site: false, caddy: false };
  const majeures = [];
  const exposes = new Map();
  for (const e of registre.elements) for (const r of e.reperes) if (/^(npm|outil|image):/.test(r)) exposes.set(r.replace(/^(npm|outil):/, "").replace(/(.)@[^@]*$/, "$1"), e);

  for (const [nom, x] of Object.entries(releve.elements)) {
    const e = exposes.get(nom);
    // un paquet de types n'est jamais exécuté
    const expose = nom === "alpine" || (e?.expose === "oui" && !nom.startsWith("@types/"));
    const titre = NOMS[nom] ?? nom;
    if (!x.publications) { illisibles.push(`versions publiées de ${titre}`); continue; }
    if (!x.service?.length) { illisibles.push(`version en service de ${titre}`); continue; }
    for (const service of x.serieSeulement ? [] : x.service) {
      const r = retard({ service, publications: x.publications, maintenant, profondeur: nom === "node" || nom === "postgres" ? 1 : 2 });
      if (r && r.jours > DELAI_JOURS) {
        if (expose || nom === "postgres") actives.set(`retard|${nom}|${service}`, { tousLes: expose ? 1 : 7, nom: `${titre} ${service}`, texte: `• **${titre}** : ${service} en service, ${r.derniere} publiée ; retard depuis le ${dateFr(r.depuis)} (${Math.floor(r.jours)} jours) ; exposé : ${expose ? "oui" : "non"}` });
        const cible = RECONSTRUITS[nom];
        if (cible && inter.nouveaux && (new Date(maintenant) - new Date(r.publiee ?? r.depuis)) / 86_400_000 >= DELAI_JOURS) {
          const cle = `${nom}@${r.derniere}`;
          const t = etat.reconstructions[cle];
          if (!refusees.includes(cle) && (!t || (t.nombre < 3 && new Date(maintenant) - new Date(t.derniere) >= 86_400_000))) {
            reconstruire[cible] = true;
            etat.reconstructions[cle] = { derniere: maintenant, nombre: (t?.nombre ?? 0) + 1 };
          }
        }
      }
    }
    // majeure publiée que le registre ne connaît pas encore : elle doit y être inscrite (étude sous 30 jours)
    const derniere = Object.keys(x.publications).filter(stable).sort(comparer).at(-1)?.replace(/^v/, "");
    if (derniere && e && !["alpine", "node"].includes(nom)) {
      const connues = [...(e.derniere.match(/\d+(\.\d+)*/g) ?? []), ...x.service].map(serieDe);
      if (!connues.includes(serieDe(derniere))) actives.set(`majeure|${nom}|${serieDe(derniere)}`, { tousLes: 7, nom: `${nom} ${derniere}`, texte: `• **${nom} ${derniere}** : nouvelle version majeure publiée, absente du registre ; en service : ${x.service.join(", ")}. À étudier sous 30 jours.` });
    }
    // avis de sécurité : dépôt officiel ET base GitHub
    if (expose && nom !== "alpine") {
      const depot = releve.avis?.[DEPOTS_AVIS[nom]];
      if (DEPOTS_AVIS[nom] && !Array.isArray(depot)) illisibles.push(`avis de sécurité de ${titre} (${DEPOTS_AVIS[nom]})`);
      if (!DEPOTS_AVIS[nom]) illisibles.push(`avis de ${titre} : dépôt officiel inconnu (DEPOTS_AVIS)`);
      const globaux = releve.avisGlobaux?.[nom];
      if (releve.avisGlobaux && !Array.isArray(globaux) && !HORS_NPM.includes(nom)) illisibles.push(`base des avis GitHub pour ${titre}`);
      for (const service of x.service) for (const a of avisTouchants({ nom, version: service, avis: [...(globaux ?? []), ...(Array.isArray(depot) ? depot : [])] })) {
        const planifie = a.majeure && e.limiteIso && joursEntre(jour, e.limiteIso) >= 0;
        actives.set(`avis|${nom}|${a.id}`, {
          tousLes: planifie ? 7 : 1, nom: `${titre} — ${a.id}`,
          texte: `• **${titre} ${service}** — ${a.cve ?? a.id} (${a.sev === "critical" ? "critique" : "grave"}) : ${a.incertain ? "plage illisible, à vérifier" : a.majeure ? `corrigée seulement dans une version majeure (${a.corrigee})${planifie ? `, prévue au plus tard le ${dateFr(e.limiteIso)}` : ""}` : a.corrigee ? `corrigée en ${a.corrigee}` : "aucun correctif publié"}`,
        });
        // essai lancé une seule fois par version corrigée, et seulement en MARCHE
        if (a.majeure && inter.nouveaux && etat.majeures[nom] !== a.corrigee) { majeures.push(nom); etat.majeures[nom] = a.corrigee; }
      }
    }
  }

  // première alerte tout de suite, rappel selon le cas, message de fin ; rien n'est conclu d'une source illisible
  const lignes = { premiere: [], rappel: [], fin: [] };
  for (const [cle, a] of actives) {
    const c = etat.alertes[cle];
    if (!c) { lignes.premiere.push(a.texte); etat.alertes[cle] = { derniere: jour, nom: a.nom }; }
    else if (joursEntre(c.derniere, jour) >= a.tousLes) { lignes.rappel.push(a.texte); c.derniere = jour; }
  }
  for (const [cle, c] of Object.entries(etat.alertes)) {
    if (actives.has(cle)) continue;
    const nom = cle.split("|")[1];
    const x = releve.elements[nom];
    const muet = !x?.publications || !x.service?.length || (cle.startsWith("avis|") && (!Array.isArray(releve.avis?.[DEPOTS_AVIS[nom]]) || (releve.avisGlobaux && !HORS_NPM.includes(nom) && !Array.isArray(releve.avisGlobaux[nom]))));
    if (muet && (registre.elements.some((e) => e.reperes.some((r) => r.includes(`:${nom}@`))) || NOMS[nom])) continue;
    lignes.fin.push(`• ${c.nom}`);
    delete etat.alertes[cle];
  }
  messages.push(...decouper("version", `🚨 **Versions : ${lignes.premiere.length} point(s) à traiter**`, lignes.premiere));
  messages.push(...decouper("version-rappel", "🔁 **Versions : toujours à traiter**", lignes.rappel));
  messages.push(...decouper("version-fin", "✅ **Versions : réglé**", lignes.fin));
  if (illisibles.length && etat.illisibles !== jour) messages.push({ type: "source", texte: `⚠️ **Contrôle des versions INCOMPLET aujourd'hui** : ${[...new Set(illisibles)].join(" ; ")}. Aucune conclusion pour ces points.` });
  if (illisibles.length) etat.illisibles = jour;

  const reg = alertesRegistre({ registre, etat: etat.registre, maintenant, sources: releve.sources ?? [] });
  etat.registre = reg.etat;
  messages.push(...reg.messages);

  // PR fusionnées par exception pendant qu'une échéance est dépassée : jamais discrètes
  etat.exceptions ??= [];
  const nouvelles = fusions.filter((p) => !etat.exceptions.includes(p.numero)).map((p) => ({ ...p, r: bloquer({ registre, maintenant: p.date, titre: p.titre, corps: p.corps, auteur: p.auteur }) })).filter((p) => p.r.bloque || p.r.exception);
  if (nouvelles.length) messages.push({ type: "exception", texte: `📌 **Fusionné malgré une échéance dépassée**\n${nouvelles.map((p) => `• PR ${p.numero} — ${p.titre.slice(0, 80)} : ${p.r.bloque ? "RÈGLE NON RESPECTÉE" : p.r.exception}${p.r.motif ? ` (${p.r.motif.slice(0, 120)})` : ""}`).join("\n")}` });
  etat.exceptions = [...etat.exceptions, ...nouvelles.map((p) => p.numero)].slice(-200);

  if (new Date(maintenant).getUTCDay() === 1 && etat.semaine !== jour) {
    etat.semaine = jour;
    const attente = Object.entries(etat.alertes).map(([, c]) => c.nom);
    messages.push({ type: "resume-versions", texte: [
      `📋 **Versions, résumé de la semaine** (interrupteur : ${inter.etat})`,
      `En service : ${Object.entries(releve.elements).filter(([n]) => n === "alpine" || n === "postgres" || exposes.get(n)?.expose === "oui").map(([n, x]) => `${NOMS[n] ?? n} ${x.service?.join("/") || "?"}`).join(", ")}`,
      `Installées seules : ${(etat.installees ?? []).filter((i) => joursEntre(i.date, jour) <= 7).map((i) => i.nom).join(", ") || "aucune"}`,
      `Refusées : ${refusees.join(", ") || "aucune"}`,
      `En attente : ${attente.join(", ") || "rien"}`,
    ].join("\n") });
  }
  return { messages, etat, reconstruire, majeures: [...new Set(majeures)], interrupteur: inter, incomplet: illisibles.length > 0 };
}

// ── relevé (réseau) ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const executer = promisify(execFile);
const enJson = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(30_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const enTexte = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(30_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return (await r.text()).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " "); };
const gh = async (chemin) => JSON.parse((await executer("gh", ["api", chemin], { maxBuffer: 1 << 28 })).stdout);
const publicationsGh = async (depot, motif) => Object.fromEntries((await gh(`repos/${depot}/releases?per_page=100`)).filter((r) => !r.prerelease && !r.draft && motif.test(r.tag_name)).map((r) => [motif.exec(r.tag_name)[1], r.published_at]));
export const publicationsNpm = async (nom) => { const { created, modified, ...t } = (await enJson(`https://registry.npmjs.org/${nom.replace("/", "%2f")}`)).time; return Object.fromEntries(Object.entries(t).filter(([v]) => stable(v))); };
const MOIS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
export function dateAnglaise(t) {
  const m = /([A-Za-z]{3,})\.? (\d{1,2}),? (\d{4})/.exec(t ?? "");
  const i = m ? MOIS.findIndex((x) => x.startsWith(m[1].toLowerCase())) : -1;
  return i < 0 ? null : `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** Outils sans version lue dans une image : la série vient du registre, seule une nouvelle majeure est cherchée. */
const OUTILS = { docker: ["moby/moby", /^(?:docker-)?v(\d+\.\d+\.\d+)$/], tailscale: ["tailscale/tailscale", /^v(\d+\.\d+\.\d+)$/], cosign: ["sigstore/cosign", /^v(\d+\.\d+\.\d+)$/], gosu: ["tianon/gosu", /^v?(\d+\.\d+)$/], xcaddy: ["caddyserver/xcaddy", /^v(\d+\.\d+\.\d+)$/], age: ["FiloSottile/age", /^v(\d+\.\d+\.\d+)$/], pnpm: ["pnpm/pnpm", /^v(\d+\.\d+\.\d+)$/] };

async function relever(o) {
  const elements = {}, avis = {}, avisGlobaux = {}, sources = [], erreurs = [];
  const registre = lireDepot();
  const essayer = async (f, siEchec) => { try { return await f(); } catch (e) { siEchec(String(e.message).split("\n")[0].slice(0, 120)); return undefined; } };
  const directes = versionsDirectes(readFileSync(o.lock, "utf8").replace(/\r/g, ""));
  if (!directes.size) erreurs.push("pnpm-lock.yaml du commit en service illisible");
  const taches = [];
  for (const [nom, versions] of directes) {
    elements[nom] = { service: nom === "next" && o.next ? [o.next] : [...versions] };
    taches.push(async () => { elements[nom].publications = await essayer(() => publicationsNpm(nom), () => {}); });
  }
  const image = (nom, service, f) => { elements[nom] = { service: service ? [String(service).replace(/^v/, "")] : [] }; taches.push(async () => { elements[nom].publications = await essayer(f, () => {}); }); };
  const alpine = enJson("https://alpinelinux.org/releases.json").catch(() => null);
  const node = enJson("https://nodejs.org/dist/index.json").catch(() => null);
  image("node", o.node, async () => Object.fromEntries((await node).map((v) => [v.version, `${v.date}T00:00:00Z`])));
  image("alpine", o.alpine, async () => Object.fromEntries((await alpine).release_branches.flatMap((b) => (b.releases ?? []).map((r) => [r.version, `${r.date}T00:00:00Z`]))));
  image("caddy", o.caddy, () => publicationsGh("caddyserver/caddy", /^v(\d+\.\d+\.\d+)$/));
  image("postgres", o.postgres, async () => { const l = await enJson("https://www.postgresql.org/versions.json"); return Object.fromEntries(l.map((v) => [`${v.major}.${v.latestMinor}`, `${v.relDate}T00:00:00Z`])); });
  for (const [nom, [depot, motif]] of Object.entries(OUTILS)) {
    const serie = registre.elements.flatMap((e) => (e.reperes.some((r) => r.startsWith(`outil:${nom}`)) ? [e.service.match(/\d+(\.\d+)+/)?.[0]] : []))[0];
    if (serie) { image(nom, serie, () => publicationsGh(depot, motif)); elements[nom].serieSeulement = true; }
  }
  for (const depot of new Set(Object.values(DEPOTS_AVIS))) taches.push(async () => { avis[depot] = await essayer(() => gh(`repos/${depot}/security-advisories?state=published&per_page=100`), () => {}); });
  for (const nom of Object.keys(DEPOTS_AVIS)) if (elements[nom] && !HORS_NPM.includes(nom)) taches.push(async () => {
    avisGlobaux[nom] = await essayer(async () => (await Promise.all(elements[nom].service.map((v) => gh(`advisories?ecosystem=npm&per_page=100&affects=${encodeURIComponent(`${nom}@${v}`)}`)))).flat(), () => {});
  });
  // fins de support relues à la source, quand elle est lisible par un programme
  const fin = (element, f) => taches.push(async () => { const d = await essayer(f, () => {}); sources.push(d ? { element, ok: true, fin: d } : { element, ok: false }); });
  fin("Next.js", async () => dateAnglaise(/Next\.js 15 through ([A-Z][a-z]+\.? \d{1,2}, \d{4})/.exec(await enTexte("https://nextjs.org/support-policy"))?.[1]));
  fin("Node", async () => (await enJson("https://raw.githubusercontent.com/nodejs/Release/main/schedule.json")).v24.end);
  fin("PostgreSQL", async () => (await enJson("https://www.postgresql.org/versions.json")).find((v) => v.major === "17").eolDate);
  for (const [element, serie] of [["Alpine (Caddy)", "v3.24"], ["Image du NAS (Alpine)", null]]) {
    const s = serie ?? `v${registre.elements.find((e) => e.element === element)?.reperes.map((r) => /alpine:([\d.]+)/.exec(r)?.[1]).find(Boolean)}`;
    fin(element, async () => (await alpine).release_branches.find((b) => b.rel_branch === s).eol_date);
  }
  // quelques requêtes à la fois
  const file = [...taches];
  await Promise.all(Array.from({ length: 8 }, async () => { while (file.length) await file.shift()(); }));
  writeFileSync(o.sortie, JSON.stringify({ date: new Date().toISOString(), elements, avis, avisGlobaux, sources, erreurs }));
  console.log(`${Object.values(elements).filter((e) => e.publications).length}/${Object.keys(elements).length} éléments relevés, ${Object.values(avis).filter(Array.isArray).length}/${new Set(Object.values(DEPOTS_AVIS)).size} dépôts d'avis lus, ${sources.filter((s) => s.ok).length}/${sources.length} fins de support relues`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [commande, ...reste] = process.argv.slice(2);
  const o = {};
  for (let i = 0; i < reste.length; i += 2) o[reste[i].replace(/^--/, "")] = reste[i + 1];
  const lire = (f, defaut) => (f && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : defaut);
  if (commande === "relever") await relever(o);
  else if (commande === "analyser") {
    const complet = lire(o.etat, {});
    // installées par maj-auto.yml, dont l'état est à part
    if (o.installees) complet.versions = { ...complet.versions, installees: lire(o.installees, {}).installees ?? [] };
    const d = analyser({ releve: lire(o.releve, { elements: {}, erreurs: ["relevé des versions absent"] }), registre: lireDepot(), etat: complet.versions, maintenant: o.maintenant, valeurInterrupteur: o.interrupteur, refusees: lire(o.refusees, []), fusions: lire(o.fusions, []) });
    writeFileSync(o.sortie, JSON.stringify(d, null, 2));
    console.log(d.messages.map((m) => m.texte).join("\n\n") || "rien à signaler");
  } else { console.error("commandes : relever | analyser"); process.exitCode = 2; }
}
