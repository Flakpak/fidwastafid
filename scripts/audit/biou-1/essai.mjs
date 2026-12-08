// ============================================================
// BIOU-1 (reprise) — Essai à blanc de la reconnaissance des images
// (quarante-troisième amendement, sans seuil de taille), depuis un runner
// GitHub, sur le chemin RÉEL du pipeline. Aucune écriture : ni base (lecture
// seule, transaction READ ONLY), ni stockage.
//
// Lancement : pnpm --filter pipeline exec tsx ../../scripts/audit/biou-1/essai.mjs
//
// Nouveau verdict : obtenirImage (images.mjs), la fonction qu'appelle
// traiterImage : originale d'abord (segment de cache Sylius retiré), vignette
// en repli, puis reconnaissance par les premiers octets. Retenue si le format
// est reconnu et les dimensions lisibles.
// Ancien verdict : le code de main avant BIOU-1, sur le même chemin
// (originale, vignette si le téléchargement échoue), dans le même essai :
// téléchargement refusé si le Content-Type n'est pas image/*, puis
// ré-encodage sharp réussi.
// L'essai ne retélécharge jamais directement l'URL image_source : il part de
// la photo_url du deal, comme le pipeline.
//
// Critères fixés AVANT l'essai (code figé dans un commit avant le lancement) :
//   C1 — au moins 67 des 74 brouillons Biougnach obtiennent une image
//        (nouveau verdict) ;
//   C2 — non-régression : pour chaque deal de l'échantillon (20 au plus par
//        source active, tirage à graine fixe md5(public_id || ':biou-1'),
//        même requête qu'au premier essai, Aswak inclus), nouveau verdict ==
//        ancien verdict ; un échec à la source (404…) avant comme après est
//        concordant ;
//   C3 — aucun écart inférieur à 1 s entre deux requêtes vers une même
//        origine (le limiteur est global, à 1,05 s, robots.txt et
//        redirections compris).
// ============================================================

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { obtenirImage, telechargerImage } from "../../../apps/pipeline/images.mjs";
import { creerClient } from "../../../apps/pipeline/robots.mjs";

const require = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url));
const pg = require("pg");
const sharp = require("sharp");

const INTERVALLE_MS = 1_050;
const MIN_C1 = 67;
const SOURCES = ["bringo-casablanca", "inwi", "universparadiscount", "kiabi", "carrefour", "ab-maroc", "aswakassalam", "biougnach"];
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Limiteur unique : TOUTE requête réseau (robots.txt, redirections, images).
// Envoi, User-Agent et signature Web Bot Auth : client commun (BOT-1, 45ᵉ amendement) ;
// le limiteur global de l'essai s'ajoute par son observateur.
const envois = [];
let dernier = 0;
const client = creerClient({
  cleSignature: process.env.WEB_BOT_AUTH_PRIVATE_KEY ?? "",
  observateur: {
    async avant(url) {
      const attente = dernier + INTERVALLE_MS - Date.now();
      if (attente > 0) await attendre(attente);
      dernier = Date.now();
      envois.push({ t: dernier, origine: new URL(String(url)).origin });
    },
  },
});

// --- Nouveau code : la fonction du pipeline, rien de recopié.
const telechargerNouveau = (url) => telechargerImage(url, { envoyer: client.requeter });
async function verdictNouveau(photoUrl) {
  try {
    const { verdict, variante } = await obtenirImage(photoUrl, { telecharger: telechargerNouveau });
    return verdict.ok
      ? { ok: true, variante, dimensions: `${verdict.largeur}x${verdict.hauteur}`, petite: verdict.petite }
      : { ok: false, variante, motif: verdict.motif };
  } catch (err) {
    return { ok: false, motif: "echec_source", detail: err.message };
  }
}

// --- Ancien code (main avant BIOU-1), même chemin : refus sur le Content-Type
// au téléchargement, repli sur la vignette si l'originale ne se télécharge
// pas, puis ré-encodage sharp (resize 1200, WebP q80).
async function envoyerAncien(url, options) {
  const res = await client.requeter(url, options);
  const type = res.headers.get("content-type") || "";
  if (res.ok && !type.startsWith("image/")) {
    await res.body?.cancel();
    throw new Error(`content-type inattendu : "${type || "(absent)"}"`);
  }
  return res;
}
const telechargerAncien = (url) => telechargerImage(url, { envoyer: envoyerAncien });
async function verdictAncien(photoUrl) {
  const urlOriginale = photoUrl.replace(/\/cache\/[^/]+\//, "/");
  try {
    let octets;
    if (urlOriginale !== photoUrl) {
      try {
        octets = await telechargerAncien(urlOriginale);
      } catch {
        octets = await telechargerAncien(photoUrl);
      }
    } else {
      octets = await telechargerAncien(photoUrl);
    }
    await sharp(octets).resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: err.message };
  }
}

