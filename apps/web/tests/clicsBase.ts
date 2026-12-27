/**
 * Clics vers les enseignes et affichages (CLICS-1, amendement 70) — essais contre un Postgres jetable (CI, job integration) :
 * routes réelles, copie de l'offre, exclusions, protection, export, aucune adresse IP ni aucun compte en base ou dans les journaux.
 * La migration serveur 0005 est appliquée ici si elle manque (la base d'essai n'a que packages/db/migrations).
 * Usage : DATABASE_URL=… tsx tests/clicsBase.ts   (migrations appliquées)
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { closePool, query } from "@fidwastafid/db";
import { compter, LIMITES, reserver } from "../../../packages/auth/src/local/limites.js";
import { RATE_LIMITS } from "../src/app/api/v1/_lib/rateLimit.js";
import { exporterCsv, lireParametres, type VueExport } from "../src/app/api/v1/_lib/export.js";
import { clicRepete, debitDepasse, estRobot, FILE_MAX, LIMITE_PAR_MINUTE, memoireMesures, paysDeLaRequete, rechercheGardee } from "../src/app/api/v1/_lib/mesures.js";
import { POST as postAffichages } from "../src/app/api/v1/mesures/affichages/route.js";
import { POST as postClics } from "../src/app/api/v1/mesures/clics/route.js";

let ok = 0;
let ko = 0;
function check(libelle: string, condition: boolean, detail?: unknown) {
  if (condition) ok++;
  else ko++;
  console.log(`${condition ? "  ok  -" : "FAIL  -"} ${libelle}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
}
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) throw new Error("Base de test locale exigée (DATABASE_URL sur localhost)");

// Tout ce que le site écrit dans ses journaux pendant l'essai.
const journal: string[] = [];
for (const m of ["error", "warn", "info"] as const) console[m] = (...a: unknown[]) => void journal.push(a.map(String).join(" "));

const [present] = await query<{ t: string | null }>("select to_regclass('public.clics')::text as t");
if (!present?.t) {
  await query(`begin; ${readFileSync(new URL("../../../packages/db/migrations-serveur/0005_clics_enseignes.sql", import.meta.url), "utf8")}; commit;`);
}

const [purge] = await query<{ t: string | null }>("select to_regprocedure('public.purger_rate_limits()')::text as t");
if (!purge?.t) await query(readFileSync(new URL("../../../packages/db/migrations-serveur/0006_purge_rate_limits.sql", import.meta.url), "utf8"));

const IP = "203.0.113.77";
const TEL = "Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const [OFFRE, SANS_PRODUIT, SUPPRIMEE, ATTENTE] = ["cakcakcak2", "cakcakcak3", "cakcakcak4", "cakcakcak5"] as const;
const OFFRES = [OFFRE, SANS_PRODUIT, SUPPRIMEE, ATTENTE];
type Ligne = Record<string, unknown>;

async function vider() {
  await query("delete from clics where offre = any($1)", [OFFRES]);
  await query("delete from clics_jour where offre = any($1)", [OFFRES]);
}
async function nettoyer() {
  await vider();
  await query("delete from deals where public_id = any($1)", [OFFRES]);
  await query("delete from produits where lien_canonique = 'https://essai-clics.test/p1'");
  await query("delete from enseignes where slug = 'essai-clics'");
}
await nettoyer();
await query("insert into enseignes (slug, nom) values ('essai-clics', 'Enseigne Clics')");
await query(
  `insert into produits (enseigne_id, lien_canonique, titre, marque, ean, sku, categorie_origine)
   select id, 'https://essai-clics.test/p1', 'Air fryer 5L', 'Moulinex', '3045380012345', 'EZ501', 'Friteuses' from enseignes where slug = 'essai-clics'`
);
await query(
  `insert into releves_prix (produit_id, jour, prix, source_releve)
   select p.id, public.jour_maroc() - g * 5, 899 + g * 10, 'scraping' from produits p, generate_series(0, 4) g where p.lien_canonique = 'https://essai-clics.test/p1'`
);
await query(
  `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score, produit_id, rayon, date_fin, created_at, supprime_le)
   select v.id, 'Air fryer Moulinex 5L', e.id, 'Électroménager', 'en_ligne', 899, 1499, 'https://www.essai-clics.test/p1?x=1', v.statut, 12,
          case when v.id = $1 then (select id from produits where lien_canonique = 'https://essai-clics.test/p1') end, 'Cuisine',
          public.jour_maroc() + 4, now() - interval '3 days', case when v.id = $3 then now() end
     from enseignes e, (values ($1, 'publie'), ($2, 'expire'), ($3, 'publie'), ($4, 'en_attente')) as v(id, statut)
    where e.slug = 'essai-clics'`,
  OFFRES
);

const ENTETES = {
  host: "fidwastafid.com",
  origin: "https://fidwastafid.com",
  "sec-fetch-site": "same-origin",
  "content-type": "application/json",
  "user-agent": TEL,
  "x-forwarded-for": IP,
  "cf-connecting-ip": IP,
  "cf-ipcountry": "MA",
};
const requete = (chemin: string, corps: unknown, entetes: Record<string, string | undefined> = {}) => {
  const h = Object.fromEntries(Object.entries({ ...ENTETES, ...entetes }).filter((e): e is [string, string] => e[1] !== undefined));
  return new Request(`https://fidwastafid.com/api/v1/mesures/${chemin}`, { method: "POST", headers: h, body: typeof corps === "string" ? corps : JSON.stringify(corps) });
};
const CLIC = { offre: OFFRE, page: "accueil", bouton: "carte", rang: 3, langue: "fr", appareil: "mobile" };
async function cliquer(corps: unknown, entetes: Record<string, string | undefined> = {}, garderMemoire = false) {
  if (!garderMemoire) memoireMesures.vider();
  return (await postClics(requete("clics", corps, entetes))).status;
}
const lignes = () => query<Ligne>("select * from clics where offre = any($1) order by id", [OFFRES]);

console.log("\nun clic : copie complète, relue dans la base");
{
  const statut = await cliquer({
    ...CLIC,
    filtres: { ville: "Rabat", type: "en_ligne", categorie: "electromenager" },
    tri: "recent",
    recherche: "  AIR Fryer, 5L ",
    provenance: "google.com",
    utm: { source: "facebook", medium: "post", campaign: "soldes_2027" },
  });
  const [l] = await lignes();
  check("204, une ligne", statut === 204 && (await lignes()).length === 1, statut);
  const attendu: Ligne = {
    page: "accueil", bouton: "carte", rang: 3, langue: "fr", appareil: "mobile", pays: "MA", filtre_categorie: "Électroménager",
    filtre_ville: "Rabat", filtre_type: "en_ligne", filtre_page: null, tri: "recent", recherche: "air fryer 5l", provenance: "google.com",
    utm_source: "facebook", utm_medium: "post", utm_campaign: "soldes_2027", offre: OFFRE, titre: "Air fryer Moulinex 5L", marque: "Moulinex",
    ean: "3045380012345", sku: "EZ501", categorie: "Électroménager", categorie_origine: "Friteuses", enseigne: "essai-clics",
    enseigne_nom: "Enseigne Clics", source: "essai-clics.test", origine: "collecte", prix: "899.00", prix_barre: "1499.00", remise_pct: "40.0",
    prix_plus_bas: true, age_jours: 3, score: 12, evenement: null,
  };
  const ecarts = Object.entries(attendu).filter(([k, v]) => l?.[k] !== v).map(([k, v]) => [k, v, l?.[k]]);
  check("champs de la copie", ecarts.length === 0, ecarts);
  const maintenant = new Date();
  check("heure du Maroc arrondie à l'heure, jour de la semaine", l?.heure === maintenant.getUTCHours() && l?.jour_semaine === (maintenant.getUTCDay() || 7), [l?.heure, l?.jour_semaine]);
  console.log(`  exemple : ${JSON.stringify(l)}`);
}

console.log("\nl'offre change ou disparaît après le clic : la ligne ne bouge pas");
{
  const avant = JSON.stringify(await lignes());
  await query("update deals set prix_promo = 700, statut = 'expire' where public_id = $1", [OFFRE]);
  check("prix changé, offre expirée", JSON.stringify(await lignes()) === avant);
  await query("begin; delete from deals where public_id = '" + OFFRE + "'; delete from produits where lien_canonique = 'https://essai-clics.test/p1'; rollback;");
  const [cles] = await query<{ n: number }>("select count(*)::int as n from pg_constraint where conrelid in ('public.clics'::regclass, 'public.clics_jour'::regclass) and contype = 'f'");
  check("aucune clé étrangère : la suppression ne peut rien effacer", cles?.n === 0);
  await query("update deals set supprime_le = now() where public_id = $1", [OFFRE]);
  check("offre supprimée : ligne gardée", JSON.stringify(await lignes()) === avant);
  await query("update deals set supprime_le = null, prix_promo = 899, statut = 'publie' where public_id = $1", [OFFRE]);
}

console.log("\nexclusions");
{
  await vider();
  check("offre expirée : clic compté, produit vide", (await cliquer({ ...CLIC, offre: SANS_PRODUIT })) === 204 && (await lignes())[0]?.produit_id === null && (await lignes())[0]?.categorie_origine === "Cuisine");
  await vider();
  await cliquer({ ...CLIC, offre: SUPPRIMEE });
  await cliquer({ ...CLIC, offre: ATTENTE });
  await cliquer({ ...CLIC, offre: "zzzzzzzzzz" });
  check("offre supprimée, en attente ou inconnue : aucune ligne", (await lignes()).length === 0);
  for (const ua of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "WhatsApp/2.23.20.0", "facebookexternalhit/1.1", "FidwastafidBot/1.0", "curl/8.9", undefined]) {
    await cliquer(CLIC, { "user-agent": ua });
  }
  check("robots déclarés, ou sans navigateur annoncé : aucune ligne", (await lignes()).length === 0);
  check("téléphone de marque Cubot : pas un robot", !estRobot("Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 50) Chrome/143.0 Mobile Safari/537.36") && !estRobot(TEL));
  await cliquer(CLIC, { "sec-purpose": "prefetch;prerender" });
  check("préchargement : aucune ligne", (await lignes()).length === 0);
  memoireMesures.vider();
  await cliquer(CLIC, {}, true);
  await cliquer(CLIC, {}, true);
  check("double clic : une ligne", (await lignes()).length === 1);
  await cliquer({ ...CLIC, page: "fiche", bouton: "fiche_principal" }, {}, true);
  await cliquer(CLIC, { "x-forwarded-for": "203.0.113.78" }, true);
  check("autre page, autre visiteur : comptés", (await lignes()).length === 3);
  const r = requete("clics", CLIC);
  memoireMesures.vider();
  check("10 secondes, pas une de plus", !clicRepete(CLIC as never, r, 1000) && clicRepete(CLIC as never, r, 10_999) && !clicRepete(CLIC as never, r, 11_001));
}

console.log("\nprotection");
{
  await vider();
  check("autre site : 403", (await cliquer(CLIC, { origin: "https://pirate.test", "sec-fetch-site": "cross-site" })) === 403);
  check("autre site sans Sec-Fetch-Site : 403", (await cliquer(CLIC, { origin: "https://pirate.test", "sec-fetch-site": undefined })) === 403);
  check("sans Origin : 403", (await cliquer(CLIC, { origin: undefined })) === 403);
  check("champ inconnu (prix envoyé par le navigateur) : 400", (await cliquer({ ...CLIC, prix: 1 })) === 400);
  check("bouton inconnu : 400", (await cliquer({ ...CLIC, bouton: "x" })) === 400);
  check("pas du JSON, texte brut : 400", (await cliquer("{", {})) === 400 && (await cliquer(CLIC, { "content-type": "text/plain" })) === 400);
  check("trop long : 400", (await cliquer(JSON.stringify(CLIC) + " ".repeat(5000))) === 400);
  check("aucune ligne", (await lignes()).length === 0);
  memoireMesures.vider();
  const statuts: number[] = [];
  for (let i = 0; i < LIMITE_PAR_MINUTE.clics + 5; i++) statuts.push(await cliquer({ ...CLIC, offre: "zzzzzzzzzz" }, {}, true));
  check("rafale : 429 au-delà de la limite", statuts.slice(0, LIMITE_PAR_MINUTE.clics).every((s) => s === 204) && statuts.slice(LIMITE_PAR_MINUTE.clics).every((s) => s === 429));
  const [rl] = await query<{ n: number }>("select count(*)::int as n from rate_limits where cle like '%203.0.113%'");
  check("limite en mémoire seulement : rien dans rate_limits", rl?.n === 0);
  memoireMesures.vider();
  const r = requete("clics", CLIC);
  for (let i = 0; i <= LIMITE_PAR_MINUTE.clics; i++) debitDepasse("clics", r, 1000);
  check("limite levée après une minute", debitDepasse("clics", r, 60_000) && !debitDepasse("clics", r, 61_001));
}

console.log("\npays, recherche, campagne");
{
  const pays = (v?: string) => paysDeLaRequete(requete("clics", CLIC, { "cf-ipcountry": v }));
  check("pays : en-tête de Cloudflare seulement ; absent, inconnu ou Tor : vide", pays("fr") === "FR" && pays() === null && pays("XX") === null && pays("T1") === null && pays("<b>") === null);
  const refusees = ["kamel@exemple.ma", "moi (at) x@y", "https://jumia.ma/x", "www.site.test", "monjouet.ma", "123456", "tel 0612345678", "06 12 34 56 78", "+212 6-12-34-56-78", "٠٦١٢٣٤٥٦٧٨", "０６１２３４"];
  check("recherche avec e-mail, adresse web ou numéro : non gardée", refusees.every((q) => rechercheGardee(q) === null), refusees.filter((q) => rechercheGardee(q) !== null));
  check("recherche ordinaire : normalisée", rechercheGardee("Télés 55 pouces 4K") === "tele 55 pouce 4k" && rechercheGardee("iphone 15 128") === "iphone 15 128" && rechercheGardee("المقلاة") === "مقلاه", [rechercheGardee("Télés 55 pouces 4K"), rechercheGardee("المقلاة")]);
  check("recherche : 80 caractères au plus", rechercheGardee("casserole ".repeat(20))!.length <= 80);
  await vider();
  await cliquer({ ...CLIC, recherche: "06 12 34 56 78", utm: { source: "a@b.ma", campaign: "=1+1" }, filtres: { ville: "Paris" }, provenance: "com.google.android.gm" });
  const [l] = await lignes();
  check("valeurs refusées : vides, clic gardé", l?.recherche === null && l?.utm_source === null && l?.utm_campaign === null && l?.filtre_ville === null && l?.provenance === "com.google.android.gm", l);
}

console.log("\naffichages : totaux par jour, offre et type de page");
{
  await vider();
  memoireMesures.vider();
  const envoyer = async (vues: unknown[], h = {}) => (await postAffichages(requete("affichages", { vues }, h))).status;
  const v = (page: string, offre: string) => ({ page, offre });
  await envoyer([v("accueil", OFFRE), v("accueil", OFFRE), v("fiche", OFFRE), v("accueil", SUPPRIMEE), v("accueil", "zzzzzzzzzz")]);
  await envoyer([v("accueil", OFFRE), v("accueil", SANS_PRODUIT)]);
  await envoyer([v("accueil", OFFRE)], { "user-agent": "bingbot/2.0" });
  const t = await query<Ligne>("select page, offre, affichages, clics, enseigne from clics_jour where offre = any($1) order by offre, page", [OFFRES]);
  check("deux envois : 2 et 1, offres absentes ignorées, robot écarté", JSON.stringify(t.map((x) => [x.offre, x.page, x.affichages])) === JSON.stringify([[OFFRE, "accueil", 2], [OFFRE, "fiche", 1], [SANS_PRODUIT, "accueil", 1]]), t);
  check("plus de 50, ou vide : 400", (await envoyer(Array(51).fill(v("accueil", OFFRE)))) === 400 && (await envoyer([])) === 400);
  memoireMesures.vider();
  const lots = await Promise.all(Array.from({ length: 20 }, (_, i) => envoyer(i % 2 ? [v("prix", OFFRE), v("prix", SANS_PRODUIT)] : [v("prix", SANS_PRODUIT), v("prix", OFFRE)])));
  const [p] = await query<Ligne>("select sum(affichages)::int as n from clics_jour where offre = any($1) and page = 'prix'", [OFFRES]);
  check("20 envois simultanés : aucun perdu, aucun blocage", lots.every((s) => s === 204) && p?.n === 40, [lots, p]);
}

console.log("\ntotaux verrouillés : les pages gardent leur connexion");
{
  memoireMesures.vider();
  const verrou = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await verrou.connect();
  await verrou.query("begin; lock table clics_jour in exclusive mode");
  const envois = Promise.all(
    Array.from({ length: FILE_MAX + 10 }, async () => (await postAffichages(requete("affichages", { vues: [{ page: "autre", offre: OFFRE }] }))).status)
  );
  await new Promise((r) => setTimeout(r, 200));
  const debut = Date.now();
  for (let i = 0; i < 5; i++) await query("select count(*) from deals");
  const duree = Date.now() - debut;
  check("cinq lectures du site pendant le verrou : sans attente", duree < 500, duree);
  await new Promise((r) => setTimeout(r, 1200));
  await verrou.query("rollback");
  const s = await envois;
  check("envois en trop refusés aussitôt, attente bornée à une seconde", s.filter((x) => x === 503).length >= 11 && s.filter((x) => x === 204).length >= FILE_MAX - 3, s);
  await verrou.end();
  check("une seule ligne de journal pour toutes ces pertes", journal.length === 1 && /^\[mesures\] affichages non enregistrés : (FILE_PLEINE|55P03)$/.test(journal[0]!), journal);
  journal.length = 0;
}

console.log("\nexport : trois vues, dates et enseigne, formules");
{
  await vider();
  await query("update deals set titre = '=HYPERLINK(\"http://x\")' where public_id = $1", [SANS_PRODUIT]);
  await postAffichages(requete("affichages", { vues: [{ page: "accueil", offre: OFFRE }, { page: "accueil", offre: SANS_PRODUIT }] }));
  await cliquer({ ...CLIC, provenance: "google.com" });
  await cliquer({ ...CLIC, provenance: "google.com" });
  await cliquer({ ...CLIC, offre: SANS_PRODUIT });
  const admin = "00000000-0000-4000-8000-0000000000c1";
  await query("insert into users (id, public_id, pseudo) values ($1, 'cakcakcakc', 'Essai clics') on conflict (id) do nothing", [admin]);
  const exporter = async (parametres: string) => {
    const p = lireParametres(new URL(`https://x.test/api/v1/admin/export?${parametres}`));
    if ("erreur" in p) return { statut: p.erreur.status, lignes: [] as string[] };
    const r = await exporterCsv({ vue: p.vue as VueExport, filtres: p.filtres, adminId: admin });
    return { statut: r.status, lignes: (await r.text()).split("\r\n").filter(Boolean) };
  };
  const detail = await exporter("vue=clics&enseigne=essai-clics");
  check("clics : 3 lignes, formule désarmée", detail.lignes.length === 4 && detail.lignes.some((l) => l.includes(`"'=HYPERLINK(""http://x"")"`)), detail);
  const produits = await exporter("vue=clics_produits&enseigne=essai-clics");
  check("produits : clics, affichages, taux", produits.lignes.some((l) => l.includes("Air fryer Moulinex 5L;Électroménager;1;1;2;200,00;")), produits);
  const prov = await exporter("vue=clics_provenances&enseigne=essai-clics");
  check("provenances : part des clics", prov.lignes[1]?.startsWith("google.com;;;;2;66,7;1;1;") === true && prov.lignes[2]?.startsWith("directe;;;;1;33,3;") === true, prov);
  check("dates : hier, rien ; aujourd'hui, tout", (await exporter("vue=clics&enseigne=essai-clics&au=2020-01-01")).lignes.length === 1 && (await exporter("vue=clics&enseigne=essai-clics&du=2026-01-01")).lignes.length === 4);
  check("date invalide, filtre non prévu : 400", (await exporter("vue=clics&du=hier")).statut === 400 && (await exporter("vue=clics&marque=x")).statut === 400 && (await exporter("vue=produits&du=2026-01-01")).statut === 400);
  const [trace] = await query<{ n: number }>("select count(*)::int as n from journal_audit where admin_id = $1 and action = 'exporter_donnees' and cible_id like 'clics%'", [admin]);
  check("chaque export est tracé", trace?.n === 5, trace);
  await query("delete from journal_audit where admin_id = $1", [admin]);
  await query("delete from users where id = $1", [admin]);
}

console.log("\nni adresse IP, ni compte, ni journal");
{
  const tout = JSON.stringify([await query("select * from clics"), await query("select * from clics_jour")]);
  check("aucune adresse IP ni navigateur en base", !tout.includes("203.0.113") && !tout.includes("Mozilla"));
  const colonnes = (await query<{ c: string }>("select column_name as c from information_schema.columns where table_schema = 'public' and table_name in ('clics', 'clics_jour')")).map((x) => x.c);
  check("aucune colonne pour une adresse, un compte ou un visiteur", !colonnes.some((c) => /^ip|adresse|user|membre|compte|visiteur|session|empreinte/.test(c)), colonnes);
  await query("alter table clics rename to clics_absente");
  const statut = await cliquer(CLIC);
  await cliquer({ ...CLIC, page: "autre" }, {}, true);
  await query("alter table clics_absente rename to clics");
  check("base en erreur : 503, une seule ligne de journal, avec le code seulement", statut === 503 && journal.length === 1 && journal[0] === "[mesures] clics non enregistrés : 42P01", journal);
  check("journaux sans adresse IP", !journal.join("\n").includes("203.0.113"));
}

console.log("\nlimites de débit après la purge quotidienne (0006)");
{
  const secondes = [...Object.values(LIMITES).map((l) => l.secondes), ...Object.values(RATE_LIMITS).map((l) => l.windowSeconds)];
  check("aucune limite du site ne dure plus de 24 heures", Math.max(...secondes) === 24 * 60 * 60, secondes);
  await query("delete from rate_limits where cle like 'essai-purge%'");
  for (let i = 0; i < LIMITES.courrielJour.max; i++) await compter("essai-purge:jour", LIMITES.courrielJour);
  for (let i = 0; i < LIMITES.connexion.max; i++) await compter("essai-purge:connexion", LIMITES.connexion);
  await query("update rate_limits set fenetre_debut = now() - interval '23 hours' where cle = 'essai-purge:jour'");
  await query("insert into rate_limits (cle, compte, fenetre_debut) values ('essai-purge:vieille', 9, now() - interval '25 hours')");
  const [n] = await query<{ n: number }>("select public.purger_rate_limits()::int as n");
  const restent = (await query<{ cle: string }>("select cle from rate_limits where cle like 'essai-purge%' order by cle")).map((x) => x.cle);
  check("ligne de 25 heures supprimée, récentes gardées", n!.n >= 1 && restent.join() === "essai-purge:connexion,essai-purge:jour", [n, restent]);
  check(
    "limites toujours atteintes : e-mails du jour ouverts depuis 23 heures, connexion",
    (await reserver("essai-purge:jour", LIMITES.courrielJour)) === null && (await reserver("essai-purge:connexion", LIMITES.connexion)) === null
  );
  await query("delete from rate_limits where cle like 'essai-purge%'");
}

await nettoyer();
await closePool();
console.log(`\n${ok} ok, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
