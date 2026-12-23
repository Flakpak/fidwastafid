/**
 * Mesure des temps de la recherche (RECH-1) sur une base JETABLE.
 *
 * L'adresse de la base est donnée EXPLICITEMENT (premier argument) : le
 * script ne lit ni DATABASE_URL ni un fichier .env. Il refuse de démarrer,
 * avant toute connexion, si l'adresse n'est pas exactement localhost ou
 * 127.0.0.1 avec le port 55777.
 *
 *   tsx scripts/mesurer-recherche.ts <adresse> --fabriquer 20000
 *   tsx scripts/mesurer-recherche.ts <adresse> --mesurer
 *   tsx scripts/mesurer-recherche.ts <adresse> --plan tv
 *
 * Le script n'efface rien : pour repartir de zéro, on recrée le conteneur
 * jetable.
 */

const PORT_AUTORISE = "55777";

function verifierAdresse(adresse: string | undefined): string {
  if (!adresse) throw new Error("Adresse de la base manquante (premier argument).");
  let u: URL;
  try {
    u = new URL(adresse);
  } catch {
    throw new Error("Adresse de la base illisible : refus.");
  }
  const hoteOk = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (!hoteOk || u.port !== PORT_AUTORISE) {
    throw new Error(`Refus : seule une base locale (localhost ou 127.0.0.1, port ${PORT_AUTORISE}) est acceptée. Reçu : ${u.hostname}:${u.port || "(port par défaut)"}.`);
  }
  return adresse;
}

const MOTS = [
  "Samsung", "LG", "Beko", "Bosch", "Tefal", "Philips", "Xiaomi", "Nike", "Adidas", "Ikea", "Dyson", "Moulinex",
  "Réfrigérateur", "Congélateur", "Aspirateur", "Friteuse", "Canapé", "Matelas", "Parfum", "Crème", "Shampooing",
  "Chaussures", "Baskets", "Pantalon", "Robe", "Jeans", "Sac à main", "Montre", "Casque", "Enceinte", "Chargeur",
  "Perceuse", "Tondeuse", "Poussette", "Couches", "Jouet", "Puzzle", "Cartable", "Stylo", "Cahier", "Chocolat",
  "Huile d'olive", "Café", "Thé", "Lait", "Riz", "Pâtes", "Savon", "Lessive", "Tapis", "Rideau", "Lampe", "Table",
  "Chaise", "Bureau", "Étagère", "Ventilateur", "Climatiseur", "Chauffage", "Bouilloire", "Mixeur", "Blender",
  "Smartphone", "Tablette", "Ordinateur", "Imprimante", "Routeur", "Console", "Manette", "TV", "Téléviseur 55 pouces",
  "Machine à laver", "Lave-linge", "Machine à café", "Four encastrable", "Micro-ondes", "Plaque", "Hotte", "Robot",
  "4K", "8kg", "500ml", "x2", "Pack", "Promo", "Neuf", "Noir", "Blanc", "Rouge", "Grand modèle", "غسالة", "تلفاز", "ثلاجة",
];

type Query = <T>(texte: string, valeurs?: unknown[]) => Promise<T[]>;

