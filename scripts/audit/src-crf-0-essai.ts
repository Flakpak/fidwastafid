// ============================================================
// FIDWASTAFID — Audit SRC-CRF-0 : essai d'extraction d'un catalogue PDF
// (schéma du lot P : pdftotext, puis Claude Haiku 4.5 en vision, puis
// recoupement OBLIGATOIRE de chaque prix avec la couche texte de la page).
// Lecture seule, non branché au pipeline. Aucune requête vers l'enseigne :
// lit les PDF déjà téléchargés (src-crf-0.ts pdf <dossier>).
//
// Requiert pdftoppm et pdftotext (poppler) et ANTHROPIC_API_KEY.
// Appel en fetch brut, comme apps/pipeline/extract-catalogue.mjs (le SDK
// n'est pas une dépendance du dépôt).
//
// Usage : tsx scripts/audit/src-crf-0-essai.ts <dossier> hyper:2,8,10 market:2,3,4
// Sortie : <dossier>/essai.json et un résumé sur la sortie standard.
// ============================================================

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MODELE = "claude-haiku-4-5";
/** Tarif Claude Haiku 4.5, $ par million de jetons (entrée, sortie). */
const PRIX_ENTREE = 1;
const PRIX_SORTIE = 5;
const DPI = 110;

const CONSIGNE = `Tu lis UNE page d'un catalogue promotionnel d'hypermarché marocain.
Extrais CHAQUE offre de la page. Réponds UNIQUEMENT par un tableau JSON, sans texte autour.
Chaque élément :
{"titre": "marque + produit + contenance",
 "prix_promo": 23.90,            // nombre en MAD, obligatoire
 "prix_normal": 38.95,           // prix barré / ancien prix en MAD, ou null s'il n'y en a pas
 "type": "remise",               // "remise" (prix barré), "multi" (X achetés = Y offerts, 2e à -50 %, lot offert), "prix_seul" (pas de prix barré ni d'offre multiple)
 "mention": "valable en magasin"  // mention de lieu ou de conditions lue sur la page, ou null
}
Règles : ne devine jamais un prix ; un produit coupé, flou ou dont le prix est illisible est ignoré.
Les centimes sont souvent écrits en petit à côté (« 23 Dh ,90 » = 23.90). « ECONOMISEZ 15Dh » n'est pas un prix.`;

type Offre = { titre: string; prix_promo: number; prix_normal: number | null; type: string; mention: string | null };

/** Couche texte d'une page, espaces retirés (les chiffres y sont souvent espacés : « 3 2 , 90 »). */
export const texteCompact = (t: string) => t.replace(/\s+/g, "");

/**
 * Un prix est confirmé si la couche texte le porte : « 23,90 » (sous-chaîne : une
 * fois les espaces retirés, les prix voisins se collent, « ,9023,9038,90 »), ou la
 * partie entière suivie de « Dh » avec ses centimes « ,90 » à moins de 40 caractères
 * (mise en page « 2 3 Dh ,90 »), ou pour un prix rond « 119Dh ». Limite : un prix
 * court peut être trouvé dans un plus long (3,90 dans 23,90) ; à resserrer au lot P.
 */
export function prixConfirme(prix: number, compact: string) {
  if (!(prix > 0)) return false;
  const [e, d = "00"] = prix.toFixed(2).split(".");
  if (compact.includes(`${e},${d}`) || compact.includes(`${e}.${d}`)) return true;
  for (const m of compact.matchAll(new RegExp(`${e}Dh`, "g"))) {
    if (d === "00") return true;
    const fenetre = compact.slice(Math.max(0, m.index! - 40), m.index! + 40);
    if (fenetre.includes(`,${d}`)) return true;
  }
  return false;
}

async function lirePage(png: Buffer) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: MODELE,
      max_tokens: 8000,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/png", data: png.toString("base64") } },
            { type: "text", text: CONSIGNE },
          ],
        },
      ],
    }),
  });
  const corps: any = await res.json();
  if (!res.ok) throw new Error(`API ${res.status} : ${JSON.stringify(corps).slice(0, 300)}`);
  const texte = corps.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  const json = texte.slice(texte.indexOf("["), texte.lastIndexOf("]") + 1);
  let offres: Offre[] = [];
  try {
    offres = JSON.parse(json);
  } catch {
    console.log(`   réponse illisible : ${texte.slice(0, 200)}`);
  }
  return { offres, usage: corps.usage, stop: corps.stop_reason };
}

async function main() {
  const [dossier, ...specs] = process.argv.slice(2);
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY absente");
  const resultat: any[] = [];
  let entree = 0;
  let sortie = 0;
  for (const spec of specs) {
    const [nom, liste] = spec.split(":");
    const pdf = join(dossier, `${nom}.pdf`);
    for (const page of liste.split(",").map(Number)) {
      const base = join(dossier, `${nom}-p${page}`);
      execFileSync("pdftoppm", ["-r", String(DPI), "-f", String(page), "-l", String(page), "-singlefile", "-png", pdf, base]);
      execFileSync("pdftotext", ["-layout", "-f", String(page), "-l", String(page), pdf, `${base}.txt`]);
      const compact = texteCompact(readFileSync(`${base}.txt`, "utf8"));
      const { offres, usage, stop } = await lirePage(readFileSync(`${base}.png`));
      entree += usage.input_tokens;
      sortie += usage.output_tokens;
      const verifiees = offres.map((o) => ({
        ...o,
        promo_confirme: prixConfirme(o.prix_promo, compact),
        barre_confirme: o.prix_normal ? prixConfirme(o.prix_normal, compact) : null,
      }));
      const prix = verifiees.flatMap((o) => [o.promo_confirme, ...(o.barre_confirme === null ? [] : [o.barre_confirme])]);
      const ligne = {
        catalogue: nom,
        page,
        couche_texte: compact.length,
        offres: offres.length,
        avec_barre: offres.filter((o) => o.prix_normal).length,
        multi: offres.filter((o) => o.type === "multi").length,
        prix_lus: prix.length,
        prix_confirmes: prix.filter(Boolean).length,
        jetons: usage,
        stop,
        detail: verifiees,
      };
      resultat.push(ligne);
      console.log(
        `${nom} p${page} : texte ${compact.length} car., ${ligne.offres} offres, ${ligne.avec_barre} barrées, ${ligne.multi} multi, prix confirmés ${ligne.prix_confirmes}/${ligne.prix_lus}, jetons ${usage.input_tokens}+${usage.output_tokens}`
      );
    }
  }
  const cout = (entree * PRIX_ENTREE + sortie * PRIX_SORTIE) / 1e6;
  console.log(`Jetons : ${entree} en entrée, ${sortie} en sortie ; coût de l'essai : $${cout.toFixed(4)} ; par page : $${(cout / resultat.length).toFixed(4)}`);
  writeFileSync(join(dossier, "essai.json"), JSON.stringify({ modele: MODELE, dpi: DPI, entree, sortie, cout, pages: resultat }, null, 2));
}

await main();
