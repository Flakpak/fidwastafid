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

async function fabriquer(query: Query, n: number): Promise<void> {
  const deja = await query<{ n: string }>(
    "select count(*) as n from deals d join enseignes e on e.id = d.enseigne_id where e.slug like 'mesure-ens-%'"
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
       select p, t, e::bigint, c, 'physique', 10, 'publie', 0
       from unnest($1::text[], $2::text[], $3::text[], $4::text[]) as x(p, t, e, c)`,
      [ids, titres, e, c]
    );
  }
  const r = await query<{ n: string }>("select count(*) as n from deals where statut = 'publie'");
  console.log(`offres publiées : ${r[0]!.n}`);
}

function stats(ms: number[]): string {
  const s = [...ms].sort((a, b) => a - b);
  return `médiane ${s[Math.floor((s.length - 1) / 2)]!.toFixed(0)} ms, 95e centile ${s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]!.toFixed(0)} ms`;
}

async function mesurer(): Promise<void> {
  const { GET: getListe } = await import("../src/app/api/v1/deals/route.js");
  const { GET: getCompte } = await import("../src/app/api/v1/deals/compte/route.js");
  for (const q of ["tv", "machine", "samsung tv", "réfrig", "aspirrateur", "zzzzzz"]) {
    const liste: number[] = [];
    const total: number[] = [];
    await getListe(new Request(`http://localhost/api/v1/deals?q=${encodeURIComponent(q)}`));
    for (let i = 0; i < 20; i++) {
      let t = performance.now();
      await getListe(new Request(`http://localhost/api/v1/deals?q=${encodeURIComponent(q)}`));
      liste.push(performance.now() - t);
      t = performance.now();
      await getCompte(new Request(`http://localhost/api/v1/deals/compte?q=${encodeURIComponent(q)}`));
      total.push(performance.now() - t);
    }
    const n = ((await (await getCompte(new Request(`http://localhost/api/v1/deals/compte?q=${encodeURIComponent(q)}`))).json()) as { total: number }).total;
    console.log(`« ${q} » (${n} offres) — liste : ${stats(liste)} ; total : ${stats(total)}`);
  }
}

async function plan(query: Query, q: string): Promise<void> {
  const { resoudreRecherche } = await import("../src/lib/recherche/resolution.js");
  const { conditionRecherche, JOINTURE_RECHERCHE } = await import("../src/lib/recherche/sql.js");
  const r = await resoudreRecherche(q);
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
    else if (action === "--mesurer") await mesurer();
    else if (action === "--plan") await plan(db.query as Query, parametre ?? "tv");
    else console.log("usage : <adresse> --fabriquer N | --mesurer | --plan MOT");
  } finally {
    await db.closePool();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
