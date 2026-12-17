/**
 * API d'ingestion (DATA-3a, amendement 57) — essais contre un Postgres jetable (CI, job integration).
 * Parcours par de vraies requêtes HTTP signées : sécurité, dépôt asynchrone, rejeu, images et descriptions
 * (stockage simulé en mémoire : aucun appel réel), coupure puis reprise, interrupteur.
 * Usage : DATABASE_URL=… tsx tests/ingestion.ts   (migrations appliquées)
 */
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { creerClientIngestion, empreinteJeton, signer, sha256Hex } from "@fidwastafid/ingestion";
import { closePool, getPool } from "@fidwastafid/db";
import { fermerPoolIngestion } from "../src/app/api/v1/_lib/ingestion/config.js";
import { attendreFile } from "../src/app/api/v1/_lib/ingestion/depots.js";
import { demarrerServeur } from "./ingestionServeur.js";
import { installerStockageSimule } from "./stockageSimule.js";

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

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL absent");
const CLE = randomBytes(32).toString("hex");
const JETON = randomBytes(32).toString("base64url");
process.env.INGESTION_ACTIVE = "on";
process.env.INGESTION_DATABASE_URL = process.env.DATABASE_URL;
process.env.INGESTION_CLE_SIGNATURE = CLE;
process.env.SUPABASE_URL = "https://stockage-simule.test";
process.env.SUPABASE_SECRET_KEY = "sb_secret_essai";

// Stockage simulé en mémoire (tests/stockageSimule.ts) ; tout appel réseau réel autre que vers le serveur d'essai échoue.
const stockageSimule = installerStockageSimule(process.env.SUPABASE_URL);
const fetchStockage = globalThis.fetch;
globalThis.fetch = (async (entree: RequestInfo | URL, init?: RequestInit) => {
  const url = String(entree instanceof Request ? entree.url : entree);
  if (url.startsWith("http://127.0.0.1") || url.startsWith(process.env.SUPABASE_URL as string)) return fetchStockage(entree, init);
  throw new Error(`appel réseau réel interdit pendant l'essai : ${url}`);
}) as typeof fetch;
const stockage = stockageSimule.objets;

const pool = getPool();
// Rejouable sur la même base : on repart de zéro (propriétaire, base jetable).
await pool.query("delete from ingestion_nonces; delete from ingestion_depots; delete from ingestion_jetons");
await pool.query("delete from pipeline_runs where run_id between 910000000 and 910000010 or source like 'ingtest%'");
await pool.query("delete from deals where enseigne_id in (select id from enseignes where slug = 'ingtest')");
await pool.query("insert into ingestion_jetons (nom, empreinte) values ('essai', $1)", [empreinteJeton(JETON)]);
await pool.query("insert into enseignes (slug, nom) values ('ingtest', 'Ingtest') on conflict (slug) do nothing");

const { serveur, base } = await demarrerServeur();
const racine = new URL(base).pathname;
const client = creerClientIngestion({ base: new URL(base).origin, jeton: JETON, cle: CLE });
const appeler = (m: string, c: string, corps?: Parameters<typeof client.appeler>[2], o?: Parameters<typeof client.appeler>[3]) => client.appeler(m, racine + c, corps, o);

const RUN = 910_000_001;
const lien = (n: number) => `https://www.bringo.ma/fr_MA/casablanca/products/${1000 + n}`;
const archive = [1, 2, 3].map((n) => ({
  titre: `Produit d'essai ${n}`,
  prix_promo: 50 + n,
  prix_normal: 100 + n,
  categorie: "Maison",
  photo_url: n === 1 ? "https://exemple.test/p1.jpg" : null,
  lien: lien(n),
  enseigne: "Ingtest",
  date_fin: null,
  disponible: true,
}));
const trace = {
  lus: 3,
  plafondAtteint: false,
  interrompu: false,
  enseigne: "Ingtest",
  releves: archive.map((d) => ({ titre: d.titre, prix: d.prix_promo, prixNormal: d.prix_normal, lien: d.lien, principal: true, disponible: true })),
};
const corpsDepot = { source: "ingtest", archive, trace, images_actives: true };

console.log("\nsécurité — tout refus d'authentification est un 401 au message unique");
const ref = await appeler("GET", "/runs/jour");
check("appel valide → 200", ref.status === 200, ref);
const messages = new Set<string>();
const refus401 = async (libelle: string, f: () => Promise<{ status: number; texte: string }>) => {
  const r = await f();
  messages.add(r.texte);
  check(`${libelle} → 401`, r.status === 401, r);
};
const brut = (m: string, chemin: string, entetes: Record<string, string>, corps?: Buffer) =>
  fetch(new URL(base).origin + racine + chemin, { method: m, headers: entetes, ...(corps ? { body: new Uint8Array(corps) } : {}) }).then(async (r) => ({ status: r.status, texte: await r.text() }));
