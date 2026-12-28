#!/usr/bin/env node
// registre.mjs — registre des versions docs/VERSIONS.md (amendement 72) : lecture, essai de complétude, alertes, blocage. Aucune
// dépendance. Le registre est la seule source des échéances ; tout est en fonctions pures, essayées avec des dates simulées.
//
//   controler                                  registre complet et cohérent avec le dépôt (essai « qualite »)
//   resume     --maintenant ISO                résumé lisible
//   bloquer    --maintenant ISO --titre T --corps F --ajouts F    échéance dépassée : une nouvelle fonction ne passe pas
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const COLONNES = ["element", "reperes", "expose", "service", "derniere", "fin", "source", "echeance", "etat"];
const JOUR = 86_400_000;
const TYPES = ["npm", "image", "action", "outil", "transitif", "service"];

/** « 31/01/2027 » → « 2027-01-31 », ou null si ce n'est pas une date réelle. */
export function dateIso(texte) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(texte).trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
export const dateFr = (iso) => iso.slice(0, 10).split("-").reverse().join("/");
/** Jours entiers de `a` à `b` (dates ISO). */
export const joursEntre = (a, b) => Math.round((new Date(`${b.slice(0, 10)}T00:00:00Z`) - new Date(`${a.slice(0, 10)}T00:00:00Z`)) / JOUR);
/** Série d'une version : majeure, ou 0.mineure. « 15.5.31 » → « 15 », « 0.35.6 » → « 0.35 ». */
export function serieDe(version) {
  const [a, b] = String(version).replace(/^[v^~>=\s]+/, "").split(/[.\-+]/);
  return a === "0" ? `0.${b ?? "0"}` : a;
}