/** Échantillon de non-régression, lu en base en lecture seule (même requête qu'au premier essai). */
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

const debut = Date.now();
const { brouillons } = JSON.parse(readFileSync(new URL("./brouillons.json", import.meta.url), "utf8"));
const nonRegression = await echantillon();

const resultatsBrouillons = [];
for (const b of brouillons) resultatsBrouillons.push({ ...b, nouveau: await verdictNouveau(b.photo_url) });
const resultatsNR = [];
for (const n of nonRegression) {
  const ancien = await verdictAncien(n.image_source);
  const nouveau = await verdictNouveau(n.image_source);
  resultatsNR.push({ ...n, ancien, nouveau, concordant: ancien.ok === nouveau.ok });
}
const duree = (Date.now() - debut) / 1000;

// C3 : écart minimal entre deux requêtes vers une même origine.
const parOrigine = {};
for (const e of envois) (parOrigine[e.origine] ??= []).push(e.t);
let ecartMinOrigine = null;
for (const ts of Object.values(parOrigine)) {
  for (let i = 1; i < ts.length; i++) ecartMinOrigine = Math.min(ecartMinOrigine ?? Infinity, ts[i] - ts[i - 1]);
}
const ecartsGlobaux = envois.slice(1).map((e, i) => e.t - envois[i].t);
const ecartMinGlobal = ecartsGlobaux.length ? Math.min(...ecartsGlobaux) : null;

const acceptes = resultatsBrouillons.filter((r) => r.nouveau.ok).length;
const motifsBrouillons = {};
for (const r of resultatsBrouillons.filter((x) => !x.nouveau.ok)) motifsBrouillons[r.nouveau.motif] = (motifsBrouillons[r.nouveau.motif] ?? 0) + 1;
const petitesParSource = { biougnach: resultatsBrouillons.filter((r) => r.nouveau.petite).length };
const parSource = {};
for (const r of resultatsNR) {
  const s = (parSource[r.source] ??= { echantillon: 0, concordants: 0, ancien: 0, nouveau: 0, petites: 0 });
  s.echantillon++;
  if (r.concordant) s.concordants++;
  if (r.ancien.ok) s.ancien++;
  if (r.nouveau.ok) s.nouveau++;
  if (r.nouveau.petite) s.petites++;
}
const discordants = resultatsNR.filter((r) => !r.concordant);

const criteres = {
  C1: { attendu: `>= ${MIN_C1} / ${brouillons.length}`, obtenu: `${acceptes} / ${brouillons.length}`, ok: acceptes >= MIN_C1 },
  C2: { attendu: "100 % de concordance", obtenu: `${resultatsNR.length - discordants.length} / ${resultatsNR.length}`, ok: discordants.length === 0 && resultatsNR.length > 0 },
  C3: { attendu: "aucun écart < 1000 ms par origine", obtenu: `écart minimal ${ecartMinOrigine} ms par origine (${ecartMinGlobal} ms toutes origines)`, ok: ecartMinOrigine === null || ecartMinOrigine >= 1000 },
};
const rapport = {
  criteres,
  duree_s: duree,
  requetes: envois.length,
  requetesParOrigine: Object.fromEntries(Object.entries(parOrigine).map(([o, ts]) => [o, ts.length])),
  brouillons: { total: brouillons.length, acceptes, refusesParMotif: motifsBrouillons, petites: petitesParSource.biougnach },
  nonRegression: { parSource, discordants },
  incidentsRobots: client.incidents,
  detailBrouillons: resultatsBrouillons,
  detailNonRegression: resultatsNR,
};
writeFileSync("biou-1-essai.json", JSON.stringify(rapport, null, 1));

const lignes = [
  "## BIOU-1 (reprise) — essai à blanc des images, chemin réel du pipeline",
  "",
  "| Critère | Attendu | Obtenu | Verdict |",
  "|---|---|---|---|",
  ...Object.entries(criteres).map(([k, c]) => `| ${k} | ${c.attendu} | ${c.obtenu} | ${c.ok ? "atteint" : "NON ATTEINT"} |`),
  "",
  `Durée ${duree.toFixed(0)} s, ${envois.length} requêtes. Brouillons refusés : ${JSON.stringify(motifsBrouillons)} ; petites (< 200 px) : ${petitesParSource.biougnach}.`,
  "",
  "| Source | Échantillon | Concordants | Ancien : retenues | Nouveau : retenues | Petites (< 200 px) |",
  "|---|---|---|---|---|---|",
  ...Object.entries(parSource).map(([s, v]) => `| ${s} | ${v.echantillon} | ${v.concordants} | ${v.ancien} | ${v.nouveau} | ${v.petites} |`),
];
console.log(lignes.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, lignes.join("\n") + "\n", { flag: "a" });
if (!Object.values(criteres).every((c) => c.ok)) {
  console.error("❌ Au moins un critère n'est pas atteint.");
  process.exit(1);
}
