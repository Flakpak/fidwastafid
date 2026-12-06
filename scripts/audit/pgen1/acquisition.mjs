// ============================================================
// FIDWASTAFID — Audit P-GEN-1 : module d'acquisition commun des catalogues.
// Lecture seule, non branché au pipeline.
//
// Pour chaque source « active » du registre (registre.json) :
//   1. découverte des catalogues en cours depuis la page d'origine : adresse du
//      fichier et dates de validité quand la source les publie (sinon lues dans le
//      PDF par la méthode) ;
//   2. empreinte SHA-256 du fichier ; un fichier déjà connu (état) n'est pas
//      retéléchargé : HEAD d'abord (ETag, ou Last-Modified et longueur identiques),
//      sinon GET conditionnel (If-None-Match / If-Modified-Since, 304) ; un fichier
//      reçu dont l'empreinte est déjà connue n'est pas retraité ;
//   3. PDF écrit dans un dossier de travail temporaire, à supprimer après traitement.
// La seule partie propre à une enseigne est son entrée du registre et, au besoin,
// un petit adaptateur de découverte (ADAPTATEURS ci-dessous).
//
// Robot déclaré, robots.txt lu avant toute requête sur chaque hôte (chemin interdit
// jamais lu ; 401/403/429/5xx sur robots.txt = rien n'est lu sur l'hôte), une requête
// par seconde au plus par hôte, aucun nouvel essai, aucun contournement.
// Source tierce (exception Marjane) : robots.txt, la page qui donne le lien du PDF et
// le PDF, rien d'autre ; redirection suivie seulement vers le même chemin.
//
// Usage : node acquisition.mjs <registre.json> <etat.json> <dossier> [selection.json]
//   selection.json : {"<cle>": ["fragment d'adresse ou d'identifiant", …]} (sinon tout)
// Sortie : <dossier>/catalogues.json, <dossier>/<cle>-<id>.pdf, <dossier>/journal.jsonl ;
//          état mis à jour.
// ============================================================

import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import robotsParser from "../../../apps/pipeline/node_modules/robots-parser/index.js";

export const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com)";
const DELAI_HOTE_MS = 1000;
const MAX_TIERS = 3; // robots.txt, page du lien, PDF (hors robots.txt d'un second hôte)

const [, , cheminRegistre, cheminEtat, dossier, cheminSelection] = process.argv;
const registre = JSON.parse(readFileSync(cheminRegistre, "utf8"));
const etat = existsSync(cheminEtat) ? JSON.parse(readFileSync(cheminEtat, "utf8")) : { fichiers: {} };
const selection = cheminSelection ? JSON.parse(readFileSync(cheminSelection, "utf8")) : null;
mkdirSync(dossier, { recursive: true });
mkdirSync(dirname(cheminEtat), { recursive: true });
const JOURNAL = join(dossier, "journal.jsonl");

const derniers = new Map();
const robots = new Map();
let total = 0;

/** Une requête : délai par hôte, robot déclaré, journal. `compteur` borne les requêtes d'une source. */
async function envoyer(url, { methode = "GET", accept = "*/*", entetes = {}, compteur }) {
  if (compteur) {
    if (compteur.n >= compteur.max) throw new Error(`plafond de ${compteur.max} requêtes de la source atteint`);
    compteur.n++;
  }
  const hote = new URL(url).host;
  const attente = (derniers.get(hote) ?? 0) + DELAI_HOTE_MS - Date.now();
  if (attente > 0) await new Promise((r) => setTimeout(r, attente));
  derniers.set(hote, Date.now());
  total++;
  const res = await fetch(url, {
    method: methode, redirect: "manual",
    headers: { "User-Agent": USER_AGENT, Accept: accept, ...entetes }, signal: AbortSignal.timeout(180_000),
  });
  appendFileSync(JOURNAL, JSON.stringify({ n: total, envoi: new Date().toISOString(), methode, url, statut: res.status }) + "\n");
  return res;
}