const en = (chemin: string, m = "GET", corps = Buffer.alloc(0), surcharge: { jeton?: string; cle?: string; horo?: number; nonce?: string; cheminSigne?: string; corpsSigne?: Buffer } = {}) => {
  const horodatage = String(surcharge.horo ?? Math.floor(Date.now() / 1000));
  const nonce = surcharge.nonce ?? randomBytes(18).toString("base64url");
  const signature = signer(surcharge.cle ?? CLE, { methode: m, chemin: surcharge.cheminSigne ?? racine + chemin, horodatage, nonce, corps: surcharge.corpsSigne ?? corps });
  return brut(m, chemin, { Authorization: `Bearer ${surcharge.jeton ?? JETON}`, "X-FWS-Horodatage": horodatage, "X-FWS-Nonce": nonce, "X-FWS-Signature": signature }, corps.length ? corps : undefined);
};
await refus401("jeton faux", () => en("/runs/jour", "GET", Buffer.alloc(0), { jeton: randomBytes(32).toString("base64url") }));
await refus401("signature fausse (autre clé)", () => en("/runs/jour", "GET", Buffer.alloc(0), { cle: "autre-cle" }));
await refus401("horodatage à 6 minutes", () => en("/runs/jour", "GET", Buffer.alloc(0), { horo: Math.floor(Date.now() / 1000) - 360 }));
await refus401("horodatage à +6 minutes", () => en("/runs/jour", "GET", Buffer.alloc(0), { horo: Math.floor(Date.now() / 1000) + 360 }));
const nonceRejoue = randomBytes(18).toString("base64url");
check("nonce neuf accepté", (await en("/runs/jour", "GET", Buffer.alloc(0), { nonce: nonceRejoue })).status === 200);
await refus401("nonce rejoué", () => en("/runs/jour", "GET", Buffer.alloc(0), { nonce: nonceRejoue }));
await refus401("corps modifié après signature", () => en("/runs", "POST", Buffer.from('{"run_id":2}'), { corpsSigne: Buffer.from('{"run_id":1}') }));
await refus401("chemin modifié après signature", () => en("/series", "GET", Buffer.alloc(0), { cheminSigne: racine + "/runs/jour" }));
await refus401("sans en-têtes d'authentification", () => brut("GET", "/runs/jour", {}));
check("un seul message pour toutes les causes", messages.size === 1, [...messages]);

console.log("\ntailles — refus avant lecture du corps");
const gros = await fetch(new URL(base).origin + racine + "/runs/" + RUN + "/depots", {
  method: "POST",
  headers: { "Content-Length": String(5 * 1024 * 1024), Authorization: `Bearer ${JETON}`, "X-FWS-Horodatage": String(Math.floor(Date.now() / 1000)), "X-FWS-Nonce": randomBytes(18).toString("base64url"), "X-FWS-Signature": "0".repeat(64) },
  body: Buffer.alloc(5 * 1024 * 1024),
}).then((r) => r.status).catch(() => 413);
check("corps trop gros (5 Mo sur un dépôt limité à 4 Mo) → refusé", gros === 413 || gros === 401, gros);
// Le serveur refuse dès l'en-tête, sans lire le corps : le client peut voir 413 ou une coupure de connexion.
const imgGrosse = await appeler("PUT", `/deals/aaaaaaaaaa/image?run=${RUN}`, Buffer.alloc(2 * 1024 * 1024 + 1), { contentType: "image/webp" }).then((r) => r.status, () => 413);
check("image de plus de 2 Mo → refusée (413)", imgGrosse === 413, imgGrosse);

