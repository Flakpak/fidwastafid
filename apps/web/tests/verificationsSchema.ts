/**
 * FIX-VERIF — le corps de POST /api/v1/ingestion/verifications, tel que le pipeline le fabrique
 * (evaluer, verifierDeal, allegerVerifications : les vraies fonctions), doit passer verificationsSchema.
 * Constat du run du 21/12 : HTTP 400 « Corps invalide » sur 37 candidats (une rupture porte offre.prix = null).
 * Aucun réseau, aucune base : faux ouvreur d'URL. Le corps est sérialisé en JSON comme le client le fait.
 * Usage : tsx tests/verificationsSchema.ts
 */
import { allegerVerifications, ecrireEtatSourceRetiree } from "../../pipeline/_lib/collecteApi.mjs";
import { evaluer, verifierDeal } from "../../pipeline/_lib/verifierDisparus.mjs";
import { sourceRetireeSchema, verificationsSchema } from "../src/app/api/v1/_lib/ingestion/schemas.js";
import { lireJson } from "../src/app/api/v1/_lib/ingestion/routeur.js";

let ok = 0;
let ko = 0;
function check(libelle: string, condition: boolean, detail?: unknown) {
  if (condition) {
    ok++;
    console.log(`  ok  - ${libelle}`);
  } else {
    ko++;
    console.log(`FAIL  - ${libelle}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  }
}

type Reponse = { code?: number; urlFinale?: string; texte?: string; erreur?: string };
let n = 0;
const deal = (source: string, handle: string, extra: Record<string, unknown> = {}) => ({
  id: String(1000 + ++n),
  public_id: `pub${n}`,
  enseigne_id: 5,
  titre: `Produit ${handle}`,
  lien: `https://kiabi.ma/products/${handle}`,
  vu_le: new Date(Date.now() - 6 * 86_400_000),
  statut: "publie",
  source,
  prix_promo: "100.00",
  prix_normal: "200.00",
  categorie: null,
  date_fin: null,
  prix: 100,
  age: 6,
  ...extra,
});
const shopify = (variants: unknown[]) => JSON.stringify({ variants });
const reponses = new Map<string, Reponse>();
const lien = (handle: string, r: Reponse) => reponses.set(`https://kiabi.ma/products/${handle}`, { urlFinale: `https://kiabi.ma/products/${handle}`, ...r });
const api = (handle: string, r: Reponse) => reponses.set(`https://kiabi.ma/products/${handle}.js`, r);
const ouvrirUrl = async (url: string): Promise<Reponse> => reponses.get(url) ?? { code: 404, urlFinale: url };

// Chaque cas : une forme d'offre ou de réponse que les règles peuvent produire.
const candidats = [
  deal("kiabi", "absent"), // 404 → disparu_enseigne, offre null
  deal("kiabi", "rupture"), // offre {disponible:false, prix:null, barre:null}
  deal("kiabi", "conserve"), // prix identique, barre null
  deal("kiabi", "maj"), // prix changé avec barre → prix_mis_a_jour
  deal("kiabi", "terminee"), // prix changé sans barre → promo_terminee
  deal("kiabi", "panne-courte"), // inconclusif, erreur courte
  deal("kiabi", "panne-longue"), // inconclusif, erreur de 5 000 signes
  deal("kiabi", "vieux", { age: 30 }), // inconclusif > 21 j → non_revu_21j
  deal("kiabi", "url-longue"), // redirection avec une URL de 3 000 signes
  deal("kiabi", "titre-long", { titre: "T".repeat(900) }), // titre au-delà de 500
  deal("kiabi", "api-illisible"), // lecture impossible → inconclusif, offre null
];
lien("absent", { code: 404 });
lien("rupture", { code: 200, texte: "<html></html>" });
api("rupture", { code: 200, texte: shopify([{ available: false, price: 10000 }]) });
lien("conserve", { code: 200, texte: "" });
api("conserve", { code: 200, texte: shopify([{ available: true, price: 10000, compare_at_price: 10000 }]) });
lien("maj", { code: 200, texte: "" });
api("maj", { code: 200, texte: shopify([{ available: true, price: 12000, compare_at_price: 20000 }]) });
lien("terminee", { code: 200, texte: "" });
api("terminee", { code: 200, texte: shopify([{ available: true, price: 20000, compare_at_price: null }]) });
lien("panne-courte", { erreur: "délai dépassé" });
lien("panne-longue", { erreur: "E".repeat(5000) });
lien("vieux", { code: 503 });
lien("url-longue", { code: 200, urlFinale: `https://kiabi.ma/products/url-longue?${"a=b&".repeat(750)}`, texte: "" });
api("url-longue", { code: 200, texte: shopify([{ available: true, price: 10000 }]) });
lien("titre-long", { code: 200, texte: "" });
api("titre-long", { code: 200, texte: shopify([{ available: true, price: 10000 }]) });
lien("api-illisible", { code: 200, texte: "" });
api("api-illisible", { code: 200, texte: "pas du json " + "x".repeat(2000) });

const actifs = new Map([["kiabi", 100]]);
const temoins = new Map([["kiabi", []]]);
const { verifications } = await evaluer({ candidats, actifs, temoins } as never, { ouvrirUrl: ouvrirUrl as never });

// Décisions de portée plus rare : non_revu_7j (source sans extraction) et bloque_garde_fou (garde-fou + témoins KO).
lien("sans-extraction", { code: 200, texte: "" });
verifications.push(await verifierDeal(deal("kiabi", "sans-extraction", { age: 9 }) as never, ouvrirUrl as never, new Set(["kiabi"])));
const garde = [deal("kiabi", "gf-1"), deal("kiabi", "gf-2")];
const tem = Array.from({ length: 5 }, (_, i) => deal("kiabi", `tem-${i}`, { age: 1 }));
for (const t of tem) lien(t.lien.split("/").pop()!, { code: 500 });
const gf = await evaluer({ candidats: garde, actifs: new Map([["kiabi", 2]]), temoins: new Map([["kiabi", tem]]) } as never, { ouvrirUrl: ouvrirUrl as never });
verifications.push(...gf.verifications);

const decisions = new Set(verifications.map((v: { decision: string }) => v.decision));
for (const d of ["disparu_enseigne", "rupture", "conserve", "prix_mis_a_jour", "promo_terminee", "inconclusif", "non_revu_21j", "non_revu_7j", "bloque_garde_fou"]) {
  check(`le scénario produit la décision « ${d} »`, decisions.has(d), [...decisions]);
}

// Le corps réellement envoyé : allégé, puis sérialisé en JSON (undefined disparaît, Date devient texte).
const corps = JSON.parse(JSON.stringify({ verifications: allegerVerifications(verifications) }));
const r = verificationsSchema.safeParse(corps);
const echecs = r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`);
check("le corps produit par le pipeline passe verificationsSchema", r.success, echecs);
const champsEnCause = [...new Set(echecs.map((e) => e.replace(/\.\d+\./, ".N.").split(" : ")[0]))];
if (champsEnCause.length) console.log(`       champs en cause : ${champsEnCause.join(", ")}`);

// Bornes : le pipeline tronque, le schéma refuse ce qui dépasse ou n'est pas fini.
const un = corps.verifications.find((v: { decision: string }) => v.decision === "conserve");
type V = { deal: { titre: string }; reponse: { erreur?: string | null; urlFinale?: string | null }; offre?: { prix?: unknown; barre?: unknown; dateFin?: unknown } | null; decision: string; verifieLe?: string };
const avec = (m: (v: V) => void) => {
  const copie = JSON.parse(JSON.stringify({ verifications: [un] }));
  m(copie.verifications[0]);
  return verificationsSchema.safeParse(copie).success;
};
check("erreur de réponse tronquée à 500 signes côté pipeline", corps.verifications.every((v: V) => (v.reponse.erreur ?? "").length <= 500));
check("URL finale tronquée à 2 000 signes côté pipeline", corps.verifications.every((v: V) => (v.reponse.urlFinale ?? "").length <= 2000));
check("titre tronqué à 500 signes côté pipeline", corps.verifications.every((v: V) => v.deal.titre.length <= 500));
check("refuse une erreur de 501 signes (jamais tronquée par le schéma)", !avec((v) => (v.reponse.erreur = "e".repeat(501))));
check("refuse un prix non numérique", !avec((v) => (v.offre!.prix = "12")));
check("refuse un prix barré non numérique", !avec((v) => (v.offre!.barre = "12")));
check("refuse une décision inconnue", !avec((v) => (v.decision = "autre")));
check("accepte un prix null (rupture)", avec((v) => (v.offre!.prix = null)));
check("accepte une offre absente", avec((v) => delete v.offre));
check("accepte une offre null", avec((v) => (v.offre = null)));
check("accepte une date de fin, ou aucune (SRC-6)", avec((v) => (v.offre!.dateFin = "2027-01-31")) && avec((v) => (v.offre!.dateFin = null)));
check("refuse une date de fin qui n'est pas un jour", !avec((v) => (v.offre!.dateFin = "31 janvier")));
check("accepte verifieLe absent", avec((v) => delete v.verifieLe));

// Autre route à risque identique : le détail d'une source retirée (message réseau long) est tronqué à 300 signes.
let corpsRetiree: unknown;
await ecrireEtatSourceRetiree({ put: async (_c: string, corps: unknown) => void (corpsRetiree = JSON.parse(JSON.stringify(corps))) } as never, "diamantine", { accessible: false, detail: "D".repeat(900) });
check("détail de source retirée tronqué : accepté par sourceRetireeSchema", sourceRetireeSchema.safeParse(corpsRetiree).success);

// Refus 400 : le chemin du champ, jamais sa valeur.
const mauvais = JSON.parse(JSON.stringify(corps));
mauvais.verifications[12 % mauvais.verifications.length].offre = { prix: "SECRET-123", barre: null };
mauvais.verifications[0].decision = "VALEUR-SECRETE";
const lu = lireJson(Buffer.from(JSON.stringify(mauvais)), verificationsSchema);
if (lu.ok) check("le corps invalide est refusé", false);
else {
  const texte = JSON.stringify(await lu.reponse.json());
  check("le refus est un 400", lu.reponse.status === 400);
  check("le refus nomme le chemin verifications[N].offre.prix", /verifications\[\d+\]\.offre\.prix/.test(texte), texte);
  check("le refus nomme le chemin verifications[0].decision", texte.includes("verifications[0].decision"), texte);
  check("le refus ne contient aucune valeur reçue", !/SECRET/.test(texte), texte);
}

console.log(`\n${ok} ok, ${ko} échec(s)`);
process.exit(ko === 0 ? 0 : 1);
