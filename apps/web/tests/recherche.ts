/**
 * RECH-1 — jeu de contrôle de la recherche par mots (amendement 61).
 *
 * FIGÉ dans un commit AVANT le code de recherche : les attendus ci-dessous ne
 * sont jamais réglés après avoir vu un résultat. Ce fichier ne dépend que de
 * l'interface publique : les routes GET /api/v1/deals et /api/v1/deals/compte,
 * et deux fonctions de normalisation (`normaliserTexte`, `sqlNormaliser`).
 *
 * Titres d'essai : insérés avec des enseignes d'essai, supprimés à la fin.
 * Toutes les comparaisons se font sur les offres d'essai seulement (les
 * autres offres de la base ne les perturbent pas), sauf le contrôle
 * « total affiché = nombre d'offres parcourues », fait sur la base entière.
 */
import { closePool, query } from "@fidwastafid/db";
import { generatePublicId } from "@fidwastafid/schemas";
import { GET as getListe } from "../src/app/api/v1/deals/route.js";
import { GET as getCompte } from "../src/app/api/v1/deals/compte/route.js";
import { normaliserTexte, sqlNormaliser } from "../src/lib/recherche/normalisation.js";

let pass = 0;
let fail = 0;
function check(label: string, condition: boolean): void {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

// ---------------------------------------------------------------------------
// Titres d'essai. Clé -> [titre, catégorie, enseigne]
// ---------------------------------------------------------------------------
type Ens = "gen" | "carrefour" | "monjouet";
const TITRES: Record<string, [string, string, Ens]> = {
  // Télévision (chaque titre porte au moins un mot cherché dans les titres)
  T1: ["Téléviseur Samsung 55 pouces 4K", "High-Tech", "gen"],
  T2: ["Smart TV LG 43 pouces", "High-Tech", "gen"],
  T3: ["TV Samsung Crystal 50", "High-Tech", "gen"],
  T4: ["Écran PC gaming 27 pouces", "High-Tech", "gen"],
  T5: ["Télévision Hisense 65 pouces", "High-Tech", "gen"],
  T7: ["Support mural TV orientable", "High-Tech", "gen"],
  T8: ["Samsung TV تلفاز 55", "High-Tech", "gen"],
  // Réfrigérateur
  F1: ["Réfrigérateur Samsung 380L No Frost", "Électroménager", "gen"],
  F2: ["Frigo américain LG side by side", "Électroménager", "gen"],
  F3: ["Réfrigérateur ثلاجة Samsung 380L", "Électroménager", "gen"],
  F4: ["Congélateur coffre 200L", "Électroménager", "gen"],
  F5: ["Combiné réfrigérateur-congélateur Beko", "Électroménager", "gen"],
  F6: ["Combiné Frigidaire Whirlpool", "Électroménager", "gen"],
  // Lave-linge et autres « machine »
  L1: ["Lave-linge Hublot 8kg Beko", "Électroménager", "gen"],
  L2: ["Machine à laver Samsung 9kg", "Électroménager", "gen"],
  L3: ["Machine à laver LG غسالة 10kg", "Électroménager", "gen"],
  L4: ["Lave linge séchant Bosch", "Électroménager", "gen"],
  L5: ["Machine à café Delonghi", "Électroménager", "gen"],
  L6: ["Machine à coudre Singer", "Maison", "gen"],
  L7: ["Machinerie industrielle X200", "Bricolage & Jardin", "gen"],
  // Friteuse sans huile
  A1: ["Airfryer Philips 4,1L", "Électroménager", "gen"],
  A2: ["Friteuse sans huile Tefal", "Électroménager", "gen"],
  A3: ["قلاية هوائية Air Fryer 5L", "Électroménager", "gen"],
  A4: ["Air Fryer XXL Ninja", "Électroménager", "gen"],
  A5: ["Friteuse à air chaud Moulinex", "Électroménager", "gen"],
  A6: ["Friteuse électrique 3L", "Électroménager", "gen"],
  // T-shirt
  S1: ["T-shirt homme coton", "Mode", "gen"],
  S2: ["Tshirt sport Nike", "Mode", "gen"],
  S3: ["Tee shirt enfant", "Mode", "gen"],
  S4: ["T shirt femme", "Mode", "gen"],
  // Aspirateur
  V1: ["Aspirateur robot Xiaomi", "Électroménager", "gen"],
  V2: ["Aspirateurs sans fil Dyson", "Électroménager", "gen"],
  V3: ["Aspirateur traîneau Rowenta", "Électroménager", "gen"],
  // Four (et pièges)
  Z1: ["Four encastrable Bosch", "Électroménager", "gen"],
  Z2: ["Four électrique 60L", "Électroménager", "gen"],
  Z3: ["Fours à pizza", "Maison", "gen"],
  Z4: ["Fourchette inox 24 pièces", "Maison", "gen"],
  C1: ["Parfum homme 100ml", "Beauté", "carrefour"],
  C2: ["Lait UHT demi-écrémé", "Alimentaire", "carrefour"],
  // Canapé
  K1: ["Canapé d'angle convertible", "Maison", "gen"],
  K2: ["Canapé 3 places velours", "Maison", "gen"],
  K3: ["Salon d'angle 6 places", "Maison", "gen"],
  K4: ["Sofa lit Ikea", "Maison", "gen"],
  // Poupées
  B1: ["Poupée Barbie Dreamhouse", "Enfants & Jouets", "gen"],
  B2: ["Poupée Mattel Bébé", "Enfants & Jouets", "gen"],
  B3: ["Barbie Voiture rose", "Enfants & Jouets", "gen"],
  // Téléphones (aucun ne contient « iphone »)
  P1: ["Smartphone Samsung Galaxy A54", "Téléphonie & Internet", "gen"],
  P2: ["Téléphone Xiaomi Redmi 12", "Téléphonie & Internet", "gen"],
  // Jouets : par le mot, par le rayon, et un témoin hors rayon
  J1: ["Puzzle 100 pièces", "Enfants & Jouets", "gen"],
  J2: ["Jouet en bois", "Autre", "gen"],
  J3: ["Puzzle paysage 1000 pièces", "Maison", "gen"],
  M1: ["Peluche licorne", "Autre", "monjouet"],
};

const ENSEIGNES: Record<Ens, [string, string]> = {
  gen: ["rech-generique", "Magasin Générique"],
  carrefour: ["rech-carrefour", "Carrefour"],
  monjouet: ["rech-mon-jouet", "Mon Jouet"],
};

const ID: Record<string, string> = {};
const CLE_PAR_ID = new Map<string, string>();
for (const cle of Object.keys(TITRES)) {
  const id = generatePublicId();
  ID[cle] = id;
  CLE_PAR_ID.set(id, cle);
}

// ---------------------------------------------------------------------------
// Appels aux routes
// ---------------------------------------------------------------------------
interface Resultat {
  ids: string[];
  total: number;
  pages: number;
}

/** Parcourt TOUTES les pages (limite 7) et lit le total affiché. */
async function chercher(q: string): Promise<Resultat> {
  const ids: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const p = new URLSearchParams({ q, limit: "7" });
    if (cursor) p.set("cursor", cursor);
    const res = await getListe(new Request(`http://localhost/api/v1/deals?${p.toString()}`));
    if (res.status !== 200) throw new Error(`liste ${res.status} pour « ${q.slice(0, 40)} »`);
    const body = (await res.json()) as { data: { publicId: string }[]; nextCursor: string | null };
    for (const d of body.data) ids.push(d.publicId);
    cursor = body.nextCursor;
    pages++;
  } while (cursor && pages < 5000);
  const rc = await getCompte(new Request(`http://localhost/api/v1/deals/compte?${new URLSearchParams({ q }).toString()}`));
  if (rc.status !== 200) throw new Error(`compte ${rc.status} pour « ${q.slice(0, 40)} »`);
  const total = ((await rc.json()) as { total: number }).total;
  return { ids, total, pages };
}

