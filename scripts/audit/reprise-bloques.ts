// ============================================================
// FIDWASTAFID — Reprise des enseignes bloquées (lot SRC-HT-2, lot A). NON BRANCHÉ AU PIPELINE.
//
// Un seul essai signé par enseigne, 3 requêtes au plus par site (redirections comprises) :
//   1. robots.txt ; 2. s'il répond 200 et l'autorise, l'accueil ; 3. une page de promotions.
// Premier 401, 403, 429 ou défi : arrêt du site. Aucun contournement. Aucune écriture hors du dossier de sortie.
// Liste : scripts/audit/src-ht-2/bloques.json. À relancer à l'identique après l'accord Cloudflare, depuis un runner
// GitHub avec le secret WEB_BOT_AUTH_PRIVATE_KEY :
//   AUDIT_ETAT=<dossier> apps/pipeline/node_modules/.bin/tsx scripts/audit/reprise-bloques.ts [nom…]
// Sortie : <AUDIT_ETAT>/lot-a.json, journal.jsonl et un tableau sur la sortie standard.
// ============================================================
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { enParallele, ouvrirSite, SignatureImpossible } from "./src-ht-2/commun.mjs";
import { liens, montantsVisibles, titrePage } from "./src-ht-2/analyse.mjs";

type Cible = { nom: string; accueil: string; promos: string | null; vendeurs?: string[]; note?: string };
type Page = { url: string; statut?: number | null; erreur?: string; type?: string; corps?: string; finale?: string; nature?: { famille: string; detail: string } };

const PLAFOND = 3;
const dossier = process.env.AUDIT_ETAT;
if (!dossier) throw new Error("AUDIT_ETAT manquant (dossier hors dépôt)");
mkdirSync(dossier, { recursive: true });
const cibles: Cible[] = JSON.parse(readFileSync(new URL("./src-ht-2/bloques.json", import.meta.url), "utf8"));
const filtre = process.argv.slice(2);

const resume = (p: Page | null) =>
  p && {
    url: p.url,
    finale: p.finale,
    statut: p.statut ?? null,
    erreur: p.erreur,
    nature: p.nature,
    ...(p.corps !== undefined ? { titre: titrePage(p.corps), octets: p.corps.length, prixVisibles: montantsVisibles(p.corps).length } : {}),
  };

/** Vendeurs lus dans une page de marjanemall.ma : { vendeur: nombre }. */
const vendeurs = (corps = "") => {
  const t: Record<string, number> = {};
  for (const m of corps.replace(/\\"/g, '"').matchAll(/"seller_name":"([^"]*)"/g)) t[m[1]!] = (t[m[1]!] ?? 0) + 1;
  return t;
};

async function essayer(c: Cible) {
  const site = ouvrirSite({ nom: c.nom, budget: PLAFOND, dossier: dossier!, rejeu: process.env.REJEU === "1" });
  await site.verifierSignature();
  const robots = await site.robots(c.accueil);
  let accueil: Page | null = null;
  let promos: Page | null = null;
  if (robots.statut === 200) {
    accueil = (await site.lire(c.accueil)) as Page;
    if (accueil.statut === 200 && !site.etat.arret) {
      const url = c.promos ?? liens(accueil.corps!, accueil.finale ?? c.accueil).promos[0] ?? null;
      if (url) promos = (await site.lire(url, url.includes("/wp-json/") ? { accept: "application/json" } : {})) as Page;
    }
  }
  const refus = [promos, accueil, robots as Page].find((p) => p && (p.nature?.famille ?? "aucun") !== "aucun") ?? null;
  const verdict = refus
    ? (refus.nature!.famille as string)
    : robots.statut !== 200
      ? "sans-robots-200"
      : accueil?.statut === 200
        ? promos?.statut === 200
          ? "repond"
          : "repond-accueil-seul"
        : accueil?.type === "robots"
          ? "interdit-robots"
          : "injoignable";
  return {
    nom: c.nom,
    verdict,
    detail: refus?.nature?.detail ?? accueil?.erreur ?? "",
    ou: refus?.url ?? null,
    entetesRefus: refus && "entetes" in refus ? (refus as { entetes?: Record<string, string> }).entetes : undefined,
    robots: { url: robots.url, statut: robots.statut, erreur: robots.erreur, crawlDelay: robots.crawlDelay ?? null, contenu: robots.contenu?.slice(0, 4000) },
    accueil: resume(accueil),
    promos: resume(promos),
    ...(c.vendeurs ? { vendeurs: vendeurs(promos?.corps ?? accueil?.corps) } : {}),
    requetes: site.etat.requetes,
    note: c.note,
  };
}

try {
  const choisies = cibles.filter((c) => filtre.length === 0 || filtre.includes(c.nom));
  const resultats = await enParallele(choisies, 8, essayer);
  writeFileSync(join(dossier, "lot-a.json"), JSON.stringify(resultats, null, 1));
  console.log("| Enseigne | robots.txt | Accueil | Promotions | Verdict | Nature | Requêtes |\n|---|---|---|---|---|---|---:|");
  const cellule = (p: { statut: number | null; erreur?: string } | null) => (p ? String(p.statut ?? p.erreur) : "—");
  for (const r of resultats) console.log(`| ${r.nom} | ${cellule(r.robots)} | ${cellule(r.accueil)} | ${cellule(r.promos)} | ${r.verdict} | ${r.detail} | ${r.requetes} |`);
} catch (err) {
  if (err instanceof SignatureImpossible) console.error("::error::signature impossible : arrêt complet, aucune requête envoyée");
  throw err;
}