console.log("\ndépôt asynchrone, rejeu, conflit");
const dep = await appeler("POST", `/runs/${RUN}/depots`, corpsDepot);
check("dépôt → 202 avec identifiant", dep.status === 202 && /^dep/.test(dep.json?.id ?? ""), dep);
const idDepot: string = dep.json?.id;
await attendreFile();
let etat = await appeler("GET", `/depots/${idDepot}`);
check("dépôt terminé", etat.json?.etat === "termine", etat.json);
check("bilan : 3 insérés", etat.json?.bilan?.inseres === 3, etat.json?.bilan);
check("images attendues : 1", etat.json?.images_attendues?.length === 1);
check("descriptions attendues : 3 (liens Bringo)", etat.json?.descriptions_attendues?.length === 3);
const avant = (await pool.query("select count(*)::int as n from deals where enseigne_id = (select id from enseignes where slug = 'ingtest')")).rows[0].n;
const rejeu = await appeler("POST", `/runs/${RUN}/depots`, corpsDepot);
check("même corps → même dépôt", rejeu.status === 202 && rejeu.json?.id === idDepot, rejeu.json);
const conflit = await appeler("POST", `/runs/${RUN}/depots`, { ...corpsDepot, images_actives: false });
check("corps différent → 409", conflit.status === 409, conflit);
const apres = (await pool.query("select count(*)::int as n from deals where enseigne_id = (select id from enseignes where slug = 'ingtest')")).rows[0].n;
check("rejeu : aucune ligne de plus", avant === apres && avant === 3, { avant, apres });
const invalide = await appeler("POST", `/runs/${RUN + 1}/depots`, { source: "ingtest", archive: "x", trace });
check("corps invalide → 400 VALIDATION_ERROR", invalide.status === 400 && invalide.json?.error?.code === "VALIDATION_ERROR", invalide);

console.log("\nimages et descriptions — stockage simulé");
const { public_id: pid, photo_url: photo } = (etat.json as Record<string, any>).images_attendues[0]; // eslint-disable-line @typescript-eslint/no-explicit-any
const webp = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#c33" } }).webp().toBuffer();
const png = await sharp({ create: { width: 30, height: 20, channels: 3, background: "#33c" } }).png().toBuffer();
check("image non WebP (PNG) → 400", (await appeler("PUT", `/deals/${pid}/image?run=${RUN}`, png, { contentType: "image/png" })).status === 400);
const premier = (etat.json as Record<string, any>).descriptions_attendues[0].public_id as string; // eslint-disable-line @typescript-eslint/no-explicit-any
const nonAttendu = (await pool.query("select public_id from deals where enseigne_id = (select id from enseignes where slug='ingtest') and public_id <> $1 and public_id not in (select e->>'public_id' from ingestion_depots d, jsonb_array_elements(d.bilan->'images_attendues') e) limit 1", [pid])).rows[0].public_id;
check("deal non attendu pour l'image → 403", (await appeler("PUT", `/deals/${nonAttendu}/image?run=${RUN}`, webp, { contentType: "image/webp" })).status === 403);
check("run absent de l'URL → 400", (await appeler("PUT", `/deals/${pid}/image`, webp, { contentType: "image/webp" })).status === 400);
const poseImage = await appeler("PUT", `/deals/${pid}/image?run=${RUN}`, webp, { contentType: "image/webp" });
check("image WebP attendue → 200", poseImage.status === 200, poseImage);
const d1 = (await pool.query("select image_key, image_source from deals where public_id = $1", [pid])).rows[0];
check("image_key et image_source écrits", d1.image_key === `deals/${pid}.webp` && d1.image_source === photo, d1);
check("un seul objet envoyé au stockage simulé", stockage.size === 1 && stockageSimule.nonServis.length === 0, [...stockage.keys()]);
check("description trop longue (1001) → 400", (await appeler("PUT", `/deals/${premier}/description?run=${RUN}`, { description: "x".repeat(1001) })).status === 400);
check("description attendue → 200", (await appeler("PUT", `/deals/${premier}/description?run=${RUN}`, { description: "Une description de la fiche." })).status === 200);
check("description écrite", (await pool.query("select description from deals where public_id = $1", [premier])).rows[0].description === "Une description de la fiche.");

console.log("\ncoupure pendant un dépôt, puis reprise");
await pool.query("update ingestion_depots set etat = 'en_cours', bilan = null, fin = null, debut = now() - interval '20 minutes' where public_id = $1", [idDepot]);
etat = await appeler("GET", `/depots/${idDepot}`);
check("en_cours depuis 20 minutes → echoue avec un motif", etat.json?.etat === "echoue" && /interrompu/.test(etat.json?.motif ?? ""), etat.json);
const reprise = await appeler("POST", `/runs/${RUN}/depots`, corpsDepot);
await attendreFile();
etat = await appeler("GET", `/depots/${idDepot}`);
check("même corps après échec → relancé et terminé", reprise.json?.statut === "relance" && etat.json?.etat === "termine", { reprise: reprise.json, etat: etat.json?.etat });
const apresReprise = (await pool.query("select count(*)::int as n from deals where enseigne_id = (select id from enseignes where slug = 'ingtest')")).rows[0].n;
check("reprise : aucun doublon", apresReprise === 3, apresReprise);
const inconnue = await appeler("POST", `/runs/${RUN + 2}/depots`, { ...corpsDepot, trace: { ...trace, enseigne: "Enseigne inconnue" } });
await attendreFile();
const echec = await appeler("GET", `/depots/${inconnue.json?.id}`);
check("enseigne inconnue → echoue, motif nommé", echec.json?.etat === "echoue" && /inconnue/.test(echec.json?.motif ?? ""), echec.json);