async function fabriquer(query: Query, n: number, statut = "publie"): Promise<void> {
  const deja = await query<{ n: string }>(
    "select count(*) as n from deals d join enseignes e on e.id = d.enseigne_id where e.slug like 'mesure-ens-%' and d.statut = $1",
    [statut]
  );
  const { generatePublicId } = await import("@fidwastafid/schemas");
  if (Number(deja[0]?.n ?? 0) > 0) {
    throw new Error("Des offres d'essai existent déjà : recréer le conteneur jetable avant de refabriquer.");
  }
  const ens: string[] = [];
  for (let i = 0; i < 60; i++) {
    const slug = `mesure-ens-${i}`;
    await query("insert into enseignes (slug, nom) values ($1, $2) on conflict (slug) do nothing", [slug, `Enseigne Mesure ${i} ${MOTS[i % MOTS.length]}`]);
    const r = await query<{ id: string }>("select id from enseignes where slug = $1", [slug]);
    ens.push(r[0]!.id);
  }
  let g = 12345;
  const alea = (m: number): number => {
    g = (g * 1103515245 + 12345) % 2147483648;
    return g % m;
  };
  const cats = ["Alimentaire", "Électroménager", "High-Tech", "Mode", "Maison", "Beauté", "Sport", "Autre"];
  const lot = 1000;
  for (let debut = 0; debut < n; debut += lot) {
    const ids: string[] = [];
    const titres: string[] = [];
    const e: string[] = [];
    const c: string[] = [];
    for (let i = debut; i < Math.min(n, debut + lot); i++) {
      const k = 2 + alea(4);
      const t: string[] = [];
      for (let j = 0; j < k; j++) t.push(MOTS[alea(MOTS.length)]!);
      ids.push(generatePublicId());
      titres.push(t.join(" "));
      e.push(ens[alea(ens.length)]!);
      c.push(cats[alea(cats.length)]!);
    }
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       select p, t, e::bigint, c, 'physique', 10, $5, 0
       from unnest($1::text[], $2::text[], $3::text[], $4::text[]) as x(p, t, e, c)`,
      [ids, titres, e, c, statut]
    );
  }
  const r = await query<{ n: string }>("select count(*) as n from deals where statut = $1", [statut]);
  console.log(`offres au statut ${statut} : ${r[0]!.n}`);
}

function stats(ms: number[]): string {
  const s = [...ms].sort((a, b) => a - b);
  return `médiane ${s[Math.floor((s.length - 1) / 2)]!.toFixed(0)} ms, 95e centile ${s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]!.toFixed(0)} ms`;
}

const Mo = (octets: number): string => `${(octets / 1048576).toFixed(0)} Mo`;

/** Chargement et relecture du corpus en mémoire, et mémoire du processus avant / après. */
async function mesurerCorpus(): Promise<void> {
  const { corpusCourant, oublierCorpus, perimerCorpus } = await import("../src/lib/recherche/corpus.js");
  oublierCorpus();
  const gc = (globalThis as { gc?: () => void }).gc;
  gc?.();
  const avant = process.memoryUsage();
  let t = performance.now();
  const corpus = await corpusCourant();
  const premier = performance.now() - t;
  gc?.();
  const apres = process.memoryUsage();
  console.log(`premier chargement : ${premier.toFixed(0)} ms (${corpus.n} offres, ${corpus.mots.size} mots distincts)`);
  const relectures: number[] = [];
  for (let i = 0; i < 5; i++) {
    perimerCorpus();
    t = performance.now();
    await corpusCourant();
    relectures.push(performance.now() - t);
  }
  console.log(`relecture (titres inchangés) : ${stats(relectures)}`);
  console.log(
    `mémoire du processus — avant : tas ${Mo(avant.heapUsed)}, RSS ${Mo(avant.rss)} ; après : tas ${Mo(apres.heapUsed)}, RSS ${Mo(apres.rss)} ` +
      `(différence tas ${Mo(apres.heapUsed - avant.heapUsed)}${gc ? "" : ", sans gc forcé"})`
  );
}

/** Niveau c : 8 mots tapés contre 40 000 mots de vocabulaire. */
async function mesurerNiveauC(): Promise<void> {
  const { candidats, vocabulaireDepuis } = await import("../src/lib/recherche/plan.js");
  const lettres = "abcdefghijklmnopqrstuvwxyz";
  const gros = new Map<string, number>();
  let g = 7;
  const alea = (m: number): number => {
    g = (Math.imul(g, 1103515245) + 12345) >>> 0;
    return (g >>> 8) % m;
  };
  while (gros.size < 40_000) {
    let mot = "";
    for (let i = 0, n = 5 + alea(8); i < n; i++) mot += lettres[alea(26)];
    gros.set(mot, 1);
  }
  const vocab = vocabulaireDepuis(gros);
  const huit = ["aspirrateur", "refrigirateur", "samsunk", "machinne", "lavelinge", "zzzzzzz", "xqxqxqxq", "abcdefghij"];
  const mesures: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t = performance.now();
    for (const m of huit) candidats(m, vocab);
    mesures.push(performance.now() - t);
  }
  console.log(`niveau c : 8 mots tapés, 40 000 mots de vocabulaire — ${stats(mesures)}`);
}

async function mesurer(suffixe = ""): Promise<void> {
  const { GET: getListe } = await import("../src/app/api/v1/deals/route.js");
  const { GET: getCompte } = await import("../src/app/api/v1/deals/compte/route.js");
  const extra = suffixe === "" ? "" : `&${suffixe}`;
  // une adresse d'essai différente par requête : on mesure la recherche, pas sa limite par adresse
  let adresse = 0;
  const requete = (url: string): Request => new Request(url, { headers: { "x-forwarded-for": `essai-${process.pid}-${adresse++}` } });
  for (const q of ["tv", "machine", "samsung tv", "réfrig", "aspirrateur", "zzzzzz"]) {
    const liste: number[] = [];
    const total: number[] = [];
    const e = encodeURIComponent(q);
    await getListe(requete(`http://localhost/api/v1/deals?q=${e}${extra}`));
    for (let i = 0; i < 20; i++) {
      let t = performance.now();
      await getListe(requete(`http://localhost/api/v1/deals?q=${e}${extra}`));
      liste.push(performance.now() - t);
      t = performance.now();
      await getCompte(requete(`http://localhost/api/v1/deals/compte?q=${e}${extra}`));
      total.push(performance.now() - t);
    }
    const n = ((await (await getCompte(requete(`http://localhost/api/v1/deals/compte?q=${e}${extra}`))).json()) as { total: number }).total;
    console.log(`« ${q} » (${n} offres) — liste : ${stats(liste)} ; total : ${stats(total)}`);
  }
}

