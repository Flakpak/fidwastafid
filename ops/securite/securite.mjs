#!/usr/bin/env node
// securite.mjs — analyse quotidienne des failles et décisions (SEC-AUTO-1, amendement 62).
// Aucune dépendance. Les décisions sont des fonctions pures (testées avec des horloges et des catalogues simulés) ;
// la ligne de commande ne fait que lire et écrire des fichiers JSON et, pour « envoyer », parler à Discord.
//
//   normaliser  --site f.json --caddy f.json --postgres f.json [--kev f.json | --kev-injoignable] [--serie-suivante 2.12.0]
//               --maintenant ISO --sortie analyse.json
//   decider     --analyse analyse.json [--etat etat.json] --maintenant ISO --sortie decision.json
//   envoyer     --decision decision.json            (webhook : variable DISCORD_ALERTE_WEBHOOK ; essais : SECURITE_DISCORD_SORTIE=fichier)
//   muette      --derniere-reussite ISO --maintenant ISO --alerte-ouverte true|false [--seuil-h 192]   (surveillance-site.yml)
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const H = 3600 * 1000;
export const SEUIL_MUETTE_H = 48;
export const MAX_TENTATIVES = 3;

// Exposition à Internet : le site et Caddy (443, derrière Cloudflare) oui ; la base (réseau interne Docker) non.
export const COMPOSANTS = {
  site: { nom: "image du site", exposeInternet: true, auto: true },
  caddy: { nom: "serveur web Caddy", exposeInternet: true, auto: true },
  postgres: { nom: "base PostgreSQL", exposeInternet: false, auto: false },
};
const serieDe = (v, profondeur) => String(v).replace(/^v/, "").split(/[.-]/).slice(0, profondeur).join(".");

// Un correctif est « de la même série » : paquet du système = toujours (mise à jour de la distribution) ;
// Go (stdlib) et Caddy lui-même = même majeure.mineure ; autre bibliothèque = même majeure.
export function memeSerie(classe, pkg, installee, corrigee) {
  if (!corrigee) return false;
  if (classe === "os-pkgs") return true;
  const profondeur = pkg === "stdlib" || pkg === "github.com/caddyserver/caddy/v2" ? 2 : 1;
  const options = String(corrigee).split(",").map((s) => s.trim()).filter(Boolean);
  return options.some((o) => serieDe(o, profondeur) === serieDe(installee, profondeur));
}

// Une reconstruction (même commit, base rafraîchie, correctifs du jour) peut-elle corriger ce constat ?
export function reconstructible(composant, classe, pkg, cible) {
  if (composant === "postgres") return false; // jamais de mise à jour automatique de la base dans ce lot
  if (composant === "caddy") return true; // dernière version de la série + Go + Alpine + modules relevés ; sinon : échec constaté le lendemain
  // site : paquets du système et outils de l'image de base (npm, corepack) ; jamais les dépendances de l'application (changement de code)
  if (classe === "os-pkgs") return true;
  return /usr\/local\/lib\/node_modules|opt\/yarn|usr\/local\/bin/.test(cible || "") && !/^app\/|\/app\//.test(cible || "");
}

export function constatsDeTrivy(composant, rapport) {
  const vus = new Set();
  const constats = [];
  for (const r of rapport.Results || []) {
    for (const v of r.Vulnerabilities || []) {
      const cle = `${v.VulnerabilityID}|${v.PkgName}|${r.Target}`;
      if (vus.has(cle)) continue;
      vus.add(cle);
      const corrigee = v.FixedVersion || "";
      const serie_ok = memeSerie(r.Class, v.PkgName, v.InstalledVersion, corrigee);
      constats.push({
        id: v.VulnerabilityID,
        pkg: v.PkgName,
        sev: v.Severity,
        installee: v.InstalledVersion,
        corrigee,
        serie_ok,
        auto: serie_ok && reconstructible(composant, r.Class, v.PkgName, r.Target),
      });
    }
  }
  return constats.filter((c) => c.sev === "HIGH" || c.sev === "CRITICAL");
}

export function normaliser({ rapports, kev, kevInjoignable, serieSuivante, maintenant }) {
  const composants = {};
  for (const [nom, rapport] of Object.entries(rapports)) {
    composants[nom] = rapport ? { ok: true, constats: constatsDeTrivy(nom, rapport) } : { ok: false, constats: [] };
  }
  const ids = !kevInjoignable && kev ? (kev.vulnerabilities || []).map((v) => v.cveID) : [];
  return {
    date: maintenant,
    kev: { ok: !kevInjoignable && Boolean(kev), ids },
    composants,
    serie_suivante: serieSuivante || null,
  };
}