function tableau(texte, titre) {
  const debut = texte.indexOf(`\n## ${titre}\n`);
  if (debut < 0) return null;
  const suite = texte.slice(debut + titre.length + 5);
  const fin = suite.indexOf("\n## ");
  const lignes = (fin < 0 ? suite : suite.slice(0, fin)).split("\n").filter((l) => l.startsWith("|"));
  return lignes.slice(2).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
}
const codes = (cellule) => [...cellule.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/** Lit docs/VERSIONS.md. Toute anomalie de forme est dans `erreurs` : jamais ignorée. */
export function lireRegistre(texte) {
  const erreurs = [];
  const t = { elements: tableau(texte, "Éléments"), ignores: tableau(texte, "Versions ignorées"), reports: tableau(texte, "Reports") };
  for (const [k, v] of Object.entries(t)) if (!v) erreurs.push(`tableau « ${k} » absent`);
  const elements = (t.elements ?? []).map((c) => {
    const e = Object.fromEntries(COLONNES.map((nom, i) => [nom, c[i] ?? ""]));
    const nom = e.element || "(sans nom)";
    if (c.length !== COLONNES.length) erreurs.push(`${nom} : ${c.length} colonnes au lieu de ${COLONNES.length}`);
    for (const k of COLONNES) if (!e[k]) erreurs.push(`${nom} : « ${k} » vide`);
    e.reperes = codes(e.reperes);
    if (!e.reperes.length) erreurs.push(`${nom} : aucun repère`);
    for (const r of e.reperes) if (!TYPES.includes(r.split(":")[0])) erreurs.push(`${nom} : repère inconnu ${r}`);
    if (e.expose !== "oui" && e.expose !== "non") erreurs.push(`${nom} : exposé doit être « oui » ou « non »`);
    if (!/^https:\/\//.test(e.source)) erreurs.push(`${nom} : source officielle absente`);
    e.echeanceIso = dateIso(e.echeance);
    if (!e.echeanceIso) erreurs.push(`${nom} : échéance absente ou illisible (« ${e.echeance} »)`);
    e.finIso = dateIso(e.fin);
    if (!e.finIso && /\d+\/\d+|\d{4}/.test(e.fin)) erreurs.push(`${nom} : fin de support illisible (« ${e.fin} »)`);
    return e;
  });
  const parNom = new Map();
  for (const e of elements) { if (parNom.has(e.element)) erreurs.push(`${e.element} : deux lignes`); parNom.set(e.element, e); }
  const ignores = (t.ignores ?? []).map((c) => ({ paquet: codes(c[0] ?? "")[0] ?? "", versions: c[1], element: c[2], raison: c[3] }));
  for (const i of ignores) {
    if (!i.paquet || !i.raison) erreurs.push(`version ignorée sans paquet ou sans raison : ${i.paquet || "?"}`);
    if (!parNom.has(i.element)) erreurs.push(`${i.paquet} : ignoré, mais l'élément « ${i.element} » n'est pas au registre`);
  }
  const reports = (t.reports ?? []).map((c) => ({ element: c[0], inscrit: dateIso(c[1] ?? ""), raison: c[2], limite: dateIso(c[3] ?? ""), accord: dateIso(c[4] ?? "") }));
  for (const r of reports) {
    if (!parNom.has(r.element)) erreurs.push(`report de « ${r.element} » : élément absent du registre`);
    if (!r.inscrit || !r.raison || !r.limite || !r.accord) erreurs.push(`report de « ${r.element} » : inscription, raison, date limite et accord de Kamel sont obligatoires`);
  }
  for (const e of elements) {
    const siens = reports.filter((r) => r.element === e.element);
    if (siens.length > 1) erreurs.push(`${e.element} : second report refusé (un seul est possible, amendement 72)`);
    // un report incomplet ne repousse rien
    const valable = siens.length === 1 && siens[0].limite && siens[0].accord && siens[0].raison ? siens[0] : null;
    e.report = valable;
    e.limiteIso = valable ? valable.limite : e.echeanceIso;
  }
  return { elements, ignores, reports, erreurs };
}

// ── ce que le dépôt utilise vraiment ─────────────────────────────────────────────────────────────────────────────────────────
/** Versions installées par paquet (pnpm-lock.yaml, partie « importers ») : Map nom → Set(version). */
export function versionsDirectes(lock) {
  const vus = new Map();
  const partie = lock.split(/^importers:\n/m)[1]?.split(/^packages:\n/m)[0] ?? "";
  for (const m of partie.matchAll(/^ {6}'?([^\s':][^':\n]*)'?:\n {8}specifier: ([^\n]+)\n {8}version: ([^\n]+)/gm)) {
    const version = m[3].replace(/\(.*$/, "").replace(/'/g, "");
    if (/^(link|file|workspace):/.test(version)) continue;
    if (!vus.has(m[1])) vus.set(m[1], new Set());
    vus.get(m[1]).add(version);
  }
  return vus;
}
/** Tous les paquets installés, directs ou non : Set « nom@série ». */
export const paquetsInstalles = (lock) => new Set([...(lock.split(/^packages:\n/m)[1]?.split(/^snapshots:\n/m)[0] ?? "").matchAll(/^ {2}'?((?:@[^/\s]+\/)?[^@\s']+)@([^\s':(]+)'?:$/gm)].map((m) => `${m[1]}@${serieDe(m[2])}`));
/** Règles `ignore` de dependabot.yml (écosystème npm et autres) : noms des paquets. */
export const ignoresDependabot = (yml) =>
  yml.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n").split(/^\s+ignore:\s*$/m).slice(1)
    .flatMap((bloc) => [...bloc.split(/^ {2}- package-ecosystem/m)[0].matchAll(/- dependency-name:\s*["']?([^"'\s]+)/g)].map((m) => m[1]));

/** Repères utilisés par le dépôt : Map repère → fichiers. `lire(f)` rend le texte d'un fichier. */
export function decouvrir(fichiers, lire) {
  const vus = new Map();
  const noter = (repere, f) => { if (!vus.has(repere)) vus.set(repere, []); vus.get(repere).push(f); };
  const image = (brut, f, etapes) => {
    const nom = brut.replace(/^["']|["']$/g, "").replace(/@sha256:[0-9a-f]+$/, "").replace(/^docker\.io\/(library\/)?/, "");
    if (!nom || etapes?.has(nom) || nom === "scratch" || nom.includes("$") || /^ghcr\.io\/flakpak\//.test(nom) || /^fws-/.test(nom)) return;
    noter(`image:${nom}`, f);
  };
  for (const f of fichiers) {
    const base = f.split("/").pop();
    if (/^Dockerfile/.test(base)) {
      const t = lire(f);
      const args = Object.fromEntries([...t.matchAll(/^ARG\s+(\w+)=(\S+)/gm)].map((m) => [m[1], m[2]]));
      const etapes = new Set([...t.matchAll(/^FROM\s+.*?\sAS\s+(\S+)/gim)].map((m) => m[1]));
      for (const m of t.matchAll(/^FROM\s+(?:--\S+\s+)*(\S+)/gim)) image(m[1].replace(/\$\{?(\w+)\}?/g, (tout, n) => args[n] ?? tout), f, etapes);
      for (const m of t.matchAll(/\/(gosu|xcaddy)(?:\/cmd\/\w+)?@v?([\d.]+)|^ARG (XCADDY)_VERSION=v?([\d.]+)/gm)) noter(`outil:${(m[1] ?? m[3]).toLowerCase()}@${serieDe(m[2] ?? m[4])}`, f);
    } else if (/^\.github\/workflows\/.*\.ya?ml$/.test(f)) {
      const t = lire(f);
      for (const m of t.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#./][^\s@]*)@(\S+)(?:\s*#\s*(v[\d.]+))?/gm)) noter(`action:${m[1]}@${serieDe(m[3] ?? m[2])}`, f);
      for (const m of t.matchAll(/^[ \t]*image:[ \t]+(\S+)/gm)) image(m[1], f);
    } else if (/^ops\/.*compose.*\.ya?ml$/.test(f)) {
      for (const m of lire(f).matchAll(/^[ \t]*image:[ \t]+(\S+)/gm)) image(m[1], f);
    } else if (f === "package.json") {
      const p = JSON.parse(lire(f)).packageManager;
      if (p) noter(`outil:${p.split("@")[0]}@${serieDe(p.split("@")[1])}`, f);
    } else if (f === "pnpm-lock.yaml") {
      for (const [nom, versions] of versionsDirectes(lire(f))) for (const v of versions) noter(`npm:${nom}@${serieDe(v)}`, f);
    } else if (f === "ops/caddy/version.env") {
      noter(`outil:caddy@${serieDe(/^CADDY_SERIE=(.+)$/m.exec(lire(f))[1])}`, f);
    } else if (/^ops\/vps\/(provision\.sh|cosign-version\.env)$/.test(f)) {
      for (const m of lire(f).matchAll(/^([A-Z]+)_VERSION=v?(\d[\d.]*)$/gm)) noter(`outil:${m[1].toLowerCase()}@${serieDe(m[2])}`, f);
    }
  }
  return vus;
}

/** Registre et dépôt d'accord ? Rend la liste des erreurs (vide = réussi). */
export function controler({ registre, decouverts, ignores, transitifs }) {
  const erreurs = [...registre.erreurs];
  const connus = new Map();
  for (const e of registre.elements) for (const r of e.reperes) {
    if (connus.has(r)) erreurs.push(`${r} : dans deux éléments (${connus.get(r)}, ${e.element})`);
    connus.set(r, e.element);
  }
  for (const [r, fichiers] of decouverts) if (!connus.has(r)) erreurs.push(`${r} (${[...new Set(fichiers)].slice(0, 2).join(", ")}) : absent du registre docs/VERSIONS.md`);
  // un repère vérifiable qui n'existe plus dans le dépôt : la ligne ment
  for (const [r, element] of connus) if (/^(npm|image|action|transitif):/.test(r) && !decouverts.has(r) && !transitifs?.has(r.slice(10))) erreurs.push(`${element} : ${r} n'est plus utilisé par le dépôt`);
  const inscrits = new Set(registre.ignores.map((i) => i.paquet));
  for (const p of ignores) if (!inscrits.has(p)) erreurs.push(`${p} : ignoré dans dependabot.yml sans ligne au registre`);
  for (const p of inscrits) if (!ignores.includes(p)) erreurs.push(`${p} : inscrit comme ignoré, mais dependabot.yml ne l'ignore pas`);
  return erreurs;
}

// ── échéances ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Un message Discord a une taille limite : les lignes sont réparties sur plusieurs messages, aucune n'est perdue. */
export function decouper(type, titre, lignes, max = 1750) {
  const sortie = [];
  let bloc = "";
  for (const l of lignes.map((x) => x.slice(0, max - 200))) {
    if (bloc && (titre + bloc + l).length > max) { sortie.push(bloc); bloc = ""; }
    bloc += `\n${l}`;
  }
  if (bloc) sortie.push(bloc);
  return sortie.map((b, i) => ({ type, texte: `${titre}${sortie.length > 1 ? ` (${i + 1}/${sortie.length})` : ""}${b}` }));
}

export const enRetard = (registre, maintenant) => registre.elements.filter((e) => e.limiteIso && joursEntre(e.limiteIso, maintenant) > 0);

/**
 * Alertes du jour. Fin de support : à 90, 60 et 30 jours, puis chaque semaine. Échéance dépassée : chaque jour. Le 1er du mois : résumé.
 * `etat` (gardé d'un jour à l'autre) : { [élément]: { fin, palier, derniere } , mois }. Un passage manqué ne perd aucun palier.
 */
export function alertesRegistre({ registre, etat: ancien, maintenant, sources = [] }) {
  const etat = JSON.parse(JSON.stringify(ancien ?? {}));
  etat.elements ??= {};
  const jour = maintenant.slice(0, 10);
  const lignes = { retard: [], fin: [] };
  for (const e of registre.elements) {
    const s = (etat.elements[e.element] ??= {});
    const retard = e.limiteIso ? joursEntre(e.limiteIso, jour) : 0;
    if (retard > 0) {
      if (s.retard !== jour) lignes.retard.push(`• **${e.element}** (${e.service}) : échéance du ${dateFr(e.limiteIso)} dépassée de ${retard} jour(s)${e.report ? ", report déjà utilisé" : ""} ; exposé : ${e.expose}`);
      s.retard = jour;
    } else delete s.retard;
    if (!e.finIso) continue;
    if (s.fin !== e.finIso) { s.fin = e.finIso; delete s.palier; delete s.derniere; } // nouvelle version : on repart de zéro
    const reste = joursEntre(jour, e.finIso);
    const palier = reste <= 30 ? 30 : reste <= 60 ? 60 : reste <= 90 ? 90 : null;
    if (palier === null) continue;
    const nouveau = s.palier === undefined || palier < s.palier;
    const hebdo = palier === 30 && s.derniere && joursEntre(s.derniere, jour) >= 7;
    if (!nouveau && !hebdo) continue;
    s.palier = palier; s.derniere = jour;
    lignes.fin.push(`• **${e.element}** (${e.service}) : ${reste >= 0 ? `plus maintenu dans ${reste} jour(s)` : `PLUS MAINTENU depuis ${-reste} jour(s)`} (${e.fin}) ; remplacement prévu au plus tard le ${e.limiteIso ? dateFr(e.limiteIso) : "?"}`);
  }
  for (const nom of Object.keys(etat.elements)) if (!registre.elements.some((e) => e.element === nom)) delete etat.elements[nom];
  const messages = [];
  if (registre.erreurs.length) messages.push({ type: "registre", texte: `⚠️ **Registre des versions illisible** : ${registre.erreurs.slice(0, 5).join(" ; ")}` });
  messages.push(...decouper("echeance", "⛔ **Échéance dépassée : aucune nouvelle fonction ne peut être mise en ligne**", lignes.retard));
  messages.push(...decouper("fin-support", "📅 **Fin de support proche**", lignes.fin));
  // sources : [{ element, ok, fin }] ; une source muette n'est jamais un silence, et la date du registre reste valable
  const muettes = sources.filter((s) => !s.ok).map((s) => s.element);
  const ecarts = sources.filter((s) => s.ok && s.fin && s.fin !== registre.elements.find((e) => e.element === s.element)?.finIso);
  if (ecarts.length) messages.push({ type: "source", texte: `⚠️ **Fin de support changée à la source** : ${ecarts.map((s) => `${s.element} : ${dateFr(s.fin)}`).join(" ; ")}. Registre à corriger.` });
  if (muettes.length && etat.muettes !== jour) messages.push({ type: "source", texte: `⚠️ **Fin de support non vérifiée aujourd'hui** (source injoignable ou illisible) : ${muettes.join(", ")}. Les dates du registre restent appliquées.` });
  if (muettes.length) etat.muettes = jour; else delete etat.muettes;
  if (jour.endsWith("-01") || (etat.mois && etat.mois < jour.slice(0, 7))) {
    if (etat.mois !== jour.slice(0, 7)) messages.push({ type: "resume-registre", texte: resumer(registre, jour) });
    etat.mois = jour.slice(0, 7);
  }
  etat.mois ??= jour.slice(0, 7);
  return { messages, etat };
}

export function resumer(registre, maintenant) {
  const jour = maintenant.slice(0, 10);
  const retard = enRetard(registre, jour);
  const attendus = registre.elements.filter((e) => !retard.includes(e) && !/^à jour/.test(e.etat));
  const prochains = registre.elements.filter((e) => e.limiteIso && !retard.includes(e)).sort((a, b) => a.limiteIso.localeCompare(b.limiteIso)).slice(0, 8);
  return [
    `🗂️ **Versions au ${dateFr(jour)}** : ${registre.elements.length - retard.length - attendus.length} à jour, ${attendus.length} à remplacer avant leur échéance, ${retard.length} en retard`,
    ...(retard.length ? [`En retard : ${retard.map((e) => `${e.element} (${dateFr(e.limiteIso)})`).join(", ")}`] : []),
    `Prochaines échéances : ${prochains.map((e) => `${e.element} ${dateFr(e.limiteIso)}`).join(" ; ")}`,
  ].join("\n");
}

// ── blocage des nouvelles fonctions ──────────────────────────────────────────────────────────────────────────────────────────
/** Ce qui passe toujours, d'après le type en tête du titre de la PR. Tout autre titre, ou aucun type, est une nouvelle fonction. */
export const TYPES_LIBRES = { fix: "correctif", secu: "sécurité", deps: "montée de version", source: "source en panne", revert: "retour arrière", docs: "documentation", test: "essais" };
// Ce que seule une nouvelle fonction ajoute : une page ou une route du site, une migration, une source de collecte.
const NOUVEAUTE = /^(apps\/web\/src\/app\/.*\/?(page|route)\.tsx?|packages\/db\/migrations[\w-]*\/.*\.sql|apps\/pipeline\/scraper-[^/]+\.mjs)$/;

/**
 * Une PR passe-t-elle ? Échéance dépassée : seuls les types libres passent, avec une ligne « Dette : <raison> » dans la description,
 * et sans fichier nouveau qui trahit une fonction. L'exception est écrite dans le contrôle et répétée sur Discord le lendemain.
 */
export function bloquer({ registre, maintenant, titre, corps = "", ajouts = [], auteur = "" }) {
  if (registre.erreurs.length) return { bloque: true, raison: `registre illisible : ${registre.erreurs[0]}` };
  const retard = enRetard(registre, maintenant);
  if (!retard.length) return { bloque: false, raison: "aucune échéance dépassée" };
  const liste = retard.map((e) => `${e.element} (${dateFr(e.limiteIso)})`).join(", ");
  if (auteur === "dependabot[bot]") return { bloque: false, exception: "montée de version", raison: `échéance dépassée : ${liste} ; PR de Dependabot` };
  const type = /^([a-z]+)(\([^)]*\))?!?:/.exec(titre.trim())?.[1];
  const nature = Object.hasOwn(TYPES_LIBRES, type ?? "") ? TYPES_LIBRES[type] : null;
  if (!nature) return { bloque: true, raison: `échéance dépassée : ${liste} ; « ${type ?? "titre sans type"} » est une nouvelle fonction` };
  const nouveaux = ajouts.filter((f) => NOUVEAUTE.test(f));
  if (nouveaux.length && type !== "revert") return { bloque: true, raison: `échéance dépassée : ${liste} ; déclarée « ${nature} », mais elle ajoute ${nouveaux[0]}` };
  const motif = /^Dette\s*:\s*(\S.{9,})$/m.exec(corps.replace(/\r/g, ""))?.[1];
  if (!motif) return { bloque: true, raison: `échéance dépassée : ${liste} ; ajouter à la description une ligne « Dette : <raison> » (10 caractères au moins)` };
  return { bloque: false, exception: nature, motif, raison: `échéance dépassée : ${liste} ; exception « ${nature} » : ${motif}` };
}

// ── ligne de commande ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const lireDepot = (racine = ".") => lireRegistre(readFileSync(`${racine}/docs/VERSIONS.md`, "utf8").replace(/\r/g, ""));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [commande, ...reste] = process.argv.slice(2);
  const o = {};
  for (let i = 0; i < reste.length; i += 2) o[reste[i].replace(/^--/, "")] = reste[i + 1];
  const maintenant = o.maintenant ?? new Date().toISOString();
  const registre = lireDepot();
  if (commande === "controler") {
    const fichiers = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean);
    const lire = (f) => readFileSync(f, "utf8").replace(/\r/g, "");
    const erreurs = controler({ registre, decouverts: decouvrir(fichiers, lire), transitifs: paquetsInstalles(lire("pnpm-lock.yaml")), ignores: ignoresDependabot(lire(".github/dependabot.yml")) });
    for (const e of erreurs) console.error(`registre : ${e}`);
    console.log(erreurs.length ? `${erreurs.length} erreur(s)` : `registre complet : ${registre.elements.length} éléments`);
    process.exitCode = erreurs.length ? 1 : 0;
  } else if (commande === "resume") console.log(resumer(registre, maintenant));
  else if (commande === "bloquer") {
    const texte = (f) => (f ? readFileSync(f, "utf8") : "");
    const r = bloquer({ registre, maintenant, titre: o.titre ?? "", corps: texte(o.corps), ajouts: texte(o.ajouts).split("\n").filter(Boolean), auteur: o.auteur });
    console.log(r.raison);
    process.exitCode = r.bloque ? 1 : 0;
  } else { console.error("commandes : controler | resume | bloquer"); process.exitCode = 2; }
}
