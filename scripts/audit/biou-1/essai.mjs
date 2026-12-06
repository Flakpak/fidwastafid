// ============================================================
// BIOU-1 — Essai à blanc de la reconnaissance des images (quarante-troisième
// amendement), depuis un runner GitHub. Aucune écriture : ni base (lecture
// seule, transaction READ ONLY), ni stockage.
//
// Lancement : pnpm --filter pipeline exec tsx ../../scripts/audit/biou-1/essai.mjs
//
// Critères fixés AVANT l'essai (code figé dans un commit avant le lancement) :
//   C1 — au moins 90 % des 74 brouillons Biougnach (67 sur 74) obtiennent une
//        image valide avec la règle du 43ᵉ amendement ;
//   C2 — non-régression : sur l'échantillon d'images déjà acceptées (20 au plus
//        par source active, tirage à graine fixe md5(public_id || ':biou-1')),
//        100 % de concordance entre le verdict d'aujourd'hui (HTTP 200,
//        Content-Type image/*, décodable) et le nouveau verdict (HTTP 200,
//        reconnaissance par les premiers octets, décodable, plus petit côté
//        >= 200 px), calculés sur la MÊME réponse ;
//   C3 — aucune requête à moins de 1 000 ms de la précédente, robots.txt et
//        redirections compris (toutes origines confondues).
// ============================================================

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { examinerImage, telechargerImage } from "../../../apps/pipeline/images.mjs";
import { creerClient } from "../../../apps/pipeline/robots.mjs";

const require = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url));
const pg = require("pg");
const sharp = require("sharp");

const INTERVALLE_MS = 1_050;
const SEUIL_C1 = 0.9;
const SOURCES = ["bringo-casablanca", "inwi", "universparadiscount", "kiabi", "carrefour", "ab-maroc", "aswakassalam", "biougnach"];
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Limiteur unique : TOUTE requête réseau (robots.txt, redirections, images).
const envois = [];
let dernier = 0;
async function envoyerLimite(url, options) {
  const attente = dernier + INTERVALLE_MS - Date.now();
  if (attente > 0) await attendre(attente);
  dernier = Date.now();
  envois.push({ t: dernier, url: String(url) });
  return fetch(url, options);
}
const client = creerClient({ envoyer: envoyerLimite });

/** Échantillon de non-régression, lu en base en lecture seule. */
async function echantillon() {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("begin transaction read only");
    const { rows } = await db.query(
      `with base as (
         select d.public_id, d.image_source,
           case
             when e.slug = 'carrefour' and lower(substring(d.lien from '^https?://([^/]+)')) in ('bringo.ma','www.bringo.ma') then 'bringo-casablanca'
             when e.slug = 'carrefour' and lower(substring(d.lien from '^https?://([^/]+)')) in ('carrefour.ma','www.carrefour.ma') then 'carrefour'
             when e.slug = 'carrefour' then 'carrefour-lien-inconnu'
             else e.slug end as source
           from deals d join enseignes e on e.id = d.enseigne_id
          where d.supprime_le is null and d.image_key is not null and d.image_purgee_le is null and d.image_source is not null
       ), tirage as (
         select *, row_number() over (partition by source order by md5(public_id || ':biou-1')) as rang
           from base where source = any($1::text[])
       )
       select source, public_id, image_source from tirage where rang <= 20 order by source, rang`,
      [SOURCES]
    );
    await db.query("rollback");
    return rows;
  } finally {
    await db.end();
  }
}