const jourDe = (iso) => iso.slice(0, 10);
const lundi = (iso) => new Date(iso).getUTCDay() === 1;

function exploitee(constat, analyse) {
  if (!analyse.kev.ok) return "inconnue";
  return analyse.kev.ids.includes(constat.id) ? "oui" : "non";
}

function ligne(cle, c, composant, analyse, action) {
  const comp = COMPOSANTS[composant];
  return (
    `• **${comp.nom}** — ${c.id} (${c.sev === "CRITICAL" ? "critique" : "grave"}, ${c.pkg} ${c.installee}) : ` +
    `exposé à Internet : ${comp.exposeInternet ? "oui" : "non"} ; correctif : ${c.corrigee ? `oui (${c.corrigee})` : "non"} ; ` +
    `déjà exploitée (catalogue CISA) : ${exploitee(c, analyse)} ; action : ${action}`
  );
}

const ACTIONS = {
  kev: "faille déjà exploitée : à traiter en priorité",
  echec_auto: "la reconstruction automatique n'a pas corrigé la faille : intervention requise",
  critique_sans_correctif: "aucun correctif publié : surveiller l'avis, atténuer ; rappelé chaque jour jusqu'à résolution",
  manuel: "correctif disponible mais hors correction automatique (autre série, base de données ou code) : décision requise",
};

function tronquer(lignes, max = 1700) {
  let texte = "";
  let n = 0;
  for (const l of lignes) {
    if ((texte + l).length > max) break;
    texte += `${l}\n`;
    n++;
  }
  return texte.trimEnd() + (n < lignes.length ? `\n… et ${lignes.length - n} autre(s) (voir le résumé de l'exécution)` : "");
}

