#!/usr/bin/env node
// fusion.mjs — SEC-AUTO-2, amendement 71 : une PR de Dependabot peut-elle être fusionnée seule ? Fonctions pures, essayées avec des
// versions et des horloges simulées (tests/fusion.test.mjs). Aucune ligne de la PR n'est exécutée : seuls ses fichiers sont lus.
//
// Trois réponses : « fusionner », « attendre » (rien ne s'oppose, mais pas maintenant) et « refuser » (attend une décision humaine).
import { serieDe } from "./registre.mjs";
import { comparer, dansPlage, stable } from "./versions.mjs";

export const FICHIERS = /^(package\.json|(apps|packages)\/[\w-]+\/package\.json|pnpm-lock\.yaml)$/;
export const DEPENDABOT = { login: "dependabot[bot]", id: 49699333, type: "Bot" };
export const BRANCHE_NPM = /^dependabot\/npm_and_yarn\//, BRANCHE_BASE = /^dependabot\/docker\/ops\/postgres\//;
export const FICHIER_BASE = "ops/postgres/Dockerfile";
// « base » : essai complet de la base du serveur, joué par ci.yml ; postgres-image.yml : construction, analyse et démarrage de l'image
export const ESSAIS_BASE = ["base", "postgres-image.yml"];
/** Résultat d'un essai de ci.yml : un essai non joué ne vaut pas réussi. */
export const essaiJoue = (verdict, essai) => (!verdict || verdict.conclusion === null ? null : verdict.conclusion === "success" && verdict.joues.includes(essai) ? "success" : "failure");
const JOUR = 86_400_000;
const partie = (lock, debut, fin) => lock.split(new RegExp(`^${debut}:\\n`, "m"))[1]?.split(new RegExp(`^${fin}:\\n`, "m"))[0] ?? "";