async function refus(url, compteur) {
  const { origin } = new URL(url);
  if (!robots.has(origin)) {
    // robots.txt d'un hôte : toujours lu, hors plafond de la source (il ne livre aucune donnée).
    const res = await envoyer(`${origin}/robots.txt`, { accept: "text/plain" });
    robots.set(origin, { statut: res.status, contenu: res.status === 200 ? await res.text() : (await res.body?.cancel(), "") });
  }
  const r = robots.get(origin);
  if ([401, 403, 429].includes(r.statut) || r.statut >= 500) return `robots.txt HTTP ${r.statut}`;
  if (r.statut !== 200) return null;
  return robotsParser(`${origin}/robots.txt`, r.contenu).isAllowed(url, USER_AGENT) ? null : "interdit par robots.txt";
}

/** Requête avec robots.txt contrôlé à chaque saut ; source tierce : saut vers le même chemin seulement. */
async function lire(url, options) {
  let courante = url;
  for (let i = 0; i < 5; i++) {
    const raison = await refus(courante, options.compteur);
    if (raison) throw new Error(`${raison} : ${courante}`);
    const res = await envoyer(courante, options);
    const vers = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get("location") : null;
    if (!vers) return { res, url: courante };
    await res.body?.cancel();
    const suivante = new URL(vers, courante);
    if (options.tiers && suivante.pathname.replace(/\/$/, "") !== new URL(courante).pathname.replace(/\/$/, "")) {
      throw new Error(`source tierce : redirection vers une autre page refusée (${suivante.href})`);
    }
    courante = suivante.href;
  }
  throw new Error(`trop de redirections : ${url}`);
}