/** `suspendu` : interrupteur sur ARRET (amendement 71) ; aucune reconstruction, et aucune tentative comptée pendant l'arrêt. */
export function decider({ analyse, etat: etatPrecedent, maintenant, suspendu = false }) {
  const etat = JSON.parse(JSON.stringify(etatPrecedent || {}));
  etat.alertes ||= {};
  etat.tentatives ||= {};
  etat.series_signalees ||= [];
  const aujourdhui = jourDe(maintenant);
  const horsAnalyse = Object.entries(analyse.composants).filter(([, v]) => !v.ok).map(([k]) => k);

  const actives = {}; // clé -> { composant, constat, motif }
  const hautesAutres = { site: 0, caddy: 0, postgres: 0 };
  const aCorriger = { site: [], caddy: [] };
  const raisons = [];

  for (const [composant, donnees] of Object.entries(analyse.composants)) {
    if (!donnees.ok) continue;
    for (const c of donnees.constats) {
      const cle = `${composant}|${c.id}|${c.pkg}`;
      const exp = exploitee(c, analyse);
      const tent = etat.tentatives[cle];
      let motif = null;
      if (c.sev === "HIGH" && exp === "oui") motif = "kev";
      else if (c.corrigee && c.auto && tent && new Date(maintenant) - new Date(tent.derniere) >= 1 * H) motif = "echec_auto";
      else if (c.sev === "CRITICAL" && !c.corrigee) motif = "critique_sans_correctif";
      else if (c.sev === "CRITICAL" && c.corrigee && !c.auto) motif = "manuel";
      else if (c.sev === "HIGH" && c.corrigee && !c.auto && exp === "oui") motif = "manuel";
      if (c.sev === "CRITICAL" && exp === "oui" && !motif) motif = "kev";
      if (motif) actives[cle] = { composant, constat: c, motif };
      else if (c.sev === "HIGH") hautesAutres[composant]++;
      if (c.auto && COMPOSANTS[composant].auto) aCorriger[composant].push({ cle, c });
    }
  }

  // reconstructions
  const reconstruire = { site: false, caddy: false };
  for (const composant of ["site", "caddy"]) {
    const a = aCorriger[composant];
    if (!a.length) continue;
    if (suspendu) { raisons.push(`${COMPOSANTS[composant].nom} : correctif disponible, reconstruction SUSPENDUE par l'interrupteur`); continue; }
    const eligibles = a.filter(({ cle }) => {
      const t = etat.tentatives[cle];
      if (!t) return true;
      if (t.nombre >= MAX_TENTATIVES) return false;
      return new Date(maintenant) - new Date(t.derniere) >= 24 * H;
    });
    if (!eligibles.length) {
      raisons.push(`${COMPOSANTS[composant].nom} : correctif disponible mais déjà tenté il y a moins de 24 h (ou ${MAX_TENTATIVES} tentatives épuisées) : pas de nouvelle reconstruction`);
      continue;
    }
    reconstruire[composant] = true;
    for (const { cle } of eligibles) {
      const t = etat.tentatives[cle];
      etat.tentatives[cle] = { derniere: maintenant, nombre: (t?.nombre || 0) + 1 };
    }
    raisons.push(`${COMPOSANTS[composant].nom} : ${eligibles.length} faille(s) corrigeable(s) par reconstruction`);
  }
  // une tentative n'a plus d'objet quand la faille a disparu
  for (const cle of Object.keys(etat.tentatives)) {
    const [composant, id, pkg] = cle.split("|");
    const encore = analyse.composants[composant]?.constats.some((c) => c.id === id && c.pkg === pkg);
    if (analyse.composants[composant]?.ok && !encore) delete etat.tentatives[cle];
  }

  // alertes : première immédiate, un rappel par jour au plus, un message de fin
  const premieres = [];
  const rappels = [];
  const fins = [];
  for (const [cle, a] of Object.entries(actives)) {
    const connue = etat.alertes[cle];
    const texte = ligne(cle, a.constat, a.composant, analyse, ACTIONS[a.motif]);
    if (!connue) {
      premieres.push(texte);
      etat.alertes[cle] = { premiere: maintenant, derniere: maintenant, motif: a.motif, resume: `${COMPOSANTS[a.composant].nom} — ${a.constat.id}` };
    } else if (jourDe(connue.derniere) < aujourdhui) {
      rappels.push(texte);
      connue.derniere = maintenant;
      connue.motif = a.motif;
    }
  }
  for (const [cle, connue] of Object.entries(etat.alertes)) {
    const [composant] = cle.split("|");
    if (actives[cle]) continue;
    if (analyse.composants[composant] && !analyse.composants[composant].ok) continue; // pas d'analyse : on ne conclut pas à une résolution
    fins.push(`• ${connue.resume} : plus présente dans l'analyse du jour`);
    delete etat.alertes[cle];
  }

  const messages = [];
  const noteKev = analyse.kev.ok ? "" : "\nCatalogue des failles exploitées (CISA KEV) injoignable : l'exploitation n'a PAS pu être vérifiée aujourd'hui.";
  if (premieres.length) messages.push({ type: "alerte", texte: `🚨 **Sécurité : ${premieres.length} faille(s) à traiter**\n${tronquer(premieres)}${noteKev}` });
  if (rappels.length) messages.push({ type: "rappel", texte: `🔁 **Rappel quotidien : ${rappels.length} faille(s) toujours ouverte(s)**\n${tronquer(rappels)}${noteKev}` });
  if (fins.length) messages.push({ type: "fin", texte: `✅ **Sécurité : résolu**\n${tronquer(fins)}` });
  if (analyse.serie_suivante) {
    const serie = serieDe(analyse.serie_suivante, 2);
    if (!etat.series_signalees.includes(serie)) {
      etat.series_signalees.push(serie);
      messages.push({ type: "serie", texte: `ℹ️ **Caddy ${serie} est publiée.** La série en service reste inchangée : aucun changement de série ne s'installe seul. Décision requise.` });
    }
  }
  for (const k of horsAnalyse) {
    messages.push({ type: "analyse", texte: `⚠️ **Analyse de sécurité impossible pour ${COMPOSANTS[k].nom}** (image introuvable ou analyse en échec) : aucune conclusion sur ce composant aujourd'hui.` });
  }
  if (lundi(maintenant) && etat.dernier_resume !== aujourdhui) {
    etat.dernier_resume = aujourdhui;
    const lignes = Object.entries(hautesAutres).map(([k, n]) => `• ${COMPOSANTS[k].nom} : ${n} faille(s) grave(s) non urgente(s)`);
    messages.push({
      type: "resume",
      texte: `📋 **Résumé hebdomadaire des failles graves**\n${lignes.join("\n")}\n${analyse.kev.ok ? "Aucune de celles-ci n'est au catalogue CISA des failles exploitées." : "Catalogue CISA KEV injoignable : on ne peut PAS dire qu'aucune n'est exploitée."}`,
    });
  }

  const resume = [
    `Analyse du ${maintenant}`,
    `Catalogue des failles exploitées (CISA KEV) : ${analyse.kev.ok ? `lu (${analyse.kev.ids.length} entrées)` : "INJOIGNABLE : exploitation non vérifiée"}`,
    ...Object.entries(analyse.composants).map(([k, d]) => `${COMPOSANTS[k].nom} : ${d.ok ? `${d.constats.length} faille(s) graves/critiques (${d.constats.filter((c) => c.corrigee).length} avec correctif, ${d.constats.filter((c) => !c.corrigee).length} sans)` : "ANALYSE IMPOSSIBLE"}`),
    `Reconstruction du site : ${reconstruire.site ? "oui" : "non"} ; de Caddy : ${reconstruire.caddy ? "oui" : "non"}`,
    ...raisons,
    `Messages : ${messages.map((m) => m.type).join(", ") || "aucun"}`,
  ].join("\n");

  return { reconstruire, raisons, messages, etat, resume, hors_analyse: horsAnalyse, kev_ok: analyse.kev.ok };
}

