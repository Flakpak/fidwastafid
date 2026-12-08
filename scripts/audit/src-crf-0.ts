// ============================================================
// FIDWASTAFID — Audit SRC-CRF-0 : promotions carrefour.ma par format.
// Lecture seule, non branché au pipeline. Toutes les requêtes passent par
// client.ts (robots.txt, User-Agent déclaré, 2 s, plafond AUDIT_MAX_PAR_SITE).
//
// Même appel que la page /promotions du site (chunk 8641, fonction C) :
// GET backend.carrefour.ma/api/products?status=active&isPromotion=true&limit=&page=&enseigneId=
// Dates de promo par format : product.enseignes[] (useCustomPromotionDates).
//
// Usage : tsx scripts/audit/src-crf-0.ts [formats|catalogues|tout|pdf <dossier>|runner <dossier>]
// Sortie : $AUDIT_ETAT/crf/*.json (brut) et resume.json.
// ============================================================

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ETAT, budget, lire, telecharger } from "./client.ts";

const API = "https://backend.carrefour.ma/api";
export const FORMATS: Record<string, string> = {
  carrefour: "cmij1qmkf0000qcupppcswkmj",
  market: "cmij1qmnj0001qcuph2ax9opq",
  gourmet: "cmij1qmqn0002qcupna1jbk02",
  express: "cmij1qmtp0003qcup324gx9ig",
};
const LIMITE = 100;
const SORTIE = join(ETAT, "crf");

type Produit = Record<string, any>;

/** Dates de promo du produit pour un format (même règle que la fonction m du site). */
export function datesPromo(p: Produit, enseigneId?: string) {
  const e = enseigneId ? p.enseignes?.find((x: any) => x.enseigneId === enseigneId) : null;
  const perso = e?.useCustomPromotionDates;
  return {
    debut: (perso ? e.promotionStartDate ?? p.promotionStartDate : p.promotionStartDate) ?? null,
    fin: (perso ? e.promotionEndDate ?? p.promotionEndDate : p.promotionEndDate) ?? null,
  };
}

export function enCours(p: Produit, enseigneId: string | undefined, maintenant = new Date()) {
  if (p.isPromotion !== true) return false;
  const { debut, fin } = datesPromo(p, enseigneId);
  if (debut && new Date(debut) > maintenant) return false;
  if (fin && new Date(fin) < maintenant) return false;
  return true;
}

export function remise(p: Produit) {
  const prix = Number(p.price);
  const barre = Number(p.crossedPrice);
  if (!(prix > 0) || !(barre > prix)) return null;
  return Math.round((1 - prix / barre) * 1000) / 10;
}

async function toutesPages(base: string, nom: string) {
  const produits: Produit[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await lire(`${base}&limit=${LIMITE}&page=${page}`, "application/json");
    if (r.statut !== 200) throw new Error(`HTTP ${r.statut} sur ${r.url}`);
    const d = JSON.parse(r.corps);
    produits.push(...(d.products ?? []));
    writeFileSync(join(SORTIE, `${nom}-p${page}.json`), r.corps);
    if (!d.pagination?.hasNextPage) break;
  }
  return produits;
}

async function formats() {
  const resume: Record<string, any> = {};
  for (const [nom, id] of Object.entries(FORMATS)) {
    const produits = await toutesPages(`${API}/products?status=active&isPromotion=true&enseigneId=${id}`, nom);
    const courants = produits.filter((p) => enCours(p, id));
    const avecBarre = courants.filter((p) => remise(p) !== null);
    const cible = avecBarre.filter((p) => remise(p)! >= 30 && remise(p)! <= 80);
    resume[nom] = {
      lus: produits.length,
      en_cours: courants.length,
      avec_prix_barre: avecBarre.length,
      remise_30_80: cible.length,
      produits_30_80: cible.map((p) => ({ slug: p.slug, titre: p.name ?? p.title, prix: p.price, barre: p.crossedPrice, remise: remise(p), fin: datesPromo(p, id).fin })),
      tous_en_cours: courants.map((p) => ({ slug: p.slug, titre: p.name ?? p.title, prix: p.price, barre: p.crossedPrice, fin: datesPromo(p, id).fin })),
    };
    console.log(`${nom}: ${produits.length} lus, ${courants.length} en cours, ${avecBarre.length} avec prix barré, ${cible.length} à 30-80 %`);
  }
  writeFileSync(join(SORTIE, "resume-formats.json"), JSON.stringify(resume, null, 2));
}

async function catalogues() {
  for (const chemin of ["catalogues", "enseignes"]) {
    const r = await lire(`${API}/${chemin}`, "application/json");
    writeFileSync(join(SORTIE, `${chemin}.json`), r.corps);
    console.log(`/api/${chemin}: HTTP ${r.statut}, ${r.corps.length} octets`);
  }
}

/** Catalogues retenus pour l'essai (02/12 → 09/12) : hyper en français, Market. */
export const CATALOGUES_ESSAI = {
  hyper: "https://assets.carrefour.ma/data/catalogues/pdfs/catalogue-1794562346820-iu522jtuv59t.pdf",
  market: "https://assets.carrefour.ma/data/catalogues/pdfs/catalogue-1794494241060-69ugfyiknjkx.pdf",
};

/** Télécharge les 2 PDF dans un dossier hors dépôt (argument 3). */
async function pdf(dossier: string) {
  mkdirSync(dossier, { recursive: true });
  for (const [nom, url] of Object.entries(CATALOGUES_ESSAI)) {
    const r = await telecharger(url, join(dossier, `${nom}.pdf`));
    console.log(`${nom}: HTTP ${r.statut}, ${r.octets} octets, ${r.type}`);
  }
}

/** Essai depuis un runner GitHub : page promotions, API produits (1 page), catalogues, puis les 2 PDF. */
async function runner(dossier: string) {
  for (const url of ["https://carrefour.ma/promotions/", `${API}/products?status=active&isPromotion=true&enseigneId=${FORMATS.carrefour}&limit=${LIMITE}&page=1`, `${API}/catalogues`]) {
    const r = await lire(url, url.includes("/api/") ? "application/json" : "*/*");
    console.log(`HTTP ${r.statut} ${r.corps.length} octets : ${url}`);
  }
  await pdf(dossier);
}

mkdirSync(SORTIE, { recursive: true });
const quoi = process.argv[2] ?? "tout";
if (quoi === "formats" || quoi === "tout") await formats();
if (quoi === "catalogues" || quoi === "tout") await catalogues();
if (quoi === "pdf") await pdf(process.argv[3] ?? join(ETAT, "pdf"));
if (quoi === "runner") await runner(process.argv[3] ?? join(ETAT, "pdf"));
console.log(`Budget carrefour.ma : ${budget(API)} requête(s)`);
