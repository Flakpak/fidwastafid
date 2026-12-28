// ============================================================
// FIDWASTAFID — essai unique de www.marjane.ma (audit, NON BRANCHÉ AU PIPELINE, aucune écriture en base)
//
// Deux envois au plus, client commun signé : robots.txt, puis une page de rayon si robots.txt répond 200 et l'autorise.
// Toute réponse autre que 200 (redirection, 401, 403, 429, 5xx) et tout défi arrêtent l'essai : redirection notée, jamais
// suivie ; aucun réessai. Chaque réponse est gardée, refus compris : code, en-têtes utiles, titre, texte visible.
// Usage (runner GitHub) : AUDIT_ETAT=<dossier> tsx scripts/audit/src-7/marjane.mjs
// ============================================================
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { creerClient } from "../../../packages/robot/client.mjs";
import { arretCollecte } from "../../../apps/pipeline/robots.mjs";
import { natureBlocage } from "../src-ht-2/commun.mjs";
import { lireListe } from "../src-ht-2/nouvelles.mjs";
import { montantsAffiches } from "./lecture.mjs";

const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");
export const ORIGINE = "https://www.marjane.ma";
export const PAGE = `${ORIGINE}/courses-en-ligne/414-petit-electromenager-multimedia/415-appareils-cuisson/416-four-posable`;
const ENVOIS_MAX = 2;
const ENTETES = ["server", "cf-mitigated", "cf-ray", "location"];

const sansScript = (html) => {
  const $ = cheerio.load(html);
  $("script,style,noscript,template").remove();
  return $;
};
/** Titre et texte visible d'une réponse ; un texte brut (robots.txt) est gardé tel quel. */
export function texteVisible(corps, type) {
  if (!/html/i.test(type ?? "") && !/^\s*</.test(corps)) return { titre: null, texte: corps.slice(0, 2000) };
  const $ = sansScript(corps);
  const titre = $("title").first().text().trim() || null;
  $("body *").append(" ");
  return { titre, texte: $("body").text().replace(/\s+/g, " ").trim().slice(0, 2000) };
}
/** Ce que le HTML contient sans exécuter ni lire aucun script. */
export function compterPage(corps) {
  const html = sansScript(corps).html();
  const $ = cheerio.load(html);
  const barres = $("del,s,strike,[class*='line-through'],[class*='old-price'],[class*='regular-price'],[class*='price-old'],[class*='barre']").filter((_, e) => /\d/.test($(e).text()) && $(e).text().trim().length < 40);
  const { produits } = lireListe(html, PAGE, { accueil: ORIGINE });
  return { produits: produits.length, produitsBarres: produits.filter((p) => p.barre).length, prix: montantsAffiches(html).length, prixBarres: barres.length, exemples: produits.slice(0, 3).map(({ titre, prix, barre, lien }) => ({ titre, prix, barre, lien })) };
}

export async function essai({ dossier, cle = process.env.WEB_BOT_AUTH_PRIVATE_KEY ?? "", envoi = (...a) => fetch(...a), delaiMinMs = 2000, options = {} }) {
  mkdirSync(dossier, { recursive: true });
  const reponses = [];
  let envois = 0;
  let arret = null;
  const client = creerClient({
    cleSignature: cle,
    arret: arretCollecte,
    delaiMinMs,
    ...options,
    observateur: {
      avant(url) {
        if (arret) throw new Error(`essai arrêté : ${arret}`);
        if (new URL(url).origin !== ORIGINE) throw new Error(`hors de l'essai : ${url}`);
        if (envois >= ENVOIS_MAX) throw new Error("deux envois déjà faits");
        envois++;
      },
    },
    // Même envoi que le client, réponse gardée avant qu'il ne la rejette.
    envoyer: async (url, o) => {
      try {
        const res = await envoi(url, o);
        const corps = await res.clone().text();
        const entetes = Object.fromEntries(res.headers);
        const nature = natureBlocage(res.status, entetes, corps);
        if (res.status !== 200 || nature.famille !== "aucun") arret = `HTTP ${res.status} sur ${url}`;
        const r = { url, statut: res.status, entetes: Object.fromEntries(ENTETES.map((k) => [k, entetes[k] ?? null])), ...texteVisible(corps, entetes["content-type"]), octets: corps.length, nature };
        reponses.push(r);
        writeFileSync(join(dossier, `marjane-${reponses.length}.txt`), corps);
        appendFileSync(join(dossier, "journal.jsonl"), JSON.stringify({ site: "marjane", url, statut: res.status }) + "\n");
        return res;
      } catch (err) {
        arret ??= `échec d'envoi sur ${url}`;
        reponses.push({ url, erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message) });
        throw err;
      }
    },
  });

  let fin = null;
  let page = null;
  try {
    const regles = await client.regles(ORIGINE);
    if (!arret && regles.contenu !== undefined) {
      const res = await client.requeter(PAGE, { headers: { Accept: "text/html,application/xhtml+xml", "Accept-Language": "fr-FR,fr;q=0.9" }, delaiMs: 25_000 });
      if (res.status === 200) page = compterPage(await res.text());
    }
  } catch (err) {
    fin = err.message;
  }
  const bilan = { le: new Date().toISOString(), envois, arret, fin, reponses, page };
  writeFileSync(join(dossier, "marjane.json"), JSON.stringify(bilan, null, 1));
  return bilan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bilan = await essai({ dossier: process.env.AUDIT_ETAT });
  console.log(JSON.stringify(bilan, null, 1));
}