// Surveillance de l'analyse : muette depuis plus de 48 h ?
export function muette({ derniereReussite, maintenant, alerteOuverte, seuilH = SEUIL_MUETTE_H }) {
  const age = derniereReussite ? (new Date(maintenant) - new Date(derniereReussite)) / H : Infinity;
  const muet = age > seuilH;
  if (muet && !alerteOuverte) return { action: "alerte", age_h: age };
  if (!muet && alerteOuverte) return { action: "fin", age_h: age };
  return { action: "aucune", age_h: age };
}

export async function envoyerMessages(messages, env = process.env, fetchFn = fetch) {
  const sortie = env.SECURITE_DISCORD_SORTIE;
  for (const m of messages) {
    const corps = { content: String(m.texte).slice(0, 1900), allowed_mentions: { parse: [] } };
    if (sortie) {
      appendFileSync(sortie, JSON.stringify({ type: m.type, ...corps }) + "\n");
      continue;
    }
    if (!env.DISCORD_ALERTE_WEBHOOK) throw new Error("DISCORD_ALERTE_WEBHOOK absent : alerte non envoyée");
    const r = await fetchFn(env.DISCORD_ALERTE_WEBHOOK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
    if (!r.ok) throw new Error(`Discord a répondu HTTP ${r.status}`);
  }
}

const lire = (f) => JSON.parse(readFileSync(f, "utf8"));

async function principal(argv) {
  const [commande, ...reste] = argv;
  const o = {};
  for (let i = 0; i < reste.length; i++) {
    if (!reste[i].startsWith("--")) throw new Error(`argument inattendu : ${reste[i]}`);
    const nom = reste[i].slice(2);
    const suivant = reste[i + 1];
    if (suivant === undefined || suivant.startsWith("--")) o[nom] = true;
    else { o[nom] = suivant; i++; }
  }
  if (commande === "normaliser") {
    const rapports = {};
    for (const k of Object.keys(COMPOSANTS)) rapports[k] = o[k] && existsSync(o[k]) ? lire(o[k]) : null;
    const kev = o.kev && existsSync(o.kev) ? lire(o.kev) : null;
    const analyse = normaliser({ rapports, kev, kevInjoignable: o["kev-injoignable"] === true || !kev, serieSuivante: o["serie-suivante"], maintenant: o.maintenant });
    writeFileSync(o.sortie, JSON.stringify(analyse, null, 2));
  } else if (commande === "decider") {
    const etat = o.etat && existsSync(o.etat) ? lire(o.etat) : {};
    const d = decider({ analyse: lire(o.analyse), etat, maintenant: o.maintenant, suspendu: o.suspendu === true });
    writeFileSync(o.sortie, JSON.stringify(d, null, 2));
    console.log(d.resume);
  } else if (commande === "envoyer") {
    await envoyerMessages(lire(o.decision).messages);
  } else if (commande === "muette") {
    const r = muette({ derniereReussite: o["derniere-reussite"] === "aucune" ? null : o["derniere-reussite"], maintenant: o.maintenant, alerteOuverte: o["alerte-ouverte"] === "true", ...(o["seuil-h"] ? { seuilH: Number(o["seuil-h"]) } : {}) });
    console.log(JSON.stringify(r));
  } else {
    throw new Error("commandes : normaliser | decider | envoyer | muette");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(`securite.mjs : ${e.message}`);
    process.exit(1);
  });
}