/** Les deux verdicts sur une même réponse. */
async function juger(url) {
  let res;
  try {
    res = await client.requeter(url, { signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    return { ancien: false, nouveau: false, detail: `requête : ${err.message}` };
  }
  const type = res.headers.get("content-type") || "";
  if (res.status !== 200) {
    await res.body?.cancel();
    return { ancien: false, nouveau: false, http: res.status, type, detail: `HTTP ${res.status}` };
  }
  // Même lecture que le pipeline (taille plafonnée), sur la réponse déjà reçue.
  const octets = await telechargerImage(url, { envoyer: async () => res }).catch((err) => err);
  if (octets instanceof Error) return { ancien: false, nouveau: false, http: 200, type, detail: octets.message };
  let decodable = true;
  try {
    await sharp(octets).metadata();
  } catch {
    decodable = false;
  }
  const verdict = await examinerImage(octets);
  return {
    ancien: type.startsWith("image/") && decodable,
    nouveau: verdict.ok,
    http: 200,
    type,
    octets: octets.length,
    motif: verdict.ok ? null : verdict.motif,
    dimensions: verdict.ok ? `${verdict.largeur}x${verdict.hauteur}` : null,
  };
}

const debut = Date.now();
const { brouillons } = JSON.parse(readFileSync(new URL("./brouillons.json", import.meta.url), "utf8"));
const nonRegression = await echantillon();

const resultatsBrouillons = [];
for (const b of brouillons) resultatsBrouillons.push({ ...b, ...(await juger(b.photo_url)) });
const resultatsNR = [];
for (const n of nonRegression) resultatsNR.push({ ...n, ...(await juger(n.image_source)) });
const duree = (Date.now() - debut) / 1000;

// Débit : écart minimal entre deux envois, maximum d'envois dans une fenêtre de 1 s.
const ecarts = envois.slice(1).map((e, i) => e.t - envois[i].t);
const ecartMin = ecarts.length ? Math.min(...ecarts) : null;
let maxParSeconde = 0;
for (let i = 0, j = 0; i < envois.length; i++) {
  while (envois[i].t - envois[j].t >= 1000) j++;
  maxParSeconde = Math.max(maxParSeconde, i - j + 1);
}

const acceptes = resultatsBrouillons.filter((r) => r.nouveau).length;
const motifs = {};
for (const r of resultatsBrouillons.filter((x) => !x.nouveau)) motifs[r.motif ?? r.detail] = (motifs[r.motif ?? r.detail] ?? 0) + 1;
const parSource = {};
for (const r of resultatsNR) {
  const s = (parSource[r.source] ??= { echantillon: 0, concordants: 0, ancienAccepte: 0, nouveauAccepte: 0 });
  s.echantillon++;
  if (r.ancien === r.nouveau) s.concordants++;
  if (r.ancien) s.ancienAccepte++;
  if (r.nouveau) s.nouveauAccepte++;
}
const discordants = resultatsNR.filter((r) => r.ancien !== r.nouveau);

const criteres = {
  C1: { attendu: `>= ${Math.ceil(SEUIL_C1 * brouillons.length)} / ${brouillons.length}`, obtenu: `${acceptes} / ${brouillons.length}`, ok: acceptes >= SEUIL_C1 * brouillons.length },
  C2: { attendu: "100 % de concordance", obtenu: `${resultatsNR.length - discordants.length} / ${resultatsNR.length}`, ok: discordants.length === 0 && resultatsNR.length > 0 },
  C3: { attendu: "aucun écart < 1000 ms", obtenu: `écart minimal ${ecartMin} ms, ${maxParSeconde} requête(s) max par fenêtre de 1 s`, ok: ecartMin === null || ecartMin >= 1000 },
};
const rapport = {
  criteres,
  duree_s: duree,
  requetes: envois.length,
  requetesParOrigine: envois.reduce((a, e) => ((a[new URL(e.url).origin] = (a[new URL(e.url).origin] ?? 0) + 1), a), {}),
  brouillons: { total: brouillons.length, acceptes, refusesParMotif: motifs },
  nonRegression: { parSource, discordants },
  incidentsRobots: client.incidents,
  detailBrouillons: resultatsBrouillons,
  detailNonRegression: resultatsNR,
};
writeFileSync("biou-1-essai.json", JSON.stringify(rapport, null, 1));

const lignes = [
  "## BIOU-1 — essai à blanc des images",
  "",
  "| Critère | Attendu | Obtenu | Verdict |",
  "|---|---|---|---|",
  ...Object.entries(criteres).map(([k, c]) => `| ${k} | ${c.attendu} | ${c.obtenu} | ${c.ok ? "atteint" : "NON ATTEINT"} |`),
  "",
  `Durée ${duree.toFixed(0)} s, ${envois.length} requêtes. Brouillons refusés : ${JSON.stringify(motifs)}.`,
  "",
  "| Source | Échantillon | Concordants | Acceptées avant | Acceptées après |",
  "|---|---|---|---|---|",
  ...Object.entries(parSource).map(([s, v]) => `| ${s} | ${v.echantillon} | ${v.concordants} | ${v.ancienAccepte} | ${v.nouveauAccepte} |`),
];
console.log(lignes.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, lignes.join("\n") + "\n", { flag: "a" });
if (!Object.values(criteres).every((c) => c.ok)) {
  console.error("❌ Au moins un critère n'est pas atteint.");
  process.exit(1);
}