async function plan(query: Query, q: string): Promise<void> {
  const { resoudreRecherche } = await import("../src/lib/recherche/resolution.js");
  const { conditionRecherche, JOINTURE_RECHERCHE } = await import("../src/lib/recherche/sql.js");
  // Statut « expire » : plans comparés en SQL (le chemin de RECH-1), pour lire son plan d'exécution.
  const r = await resoudreRecherche(q, undefined, "expire");
  if (!r) return;
  const values: unknown[] = [];
  const cond = conditionRecherche(r, (v) => {
    values.push(v);
    return `$${values.length}`;
  });
  const lignes = await query<Record<string, string>>(
    `explain (analyze, buffers) select d.public_id from deals d left join enseignes e on e.id = d.enseigne_id ${JOINTURE_RECHERCHE}
     where d.statut = 'publie' and d.supprime_le is null and ${cond}`,
    values
  );
  console.log(`niveau ${r.niveau}`);
  for (const l of lignes) console.log(Object.values(l)[0]);
}

async function main(): Promise<void> {
  const [adresse, action, parametre] = process.argv.slice(2);
  // Vérifié AVANT toute connexion (et avant d'importer le module de base).
  const verifiee = verifierAdresse(adresse);
  process.env["DATABASE_URL"] = verifiee;
  const db = await import("@fidwastafid/db");
  try {
    if (action === "--fabriquer") await fabriquer(db.query as Query, Number(parametre ?? 20000));
    else if (action === "--fabriquer-expirees") await fabriquer(db.query as Query, Number(parametre ?? 20000), "expire");
    else if (action === "--corpus") await mesurerCorpus();
    else if (action === "--niveau-c") await mesurerNiveauC();
    else if (action === "--mesurer") await mesurer();
    else if (action === "--mesurer-expirees") await mesurer("statut=expire");
    else if (action === "--plan") await plan(db.query as Query, parametre ?? "tv");
    else console.log("usage : <adresse> --fabriquer N | --fabriquer-expirees N | --corpus | --niveau-c | --mesurer | --mesurer-expirees | --plan MOT");
  } finally {
    await db.closePool();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