console.log("\nétapes, échecs, lectures");
check("publier-auto sans activation explicite → 400", (await appeler("POST", `/runs/${RUN}/etapes/publier-auto`, {})).status === 400);
check("publier-auto avec auto_publication=on → 200", (await appeler("POST", `/runs/${RUN}/etapes/publier-auto`, { auto_publication: "on" })).status === 200);
check("expirer-publies → 200", (await appeler("POST", `/runs/${RUN}/etapes/expirer-publies`, {})).status === 200);
check("expirer-auto-draft → 200", (await appeler("POST", `/runs/${RUN}/etapes/expirer-auto-draft`, {})).status === 200);
check("étape inconnue → 404", (await appeler("POST", `/runs/${RUN}/etapes/supprimer-tout`, {})).status === 404);
const ech = await appeler("POST", `/runs/${RUN + 3}/echecs`, { source: "ingtest-b", cause: "injoignable" });
const ech2 = await appeler("POST", `/runs/${RUN + 3}/echecs`, { source: "ingtest-b", cause: "injoignable" });
check("échec enregistré, rejeu sans doublon", ech.status === 201 && ech2.json?.rejeu === true && (await pool.query("select count(*)::int as n from pipeline_runs where run_id = $1", [RUN + 3])).rows[0].n === 1);
check("bilan du run", (await appeler("GET", `/runs/${RUN}/bilan`)).json?.lignes?.length === 1);
check("verrou du jour lisible", Array.isArray((await appeler("GET", "/runs/jour")).json?.lignes));
check("série et « Autre » lisibles", (await appeler("GET", "/series")).status === 200 && (await appeler("GET", "/autres")).status === 200);
check("sources retirées : écriture puis lecture", (await appeler("PUT", "/sources-retirees/ingtest", { accessible: true, detail: "essai" })).status === 200 && (await appeler("GET", "/sources-retirees/ingtest")).json?.etat?.accessible === true);
check("candidats de vérification lisibles", (await appeler("GET", "/verifications")).status === 200);
check("décisions de vérification : corps vide → 400", (await appeler("POST", "/verifications", {})).status === 400);

console.log("\nlimitation par jeton");
await pool.query("insert into ingestion_nonces (nonce, jeton_id) select 'limite-' || g || repeat('x', 12), (select id from ingestion_jetons where nom = 'essai') from generate_series(1, 700) g");
const limite = await appeler("GET", "/runs/jour");
check("au-delà de 600 requêtes par 10 minutes → 429 RATE_LIMITED", limite.status === 429 && limite.json?.error?.code === "RATE_LIMITED", limite);
await pool.query("delete from ingestion_nonces where nonce like 'limite-%'");

console.log("\ninterrupteur");
process.env.INGESTION_ACTIVE = "off";
const routes: [string, string][] = [["GET", "/runs/jour"], ["POST", "/runs"], ["GET", "/series"], ["GET", "/autres"], ["GET", "/verifications"], ["GET", `/depots/${idDepot}`], ["POST", `/runs/${RUN}/depots`], ["PUT", `/deals/${pid}/image?run=${RUN}`]];
for (const [m, c] of routes) check(`off : ${m} ${c.split("?")[0]} → 404`, (await appeler(m, c, m === "GET" ? undefined : {})).status === 404);
process.env.INGESTION_ACTIVE = "on";
const configAvant = process.env.INGESTION_DATABASE_URL;
delete process.env.INGESTION_DATABASE_URL;
check("on sans INGESTION_DATABASE_URL → 503", (await appeler("GET", "/runs/jour")).status === 503);
process.env.INGESTION_DATABASE_URL = configAvant;

console.log("\nOpenAPI public");
const { readFileSync } = await import("node:fs");
check("aucune route d'ingestion dans openapi.json", !/ingestion/i.test(readFileSync(new URL("../public/openapi.json", import.meta.url), "utf8")));

serveur.close();
await fermerPoolIngestion();
await closePool();
console.log(`\n${ok} passés, ${ko} échoués`);
if (ko > 0) process.exit(1);
void sha256Hex;