/** Clés d'essai trouvées (tri alphabétique, pour comparer). */
function cles(r: Resultat): string[] {
  return r.ids
    .map((id) => CLE_PAR_ID.get(id))
    .filter((c): c is string => c !== undefined)
    .sort();
}

const CACHE = new Map<string, Resultat>();
async function trouver(q: string): Promise<string[]> {
  let r = CACHE.get(q);
  if (!r) {
    r = await chercher(q);
    CACHE.set(q, r);
  }
  return cles(r);
}

function egal(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
const sous = (a: string[], b: string[]) => a.every((x) => b.includes(x));

async function memesOffres(label: string, requetes: string[], attendu: string[]): Promise<void> {
  const ensembles = await Promise.all(requetes.map(trouver));
  check(`${label} — mêmes offres pour ${requetes.map((r) => `« ${r} »`).join(", ")}`, ensembles.every((e) => egal(e, ensembles[0]!)));
  check(`${label} — offres attendues ${attendu.join(",")}`, egal(ensembles[0]!, [...attendu].sort()));
}

// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  // ---- insertion -----------------------------------------------------------
  const idEns: Record<string, string> = {};
  for (const [cle, [slug, nom]] of Object.entries(ENSEIGNES)) {
    await query("insert into enseignes (slug, nom) values ($1, $2) on conflict (slug) do nothing", [slug, nom]);
    const r = await query<{ id: string }>("select id from enseignes where slug = $1", [slug]);
    idEns[cle] = r[0]!.id;
  }
  for (const [cle, [titre, categorie, ens]] of Object.entries(TITRES)) {
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       values ($1, $2, $3, $4, 'physique', 10, 'publie', 0)`,
      [ID[cle], titre, idEns[ens], categorie]
    );
  }

  try {
    // ---- 1. équivalents --------------------------------------------------
    console.log("\nÉquivalents français / arabe / darija");
    await memesOffres("télévision", ["télé", "tv", "تلفاز"], ["T1", "T2", "T3", "T5", "T7", "T8"]);
    await memesOffres("réfrigérateur", ["frigo", "réfrigérateur", "تلاجة"], ["F1", "F2", "F3", "F5", "F6"]);
    await memesOffres("lave-linge", ["غسالة", "lave linge", "machine à laver"], ["L1", "L2", "L3", "L4"]);
    await memesOffres("friteuse sans huile", ["airfryer", "قلاية هوائية"], ["A1", "A2", "A3", "A4", "A5", "A6"]);
    await memesOffres("t-shirt", ["tshirt", "t-shirt"], ["S1", "S2", "S3", "S4"]);

    // ---- 2. ordre, pluriel, un mot, mots entiers --------------------------
    console.log("\nOrdre des mots, pluriel, mot seul, mots entiers");
    await memesOffres("ordre des mots", ["samsung tv", "tv samsung"], ["T1", "T3", "T8"]);
    await memesOffres("pluriel", ["aspirateurs", "aspirateur"], ["V1", "V2", "V3"]);
    const machine = await trouver("machine");
    check("« machine » = toutes les offres contenant ce mot (L2, L3, L5, L6)", egal(machine, ["L2", "L3", "L5", "L6"]));
    check("« machine » ne trouve pas « Machinerie » (mot entier)", !machine.includes("L7"));
    const four = await trouver("four");
    check("« four » trouve les fours, au singulier et au pluriel (Z1, Z2, Z3)", egal(four, ["Z1", "Z2", "Z3"]));
    check("« four » : aucune offre due à Carrefour (C1, C2 absentes)", !four.includes("C1") && !four.includes("C2"));
    check("« four » ne trouve pas « Fourchette »", !four.includes("Z4"));
    check("« carrefour » trouve les offres de l'enseigne (C1, C2)", egal(await trouver("carrefour"), ["C1", "C2"]));
    const angle = await trouver("canapé d'angle");
    const canape = await trouver("canapé");
    check("« canapé d'angle » = K1 seulement", egal(angle, ["K1"]));
    check("« canapé d'angle » ⊂ « canapé »", sous(angle, canape) && canape.length > angle.length);
    check("« canapé » trouve aussi « sofa » (K4) mais pas le salon (K3)", canape.includes("K4") && !canape.includes("K3"));

    // ---- 3. un mot ne remonte pas ses voisins ----------------------------
    console.log("\nUn mot tapé ne remonte pas ses voisins");
    check("« barbie » = B1 et B3, pas les autres poupées (B2)", egal(await trouver("barbie"), ["B1", "B3"]));
    check("« poupée » remonte les trois (B1, B2, B3)", egal(await trouver("poupée"), ["B1", "B2", "B3"]));
    check("« iphone » absent des titres → aucun autre téléphone", (await trouver("iphone")).length === 0);

    // ---- 4. enseigne collée ou séparée, rayon -----------------------------
    console.log("\nEnseigne collée ou séparée, rayon");
    check("« mon jouet » trouve l'enseigne Mon Jouet (M1)", (await trouver("mon jouet")).includes("M1"));
    check("« monjouet » trouve l'enseigne Mon Jouet (M1)", (await trouver("monjouet")).includes("M1"));
    const jouet = await trouver("jouet");
    check("« jouet » trouve le mot (J2) et le rayon Enfants & Jouets (J1, B1, B2, B3)", ["J1", "J2", "B1", "B2", "B3"].every((c) => jouet.includes(c)));
    check("« jouet » ne trouve pas un puzzle hors du rayon (J3)", !jouet.includes("J3"));

    // ---- 5. début de mot, faute de frappe, mot inconnu --------------------
    console.log("\nDébut de mot, faute de frappe, mot inconnu");
    const refrig = await trouver("réfrig");
    check("« réfrig » (début de mot) trouve les réfrigérateurs (F1, F3, F5)", ["F1", "F3", "F5"].every((c) => refrig.includes(c)));
    check("« réfrig » ne trouve pas « Frigo » (F2)", !refrig.includes("F2"));
    check("« refrigirateur » (faute) trouve F1", (await trouver("refrigirateur")).includes("F1"));
    check("« aspirrateur » (faute) trouve V1, V2, V3", sous(["V1", "V2", "V3"], await trouver("aspirrateur")));
    const zzz = await chercher("zzzzzz");
    check("« zzzzzz » → 0 offre et total 0", zzz.ids.length === 0 && zzz.total === 0);
    const ref = await trouver("galaxy a54");
    check("une référence n'est jamais corrigée : « a54 » reste exact (P1)", ref.includes("P1") && !ref.includes("P2"));

    // ---- 6. saisies hostiles ---------------------------------------------
    console.log("\nSaisies hostiles : aucune erreur");
    const hostiles = [
      "%",
      "_",
      "\\",
      "'",
      '"',
      "' or 1=1 --",
      '%_\\\'"',
      "",
      "   ",
      "a".repeat(500),
      "tv ".repeat(100),
      "😀😀 tv 😀",
      "télé تلفاز tv",
      "تلفاز samsung télé",
      "un deux trois quatre cinq six sept huit neuf dix onze",
    ];
    for (const h of hostiles) {
      let ok = true;
      try {
        await chercher(h);
      } catch {
        ok = false;
      }
      check(`aucune erreur pour « ${h.slice(0, 30).replace(/\n/g, " ")}${h.length > 30 ? "…" : ""} » (${h.length} caractères)`, ok);
    }
    const dollar = await chercher("%");
    check("« % » seul ne ramène pas tout le catalogue", dollar.ids.length === 0 && dollar.total === 0);

    // ---- 7. total affiché = offres parcourues, sans doublon ---------------
    console.log("\nTotal affiché = nombre d'offres sur toutes les pages, sans doublon");
    const toutes = [
      "télé", "tv", "تلفاز", "frigo", "réfrigérateur", "تلاجة", "غسالة", "lave linge", "machine à laver", "airfryer",
      "قلاية هوائية", "tshirt", "t-shirt", "samsung tv", "tv samsung", "aspirateurs", "aspirateur", "machine", "four",
      "carrefour", "canapé d'angle", "canapé", "barbie", "poupée", "iphone", "mon jouet", "monjouet", "jouet", "réfrig",
      "refrigirateur", "aspirrateur", "zzzzzz", "galaxy a54", ...hostiles,
    ];
    for (const q of toutes) {
      const r = CACHE.get(q) ?? (await chercher(q));
      const sansDoublon = new Set(r.ids).size === r.ids.length;
      check(`« ${q.slice(0, 30)}${q.length > 30 ? "…" : ""} » : total ${r.total} = ${r.ids.length} offres parcourues (${r.pages} pages), sans doublon`, r.total === r.ids.length && sansDoublon);
    }

    // ---- 8. normalisation TS = normalisation SQL --------------------------
    console.log("\nNormalisation TypeScript = normalisation SQL (au moins 200 titres)");
    const titres = genererTitres();
    check(`au moins 200 titres variés (${titres.length})`, titres.length >= 200);
    const lignes = await query<{ n: string; t: string }>(
      `select t, ${sqlNormaliser("t")} as n from unnest($1::text[]) as t`,
      [titres]
    );
    const sql = new Map(lignes.map((l) => [l.t, l.n]));
    const ecarts = titres.filter((t) => sql.get(t) !== normaliserTexte(t));
    for (const t of ecarts.slice(0, 5)) {
      console.log(`    écart : « ${t} » TS=« ${normaliserTexte(t)} » SQL=« ${sql.get(t)} »`);
    }
    check(`TS et SQL donnent le même résultat sur ${titres.length} titres (écarts : ${ecarts.length})`, ecarts.length === 0);
    const attendus: [string, string][] = [
      ["Lave-Linge Samsung", "lave linge samsung"],
      ["Réfrigérateurs", "refrigerateur"],
      ["Cœur de la Machine à laver", "coeur machine laver"],
      ["الغسالة", "غساله"],
      ["غَسَّالَة", "غساله"],
      ["T-shirts  x2 !!", "t shirt x2"],
      ["L'iPhone 15 Pro", "iphone 15 pro"],
    ];
    for (const [entree, sortie] of attendus) {
      check(`normaliserTexte(« ${entree} ») = « ${sortie} »`, normaliserTexte(entree) === sortie);
    }
  } finally {
    await query("delete from deals where public_id = any($1::text[])", [Object.values(ID)]);
    await query("delete from enseignes where slug = any($1::text[])", [Object.values(ENSEIGNES).map((e) => e[0])]);
  }
}

/** Titres variés, déterministes (aucun hasard) : combinaisons + cas limites. */
function genererTitres(): string[] {
  const mots = [
    "Samsung", "LG", "Réfrigérateur", "Lave-linge", "Machine à laver", "TV", "Téléviseur", "ÉCRAN", "Cœur", "Œufs",
    "Aspirateurs", "Friteuse", "Air Fryer", "T-shirt", "Jeans", "Crêpière", "Café", "L'Oréal", "d'angle", "du", "des",
    "les", "la", "le", "et", "en", "aux", "un", "une", "a", "à", "50%", "4K", "55\"", "ps5", "iPhone", "Galaxy",
    "S23", "x2", "100ml", "3L", "Bébé", "Noël", "Français", "naïf", "garçon", "Zoé", "çà", "ÀÉÎÕÜ", "straße", "æther",
    "تلفاز", "الغسالة", "ثلاجة", "غَسَّالَة", "أحذية", "إيفون", "آلة", "ٱلكتاب", "مدرسة", "مكتبة", "عجّانة", "قلاية هوائية",
    "ال", "الة", "المكنسة", "😀", "★", "—", "–", "…", "«»", "(promo)", "[neuf]", "n°5", "AT&T", "A/B", "tabs\tici",
    "bus", "tennis", "pas", "gaz", "prix", "voix", "Bois", "Tapis", "Fours", "choux", "x", "s", "ss", "ab", "abc", "abcd",
  ];
  const titres: string[] = [];
  let g = 7;
  const suivant = (n: number): number => {
    g = (g * 1103515245 + 12345) % 2147483648;
    return g % n;
  };
  for (let i = 0; i < 260; i++) {
    const n = 1 + suivant(5);
    const morceaux: string[] = [];
    for (let j = 0; j < n; j++) morceaux.push(mots[suivant(mots.length)]!);
    titres.push(morceaux.join(suivant(4) === 0 ? "-" : " "));
  }
  titres.push("", " ", "   ", "A", "É", "ا", "Œ", "ŒUVRE", "TOUT-EN-UN", "Lave\u00a0linge", "Wi‑Fi 6", "l'ordinateur", "d'été", "Ça va?");
  return titres;
}

main()
  .then(async () => {
    console.log(`\n${pass} ok, ${fail} échec(s)`);
    await closePool();
    process.exit(fail === 0 ? 0 : 1);
  })
  .catch(async (err) => {
    console.error(err);
    await closePool().catch(() => undefined);
    process.exit(1);
  });