// ---------- adaptateurs de découverte ----------
const ADAPTATEURS = {
  /** API JSON publique du site : liste, PDF et dates de validité. */
  async api_carrefour(d, opt) {
    const { res } = await lire(d.url, { ...opt, accept: "application/json" });
    if (!res.ok) throw new Error(`HTTP ${res.status} : ${d.url}`);
    const liste = await res.json();
    return liste.filter((c) => c.pdfUrl).map((c) => ({
      id: c.id.slice(-6), url: c.pdfUrl, titre: c.title?.trim() ?? null,
      debut: c.startDate?.slice(0, 10) ?? null, fin: c.endDate?.slice(0, 10) ?? null, source_dates: c.endDate ? "page_origine" : null,
    }));
  },
  /** Page HTML qui donne des liens directs vers des PDF (motif du registre). Dates : lues dans le PDF. */
  async page_liens_pdf(d, opt) {
    const { res, url } = await lire(d.url, { ...opt, accept: "text/html" });
    if (!res.ok) throw new Error(`HTTP ${res.status} : ${d.url}`);
    // Adresses de PDF n'importe où dans la page (attributs, visionneuse « ?file= », scripts).
    const html = (await res.text()).replace(/\\\//g, "/").replace(/&amp;/g, "&").replace(/%3A/gi, ":").replace(/%2F/gi, "/");
    const motif = new RegExp(d.motif_lien, "i");
    const brutes = [
      ...[...html.matchAll(/(?:https?:)?\/\/[^"'\s<>()\\]+?\.pdf(?![a-z])/gi)].map((m) => m[0]),
      ...[...html.matchAll(/["'=](\/[^"'\s<>()\\]+?\.pdf)(?![a-z])/gi)].map((m) => m[1]),
    ];
    const liens = [...new Set(brutes.map((u) => { try { return new URL(u, url).href; } catch { return null; } }).filter(Boolean))].filter((u) => motif.test(u));
    // Préférence éventuelle (source tierce : un seul PDF lu) : liens qui la portent d'abord.
    if (d.preference) {
      const pref = new RegExp(d.preference, "i");
      liens.sort((a, b) => Number(pref.test(b)) - Number(pref.test(a)));
    }
    return liens.map((u) => ({
      id: decodeURIComponent(u.split("/").pop().split("?")[0]).replace(/\.pdf$/i, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40),
      url: u, titre: null, debut: null, fin: null, source_dates: null,
    }));
  },
};

// ---------- téléchargement : seulement si le fichier est nouveau ----------
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const empreintesConnues = () => new Set(Object.values(etat.fichiers).map((f) => f.sha256));

async function acquerir(c, opt) {
  const connu = etat.fichiers[c.url];
  if (connu) {
    const { res: tete } = await lire(c.url, { ...opt, methode: "HEAD", accept: "application/pdf" });
    const etag = tete.headers.get("etag");
    const lm = tete.headers.get("last-modified");
    const lg = tete.headers.get("content-length");
    if (tete.ok && ((etag && etag === connu.etag) || (lm && lm === connu.last_modified && lg && Number(lg) === connu.octets))) {
      return { statut: "inchange_head", sha256: connu.sha256, octets_recus: 0 };
    }
  }
  const conditions = connu ? { ...(connu.etag ? { "If-None-Match": connu.etag } : {}), ...(connu.last_modified ? { "If-Modified-Since": connu.last_modified } : {}) } : {};
  const { res } = await lire(c.url, { ...opt, accept: "application/pdf", entetes: conditions });
  if (res.status === 304) return { statut: "inchange_304", sha256: connu.sha256, octets_recus: 0 };
  if (!res.ok) throw new Error(`HTTP ${res.status} : ${c.url}`);
  const octets = Buffer.from(await res.arrayBuffer());
  if (octets.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error(`pas un PDF (${res.headers.get("content-type")}) : ${c.url}`);
  const empreinte = sha256(octets);
  const deja = empreintesConnues().has(empreinte);
  etat.fichiers[c.url] = {
    sha256: empreinte, etag: res.headers.get("etag"), last_modified: res.headers.get("last-modified"), octets: octets.length,
    premiere_vue: connu?.premiere_vue ?? new Date().toISOString(),
  };
  return { statut: deja ? "empreinte_connue" : "telecharge", sha256: empreinte, octets_recus: octets.length, octets: deja ? null : octets };
}

const catalogues = [];
for (const s of registre.sources) {
  if (s.statut !== "active" || !s.decouverte) continue;
  if (selection && !(s.cle in selection)) continue;
  const compteur = s.tiers ? { n: 0, max: MAX_TIERS } : null;
  const opt = { compteur, tiers: s.tiers };
  let liste;
  try {
    liste = await ADAPTATEURS[s.decouverte.adaptateur](s.decouverte, opt);
  } catch (err) {
    catalogues.push({ cle: s.cle, erreur: err.message });
    console.error(`${s.cle} : ${err.message}`);
    continue;
  }
  const voulus = selection?.[s.cle];
  const retenus = voulus?.length ? liste.filter((c) => voulus.some((v) => c.url.includes(v) || c.id.includes(v))) : liste;
  if (s.tiers) retenus.splice(1); // source tierce : un seul PDF
  for (const c of retenus) {
    const fichier = `${s.cle}-${c.id}.pdf`;
    try {
      const r = await acquerir(c, opt);
      if (r.octets) writeFileSync(join(dossier, fichier), r.octets);
      catalogues.push({ cle: s.cle, ...c, tiers: s.tiers, statut: r.statut, sha256: r.sha256, octets_recus: r.octets_recus, fichier: r.octets ? fichier : null });
    } catch (err) {
      catalogues.push({ cle: s.cle, ...c, tiers: s.tiers, erreur: err.message });
    }
  }
  console.log(`${s.cle} : ${liste.length} catalogue(s) découvert(s), ${retenus.length} retenu(s)`);
}
writeFileSync(join(dossier, "catalogues.json"), JSON.stringify(catalogues, null, 1));
writeFileSync(cheminEtat, JSON.stringify(etat, null, 1));
const n = (st) => catalogues.filter((c) => c.statut === st).length;
console.log(`${total} requête(s) ; téléchargés ${n("telecharge")}, inchangés ${n("inchange_head") + n("inchange_304")}, empreinte connue ${n("empreinte_connue")}, erreurs ${catalogues.filter((c) => c.erreur).length}`);