/** Paquets installés : Map nom → Set(version). */
export function paquets(lock) {
  const m = new Map();
  for (const [, nom, v] of partie(lock, "packages", "snapshots").matchAll(/^ {2}'?((?:@[^/\s]+\/)?[^@\s']+)@([^\s':(]+)'?:$/gm)) { if (!m.has(nom)) m.set(nom, new Set()); m.get(nom).add(v); }
  return m;
}
/** Dépendances directes par dossier : { "apps/web": { next: "15.5.31" } }. */
export function directes(lock) {
  const r = {};
  for (const bloc of partie(lock, "importers", "packages").split(/^ {2}(?=\S)/m).slice(1)) {
    const nom = bloc.slice(0, bloc.indexOf(":\n")).replace(/'/g, "");
    r[nom] = Object.fromEntries([...bloc.matchAll(/^ {6}'?([^\s':][^':\n]*)'?:\n {8}specifier: [^\n]+\n {8}version: ([^\n(]+)/gm)].map((m) => [m[1], m[2].replace(/'/g, "")]));
  }
  return r;
}
/** Ce que la PR change réellement dans pnpm-lock.yaml (jamais ce que sa description annonce). */
export function changements(avant, apres) {
  const [a, b] = [paquets(avant), paquets(apres)];
  const liste = [];
  for (const [nom, versions] of b) {
    const neuves = [...versions].filter((v) => !a.get(nom)?.has(v));
    // versions remplacées ; à défaut, celles qui restent (paquet installé en plusieurs versions)
    const anciennes = [...(a.get(nom) ?? [])].sort(comparer);
    const parties = anciennes.some((v) => !versions.has(v)) ? anciennes.filter((v) => !versions.has(v)) : anciennes;
    for (const vers of neuves) {
      const memes = parties.filter((v) => serieDe(v) === serieDe(vers));
      liste.push({ nom, de: (memes.length ? memes : parties).at(-1) ?? null, vers });
    }
  }
  return liste;
}
export function classe(de, vers) {
  if (!de) return "nouveau";
  if (!stable(de) || !stable(vers)) return "préversion";
  if (comparer(vers, de) <= 0) return "retour";
  if (serieDe(de) !== serieDe(vers)) return "majeure";
  const [x, y] = [de, vers].map((v) => v.replace(/^v/, "").split(".").slice(0, 2).join("."));
  return x === y ? "corrective" : "mineure";
}
/** Un package.json ne peut changer que des numéros de version de dépendances déjà présentes : ni script, ni réglage, ni ajout. */
export function seulesVersions(avant, apres) {
  const champs = ["dependencies", "devDependencies", "optionalDependencies"];
  const nu = (texte) => { const o = JSON.parse(texte); for (const c of champs) if (o[c]) o[c] = Object.keys(o[c]); return JSON.stringify(o); };
  const versions = (texte) => champs.flatMap((c) => Object.values(JSON.parse(texte)[c] ?? {}));
  try { const connues = new Set(versions(avant)); return nu(avant) === nu(apres) && versions(apres).every((v) => connues.has(v) || /^[\^~]?\d+\.\d+\.\d+$/.test(v)); } catch { return false; }
}
/** L'avis touche l'ancienne version et plus la nouvelle. */
const corrige = (nom, de, vers, avis) => avis.some((a) => {
  const lignes = (a.vulnerabilities ?? []).filter((v) => v.package?.name === nom);
  const touche = (x) => lignes.map((v) => dansPlage(x, v.vulnerable_version_range, v.patched_versions ?? v.first_patched_version));
  return !["low"].includes(a.severity) && touche(de).includes(true) && touche(vers).every((t) => t === false);
});

/** Collecte : après-midi seulement (13:30-17:00, Paris), jamais la veille d'une première collecte ou d'un contrôle. */
export function collectePossible({ heureParis, gel }) {
  // gel : variable MAJ_GEL_COLLECTE, « AUCUN » ou dates AAAA-MM-JJ séparées par des espaces. Absente ou illisible : rien ne passe.
  const dates = String(gel ?? "").trim();
  if (!/^(AUCUN|\d{4}-\d{2}-\d{2}( \d{4}-\d{2}-\d{2})*)$/.test(dates)) return "calendrier des contrôles de collecte absent ou illisible (MAJ_GEL_COLLECTE)";
  const [jour, heure] = heureParis.split(" ");
  const lendemain = new Date(Date.parse(`${jour}T00:00:00Z`) + JOUR).toISOString().slice(0, 10);
  if (dates.includes(lendemain)) return "veille d'une première collecte ou d'un contrôle";
  if (dates.includes(jour) && heure < "13:30") return "matin d'un contrôle de collecte";
  if (heure < "13:30" || heure >= "17:00") return "collecte : fusion entre 13:30 et 17:00 seulement";
  return null;
}

/** Une PR de Dependabot, elle seule, inchangée depuis : motif de refus, ou null. */
function provenance(pr, commits, branche) {
  const a = pr.auteur ?? {};
  if (a.login !== DEPENDABOT.login || a.id !== DEPENDABOT.id || a.type !== DEPENDABOT.type) return "auteur inconnu";
  if (!pr.memeDepot || !branche.test(pr.branche) || pr.base !== "main") return "branche ou dépôt inattendu";
  if (pr.etat !== "open" || pr.brouillon) return "PR fermée ou en brouillon";
  if (!commits.length || commits.at(-1).sha !== pr.tete) return "liste des commits incomplète";
  const etranger = commits.find((k) => k.auteur !== DEPENDABOT.login || k.committeur !== "web-flow" || k.verifie !== true);
  return etranger ? `commit ajouté par quelqu'un d'autre ou non signé (${etranger.sha.slice(0, 7)})` : null;
}

/**
 * pr : { numero, etat, brouillon, auteur:{login,id,type}, branche, base, memeDepot, tete }
 * commits : [{ sha, auteur, committeur, verifie }]   fichiers : [{ nom, statut, avant, apres }]
 * verdict : { commit, conclusion, joues:[…], requis:[…], integration:"complet"|"simule"|"saute" }
 */
export function deciderFusion(c) {
  const { pr, commits, fichiers, verdict, avis, publications, exposes, inter, refusees, enCours, fenetre, maintenant } = c;
  const non = (raison) => ({ action: "refuser", raison });
  const attendre = (raison) => ({ action: "attendre", raison });
  if (!inter.nouveaux) return attendre(`interrupteur : ${inter.etat}`);

  // 1. provenance
  const suspect = provenance(pr, commits, BRANCHE_NPM);
  if (suspect) return non(suspect);

  // 2. contenu
  if (!fichiers.length) return non("aucun fichier lu");
  const autre = fichiers.find((f) => !FICHIERS.test(f.nom) || f.statut !== "modified");
  if (autre) return non(`fichier hors versions : ${autre.nom}`);
  const reglage = fichiers.find((f) => f.nom.endsWith("package.json") && !seulesVersions(f.avant, f.apres));
  if (reglage) return non(`${reglage.nom} change autre chose que des versions`);
  const lock = fichiers.find((f) => f.nom === "pnpm-lock.yaml");
  if (!lock) return non("pnpm-lock.yaml absent");
  // réglages de pnpm recopiés en tête (overrides…) et provenance des archives : jamais changés par une mise à jour
  const entete = (t) => t.split(/^importers:\n/m)[0];
  if (entete(lock.avant) !== entete(lock.apres)) return non("pnpm-lock.yaml : réglages changés");
  if (/^\s+resolution: \{.*\b(tarball|repo|directory|type):/m.test(lock.apres)) return non("pnpm-lock.yaml : paquet hors du registre npm");
  const liste = changements(lock.avant, lock.apres);
  if (!liste.length) return non("aucune version changée");
  const [dAvant, dApres] = [directes(lock.avant), directes(lock.apres)];
  const directs = new Set(Object.entries(dApres).flatMap(([d, deps]) => Object.entries(deps).filter(([n, v]) => dAvant[d]?.[n] !== v).map(([n]) => n)));

  // 3. chaque paquet
  let securite = false;
  for (const x of liste) {
    const nom = `${x.nom} ${x.de ?? "(absent)"} → ${x.vers}`;
    const k = classe(x.de, x.vers);
    if (refusees.includes(`${x.nom}@${x.vers}`)) return non(`${x.nom}@${x.vers} a déjà été refusée`);
    if (k === "nouveau") return non(`${x.nom} : paquet nouveau`);
    if (k === "majeure" || k === "préversion" || k === "retour") return non(`${nom} : version ${k}`);
    if (!Array.isArray(avis[x.nom])) return attendre(`avis de sécurité illisibles pour ${x.nom}`);
    const faille = corrige(x.nom, x.de, x.vers, avis[x.nom]);
    securite ||= faille;
    if (k === "mineure" && !faille) return non(`${nom} : mineure sans faille corrigée`);
    if (directs.has(x.nom) && !faille && !exposes.has(x.nom)) return non(`${nom} : élément non exposé, sans faille corrigée`);
    if (!faille) {
      const publiee = publications[x.nom]?.[x.vers];
      if (!publiee) return attendre(`date de publication inconnue : ${x.nom}@${x.vers}`);
      if (new Date(maintenant) - new Date(publiee) < 3 * JOUR) return attendre(`${x.nom}@${x.vers} publiée depuis moins de trois jours`);
    }
  }
  if (directs.size === 0 && !securite) return non("aucune dépendance directe changée, aucune faille corrigée");
  if (directs.has("next") && [...directs].some((n) => n !== "next")) return non("Next.js doit être seul dans sa mise à jour");

  // 4. essais : sur ce commit exact, tous joués. L'intégration sans secret est jouée contre une authentification simulée ; sautée, elle ne vaut rien
  if (!verdict || verdict.commit !== pr.tete) return attendre("essais de ce commit absents ou en cours");
  if (verdict.conclusion === null) return attendre("essais en cours");
  if (verdict.conclusion !== "success") return non("essais en échec");
  const manquant = verdict.requis.find((e) => !verdict.joues.includes(e));
  if (!verdict.requis.length || manquant) return non(`essai non joué : ${manquant ?? "aucun essai exigé"}`);
  if (verdict.requis.includes("integration") && !["complet", "simule"].includes(verdict.integration)) return non("essai d'intégration sauté : il ne compte pas comme réussi");

  // 5. le moment
  if (enCours) return attendre(`une mise à jour est déjà en cours (${enCours.nom})`);
  if (fenetre !== "libre") return attendre(`fenêtre interdite : ${fenetre}`);
  // tout ce qui n'est pas uniquement du site est traité comme la collecte (heures plus étroites)
  const seulementSite = directs.size > 0 && [...directs].every((n) => exposes.has(n)) && JSON.stringify(dAvant["apps/pipeline"]) === JSON.stringify(dApres["apps/pipeline"]);
  if (!seulementSite) { const refus = collectePossible(c); if (refus) return attendre(refus); }
  return { action: "fusionner", raison: securite ? "corrige une faille" : "dernière corrective", securite, elements: liste.map((x) => `${x.nom}@${x.vers}`), nom: liste.filter((x) => directs.has(x.nom) || !directs.size).map((x) => `${x.nom} ${x.de} → ${x.vers}`).slice(0, 6).join(", ") };
}

/**
 * Suite d'une fusion, à chaque passage, sans attendre dans le job. `enCours` : { nom, elements, commit, date, alerte }.
 * site : { commit, ok } de /api/sante, ou null si injoignable ; ci : conclusion de ci.yml sur ce commit de main.
 */
export function suivre({ enCours, site, ci, image, maintenant, contient, mainAvance }) {
  if (!enCours) return { etat: "rien" };
  const heures = (new Date(maintenant) - new Date(enCours.date)) / 3_600_000;
  if (site?.ok && (site.commit === enCours.commit || contient)) return { etat: "installée", message: `✅ **Mise à jour installée seule** : ${enCours.nom}. Site en service et sain sur le nouveau commit.` };
  const refuser = (cause) => ({ etat: "refusée", message: `↩️ **Mise à jour REFUSÉE** : ${enCours.nom}. ${cause} Le site reste sur la version précédente. Cette version ne sera pas réessayée, et aucune image ne sera publiée tant que main la contient : une PR « revert » est nécessaire.` });
  if (ci === "failure") return refuser("Essais de main en échec : rien n'a été publié.");
  // main a avancé depuis : la publication de ce commit s'arrête d'elle-même et la suivante contient la mise à jour ; on laisse plus de temps
  if (image === "failure" && !mainAvance) return refuser("Construction ou analyse de l'image en échec : rien n'a été publié.");
  if (heures < (mainAvance ? 8 : 3)) return { etat: "en cours" };
  if (site?.ok) return refuser(`${Math.floor(heures)} heures après la fusion, le site répond toujours avec l'ancien commit : installation annulée par le contrôle de santé, ou jamais faite.`);
  return { etat: "en cours", message: `⚠️ **Mise à jour non vérifiée** : ${enCours.nom}. Le site ne répond pas au contrôle.` };
}

/** Versions refusées encore présentes dans le fichier de versions d'un commit : ce commit ne doit pas être publié. */
export const refuseesPresentes = (lock, refusees) => { const p = paquets(lock); return refusees.filter((r) => { const i = r.lastIndexOf("@"); return p.get(r.slice(0, i))?.has(r.slice(i + 1)); }); };

/** Images de départ d'un Dockerfile : [{ nom, etiquette, condensat }], et le reste du fichier sans leurs condensats. */
export function basesDocker(texte) {
  const bases = [];
  const reste = texte.replace(/^FROM ([\w./-]+):([\w.-]+)@(sha256:[0-9a-f]{64})(?=\s|$)/gm, (_, nom, etiquette, condensat) => { bases.push({ nom, etiquette, condensat }); return `FROM ${nom}:${etiquette}`; });
  return { bases, reste };
}
/**
 * Image PostgreSQL (amendement 71) : interrupteur propre MAJ_AUTO_POSTGRES, livré ARRÊTÉ. Seul un condensat plus récent de la MÊME étiquette
 * est admis (17-trixie : correctives de la série 17). `essais` : { base: "success"|"failure"|null, … } pour ce commit ;
 * `dates` : { "postgres:17-trixie@sha256:…": date de publication }. La fusion publie l'image ; le serveur l'installe avec son propre
 * interrupteur (fws-appliquer --base auto-activer), après essai sur une copie et sauvegarde.
 */
export function deciderFusionBase({ pr, commits, fichiers, essais, dates, inter, interBase, refusees, enCours, fenetre, maintenant }) {
  const non = (raison) => ({ action: "refuser", raison });
  const attendre = (raison) => ({ action: "attendre", raison });
  if (!inter.nouveaux) return attendre(`interrupteur : ${inter.etat}`);
  if (interBase !== "MARCHE") return attendre("PostgreSQL : interrupteur arrêté (MAJ_AUTO_POSTGRES)");
  const suspect = provenance(pr, commits, BRANCHE_BASE);
  if (suspect) return non(suspect);
  if (fichiers.length !== 1 || fichiers[0].nom !== FICHIER_BASE || fichiers[0].statut !== "modified") return non("autre fichier que l'image PostgreSQL");
  const [a, b] = [basesDocker(fichiers[0].avant), basesDocker(fichiers[0].apres)];
  if (!a.bases.length || a.reste !== b.reste || a.bases.length !== b.bases.length) return non("étiquette ou contenu changé : seul un condensat plus récent de la même étiquette est admis");
  const neuves = b.bases.filter((x, i) => x.condensat !== a.bases[i].condensat).map((x) => `${x.nom}:${x.etiquette}@${x.condensat}`);
  if (!neuves.length) return non("aucune version changée");
  for (const x of neuves) {
    if (refusees.includes(x)) return non(`${x.slice(0, 40)}… a déjà été refusée`);
    if (!dates[x]) return attendre(`date de publication inconnue : ${x.slice(0, 40)}…`);
    if (!(new Date(maintenant) - new Date(dates[x]) >= 3 * JOUR)) return attendre(`${x.slice(0, 40)}… publiée depuis moins de trois jours`);
  }
  for (const e of ESSAIS_BASE) {
    if (essais[e] === "success") continue;
    return essais[e] === "failure" ? non(`essais en échec : ${e}`) : attendre(`essais absents ou en cours : ${e}`);
  }
  if (enCours) return attendre(`une mise à jour est déjà en cours (${enCours.nom})`);
  if (fenetre !== "libre") return attendre(`fenêtre interdite : ${fenetre}`);
  return { action: "fusionner", raison: "correctives de la même série", elements: neuves, nom: `image PostgreSQL (${neuves.map((x) => x.replace(/^(.*?)@sha256:(.{12}).*$/, "$1 $2")).join(", ")})` };
}
/** Suite d'une fusion de l'image PostgreSQL : le site n'en dit rien ; c'est le serveur qui annonce l'installation. */
export function suivreBase({ enCours, ci, image, maintenant }) {
  const heures = (new Date(maintenant) - new Date(enCours.date)) / 3_600_000;
  const refuser = (cause) => ({ etat: "refusée", message: `↩️ **Mise à jour REFUSÉE** : ${enCours.nom}. ${cause} La base n'a pas été touchée. Cette version ne sera pas réessayée ; une PR « revert » est nécessaire.` });
  if (ci === "failure") return refuser("Essais de main en échec : rien n'a été publié.");
  if (image === "failure") return refuser("Construction ou analyse de l'image en échec : rien n'a été publié.");
  if (image === "success") return { etat: "publiée", message: `📦 **Image PostgreSQL publiée** : ${enCours.nom}. Le serveur l'essaie sur une copie, sauvegarde, puis l'installe à 13:10 UTC si sa mise à jour automatique est en marche ; il annonce le résultat.` };
  return heures < 3 ? { etat: "en cours" } : { etat: "en cours", message: `⚠️ **Mise à jour non vérifiée** : ${enCours.nom}. Aucune image publiée trois heures après la fusion.` };
}
