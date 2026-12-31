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
import { alerteLimites, attendreFile } from "../src/app/api/v1/_lib/ingestion/depots.js";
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
await pool.query("delete from pipeline_ecartes where run_id between 910000000 and 910000050");
await pool.query("delete from pipeline_runs where run_id between 910000000 and 910000050 or source like 'ingtest%'");
await pool.query("delete from deals where enseigne_id in (select id from enseignes where slug in ('ingtest', 'ingtest2')) or lien like 'https://ma.puma.com/essai-%'");
await pool.query("insert into ingestion_jetons (nom, empreinte) values ('essai', $1)", [empreinteJeton(JETON)]);
await pool.query("insert into enseignes (slug, nom) values ('ingtest', 'Ingtest'), ('ingtest2', 'Ingtest2') on conflict (slug) do nothing");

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
  fetch(new URL(base).origin + racine + chemin, { method: m, headers: entetes, ...(corps ? { body: new Uint8Array(corps) } : {}) }).then(async (r) => ({ status: r.status, texte: await r.text(), retryAfter: r.headers.get("retry-after") }));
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
// DATA-3b : le résumé garde l'ordre d'émission, la place de la ligne des images est réservée, RESUME_JSON garde l'ordre des clés.
const ordre: [string, string | null][] = etat.json?.lignes_resume_ordre ?? [];
check("lignes du résumé : liste ordonnée de couples [clé, texte]", Array.isArray(ordre) && ordre.length > 0 && ordre.every((l) => Array.isArray(l) && l.length === 2));
const posImages = ordre.findIndex(([cle]) => cle.startsWith("images-"));
const posEcartes = ordre.findIndex(([cle]) => cle.startsWith("ecartes-") && !cle.startsWith("ecartes-echec") && !cle.startsWith("ecartes-absente"));
check("ligne des images : place réservée (texte null) avant les écartés", posImages >= 0 && ordre[posImages]?.[1] === null && posImages < posEcartes, ordre.map((l) => l[0]));
check("lignes_resume (texte seul) : sans la place réservée", !(etat.json?.lignes_resume ?? []).includes(null));
const ordreCles = Object.keys(JSON.parse(etat.json?.resume_json ?? "{}"));
check("resume_json : chaîne JSON, clés dans l'ordre d'émission du pipeline (source en tête, images en fin)", ordreCles[0] === "source" && ordreCles.at(-1) === "imagesEchecs" && ordreCles.indexOf("extraits") < ordreCles.indexOf("inseres"), ordreCles);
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

console.log("\natomicité d'un dépôt, plafond, verrou occupé (corrections après relecture)");
const CLE_VERROU = 7_301_001;
const lienLot = (n: number) => `https://www.bringo.ma/fr_MA/casablanca/products/${n}`;
function fabriquer(debut: number, nombre: number, avecPhoto: number) {
  const archiveX = Array.from({ length: nombre }, (_, i) => {
    const n = debut + i;
    return {
      titre: `Produit lot ${n}`,
      prix_promo: 50 + (n % 7),
      prix_normal: 100 + (n % 7),
      categorie: "Maison",
      photo_url: i < avecPhoto ? `https://exemple.test/lot${n}.jpg` : null,
      lien: lienLot(n),
      enseigne: "Ingtest",
      date_fin: null,
      disponible: true,
    };
  });
  const traceX = {
    lus: nombre,
    plafondAtteint: false,
    interrompu: false,
    enseigne: "Ingtest",
    releves: archiveX.map((d) => ({ titre: d.titre, prix: d.prix_promo, prixNormal: d.prix_normal, lien: d.lien, principal: true, disponible: true })),
  };
  return { archiveX, traceX };
}
const compter = async (debut: number, nombre: number) =>
  (await pool.query("select count(*)::int as n from deals where lien = any($1::text[])", [Array.from({ length: nombre }, (_, i) => lienLot(debut + i))])).rows[0].n as number;
const attendreEtat = async (id: string, etats: string[], delaiMs: number) => {
  const fin = Date.now() + delaiMs;
  for (;;) {
    const e = await appeler("GET", `/depots/${id}`);
    if (etats.includes(e.json?.etat) || Date.now() > fin) return e.json;
    await new Promise((r) => setTimeout(r, 100));
  }
};
await pool.query(`create or replace function ing_echec_essai() returns trigger language plpgsql as $f$ begin raise exception 'echec provoque par l essai'; end $f$`);
const declencheur = (actif: boolean) =>
  actif
    ? pool.query("create trigger ing_echec_essai before insert on pipeline_runs for each row when (new.source like 'ingtest-echec%') execute function ing_echec_essai()")
    : pool.query("drop trigger if exists ing_echec_essai on pipeline_runs");

// 1. Échec au milieu d'un dépôt (erreur de base après l'insertion de 3 deals dont 2 avec photo), puis rejeu du même corps.
{
  const RUN_E = RUN + 10;
  const { archiveX, traceX } = fabriquer(5000, 3, 2);
  const corps = { source: "ingtest-echec", archive: archiveX, trace: traceX, images_actives: true };
  await declencheur(true);
  const dep1 = await appeler("POST", `/runs/${RUN_E}/depots`, corps);
  const e1 = await attendreEtat(dep1.json?.id, ["echoue", "termine"], 30_000);
  check("échec en cours de dépôt : état echoue avec le motif d'origine", e1?.etat === "echoue" && /echec provoque par l essai/.test(e1?.motif ?? ""), e1);
  check("après l'échec : aucune ligne écrite (annulation complète)", (await compter(5000, 3)) === 0, await compter(5000, 3));
  await declencheur(false);
  const rejeuE = await appeler("POST", `/runs/${RUN_E}/depots`, corps);
  const e2 = await attendreEtat(dep1.json?.id, ["termine", "echoue"], 30_000);
  check("rejeu après échec : relancé et terminé", rejeuE.json?.statut === "relance" && e2?.etat === "termine", { rejeu: rejeuE.json, etat: e2?.etat, motif: e2?.motif });
  check("après le rejeu : les 3 deals insérés une seule fois", (await compter(5000, 3)) === 3, await compter(5000, 3));
  check("après le rejeu : images_attendues contient les 2 deals avec photo", e2?.images_attendues?.length === 2, e2?.images_attendues);
}

// 1 bis. Un titre de relevé de plus de 500 caractères ne fait plus refuser la source (même règle que lireTrace).
{
  const { archiveX, traceX } = fabriquer(5100, 2, 0);
  const longue = { ...traceX, releves: [...traceX.releves, { titre: "T".repeat(800), prix: 10, lien: lienLot(5199), principal: false }] };
  const dep = await appeler("POST", `/runs/${RUN + 13}/depots`, { source: "ingtest-long", archive: archiveX, trace: longue, images_actives: false });
  check("titre de relevé de 800 caractères : dépôt accepté (202)", dep.status === 202, dep);
  await attendreEtat(dep.json?.id, ["termine", "echoue"], 30_000);
}

// 1 ter. Alerte à 80 % des limites.
{
  const a = alerteLimites("x", { archive: 2600, releves: 10, octets: 100 });
  const b = alerteLimites("x", { archive: 10, releves: 10, octets: Math.ceil(0.81 * 4 * 1024 * 1024) });
  const c = alerteLimites("x", { archive: 2590, releves: 6000, octets: 3_000_000 });
  check("alerte : archive à 80 % (2 600 sur 3 238) signalée", !!a && /archive 2600/.test(a), a);
  check("alerte : corps à plus de 80 % de 4 Mio signalé", !!b && /corps/.test(b), b);
  check("alerte : en dessous de 80 % partout, aucune ligne", c === null, c);
}

// 2. Plafond de 100 par enseigne et par run : échec puis rejeu, jamais plus de 100 insertions.
{
  const RUN_P = RUN + 11;
  const { archiveX, traceX } = fabriquer(6000, 130, 0);
  const corps = { source: "ingtest-echec-plafond", archive: archiveX, trace: traceX, images_actives: false };
  await declencheur(true);
  const dep1 = await appeler("POST", `/runs/${RUN_P}/depots`, corps);
  const e1 = await attendreEtat(dep1.json?.id, ["echoue", "termine"], 60_000);
  check("plafond : échec provoqué après les insertions", e1?.etat === "echoue", e1);
  await declencheur(false);
  await appeler("POST", `/runs/${RUN_P}/depots`, corps);
  const e2 = await attendreEtat(dep1.json?.id, ["termine", "echoue"], 60_000);
  const total = await compter(6000, 130);
  check("plafond : rejeu terminé", e2?.etat === "termine", { etat: e2?.etat, motif: e2?.motif });
  check("plafond : 100 insertions au plus pour l'enseigne, échec et rejeu compris", total <= 100 && total > 0, total);
}

// 3. Verrou occupé : un autre client tient le verrou quelques secondes, puis le libère : le dépôt attend puis se termine.
{
  const RUN_V = RUN + 12;
  const { archiveX, traceX } = fabriquer(7000, 3, 0);
  const autre = await pool.connect();
  await autre.query("select pg_advisory_lock($1)", [CLE_VERROU]);
  const dep = await appeler("POST", `/runs/${RUN_V}/depots`, { source: "ingtest-verrou", archive: archiveX, trace: traceX, images_actives: false });
  await new Promise((r) => setTimeout(r, 3000));
  const pendant = await appeler("GET", `/depots/${dep.json?.id}`);
  check("verrou occupé : le dépôt n'est ni terminé ni échoué pendant l'attente", ["recu", "en_cours"].includes(pendant.json?.etat), pendant.json?.etat);
  // Un dépôt dont la transaction est en cours n'est jamais marqué interrompu, même après 20 minutes affichées.
  await pool.query("update ingestion_depots set debut = now() - interval '20 minutes' where public_id = $1", [dep.json?.id]);
  const toujours = await appeler("GET", `/depots/${dep.json?.id}`);
  check("transaction en cours : jamais marqué echoue par la détection des interrompus", toujours.json?.etat === "en_cours", toujours.json?.etat);
  await autre.query("select pg_advisory_unlock($1)", [CLE_VERROU]);
  autre.release();
  const apres = await attendreEtat(dep.json?.id, ["termine", "echoue"], 15_000);
  check("verrou libéré : le dépôt se termine sans nouvel appel", apres?.etat === "termine", { etat: apres?.etat, motif: apres?.motif });
  check("verrou libéré : les 3 deals sont insérés", (await compter(7000, 3)) === 3, await compter(7000, 3));
}

console.log("\ncollecte en parallèle (SRC-8) — dépôts de deux jobs du même run au même moment");
type Offre = Record<string, unknown> & { titre: string; lien: string };
const lot = (enseigne: string, prefixe: string, nombre: number, photo = false): { archive: Offre[]; trace: Record<string, unknown> } => {
  const archive = Array.from({ length: nombre }, (_, i) => ({
    titre: `Article ${prefixe} numéro ${i}`, prix_promo: 50 + (i % 40), prix_normal: 200, categorie: "Maison", photo_url: photo ? `https://exemple.test/${prefixe}${i}.jpg` : null,
    lien: `https://ma.puma.com/essai-${prefixe}-${i}`, enseigne, date_fin: null, disponible: true,
  }));
  return { archive, trace: { lus: nombre, plafondAtteint: false, interrompu: false, enseigne, releves: archive.map((d) => ({ titre: d.titre, prix: d.prix_promo, prixNormal: 200, lien: d.lien, principal: true, disponible: true })) } };
};
/** Dépose toutes les sources au même instant et attend la fin de chacune, comme deux jobs indépendants. */
const ensemble = async (run: number, sources: [string, ReturnType<typeof lot>][]) => {
  const recus = await Promise.all(sources.map(([source, l]) => appeler("POST", `/runs/${run}/depots`, { source, ...l, images_actives: false })));
  return Promise.all(recus.map((r) => attendreEtat(r.json?.id, ["termine", "echoue"], 120_000)));
};
const nombre = async (prefixe: string) =>
  (await pool.query("select count(*)::int as n, count(distinct lien)::int as d from deals where lien like $1", [`https://ma.puma.com/essai-${prefixe}-%`])).rows[0] as { n: number; d: number };
{
  // Deux sources d'une même enseigne et une troisième d'une autre : 130 + 40 offres et 130 offres.
  const RUN_J = RUN + 20;
  const sources: [string, ReturnType<typeof lot>][] = [["ingtest-pa", lot("Ingtest", "pa", 130)], ["ingtest-pb", lot("Ingtest2", "pb", 130)], ["ingtest-pc", lot("Ingtest", "pc", 40)]];
  const etats = await ensemble(RUN_J, sources);
  check("trois dépôts simultanés : tous terminés, aucun blocage", etats.every((e) => e?.etat === "termine"), etats.map((e) => e?.motif));
  const [a, b, c] = [await nombre("pa"), await nombre("pb"), await nombre("pc")];
  check("plafond de 100 par enseigne, commun aux deux jobs", a.n + c.n === 100 && b.n === 100, { a, b, c });
  const reportes = (await pool.query("select count(*)::int as n from pipeline_ecartes where run_id = $1 and motif = 'report_plafond'", [RUN_J])).rows[0].n;
  check("aucune offre perdue : les 100 autres sont notées reportées", reportes === 100, reportes);
  await ensemble(RUN_J + 1, sources);
  const [a2, b2, c2] = [await nombre("pa"), await nombre("pb"), await nombre("pc")];
  check("collecte suivante : les 300 offres sont là, une seule fois chacune", a2.n + b2.n + c2.n === 300 && [a2, b2, c2].every((x) => x.n === x.d), { a2, b2, c2 });
}
{
  // Disjoncteur : il reste 150 places pour deux dépôts simultanés de 100 offres.
  const { DISJONCTEUR } = await import("@fidwastafid/ingestion/lib/plafondInsertion.mjs");
  const actifs = (await pool.query("select count(*)::int as n from deals where statut in ('publie', 'programme') and supprime_le is null and (date_fin is null or date_fin >= public.jour_maroc())")).rows[0].n as number;
  await pool.query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut)
     select translate(lpad(g::text, 10, '0'), '01', 'zy'), 'Article remplissage ' || g, (select id from enseignes where slug = 'ingtest2'), 'Maison', d.type, 10, 100, 'https://ma.puma.com/essai-plein-' || g, 'publie'
       from generate_series(1, $1::int) g, (select type from deals where lien like 'https://ma.puma.com/essai-pa-%' limit 1) d`,
    [DISJONCTEUR - 150 - actifs]
  );
  const etats = await ensemble(RUN + 22, [["ingtest-da", lot("Ingtest", "da", 100)], ["ingtest-db", lot("Ingtest2", "db", 100)]]);
  const [a, b] = [await nombre("da"), await nombre("db")];
  check("disjoncteur commun : 150 insertions en tout pour les deux jobs, jamais plus", etats.every((e) => e?.etat === "termine") && a.n + b.n === 150, { a, b, motifs: etats.map((e) => e?.motif) });
  await pool.query("delete from deals where lien like 'https://ma.puma.com/essai-plein-%'");
}
{
  // Dépôt d'une nouvelle enseigne après l'étape de publication du job « pipeline ».
  const RUN_T = RUN + 24;
  const photoPosee = async (run: number, id: string) => (await appeler("PUT", `/deals/${id}/image?run=${run}`, webp, { contentType: "image/webp" })).status;
  const statuts = async () => (await pool.query("select lien, statut, motifs_publication_auto as motifs from deals where lien like 'https://ma.puma.com/essai-tard-%' order by lien")).rows as { lien: string; statut: string; motifs: string[] | null }[];
  const l = lot("Puma", "tard", 2, true);
  const deposer = await appeler("POST", `/runs/${RUN_T}/depots`, { source: "puma", ...l, images_actives: true });
  const e = await attendreEtat(deposer.json?.id, ["termine", "echoue"], 30_000);
  const attendues = e?.images_attendues ?? [];
  // La première photo est déposée avant la publication, la seconde après : seule la première offre part le jour même.
  const avant = await photoPosee(RUN_T, attendues[0]?.public_id);
  await appeler("POST", `/runs/${RUN_T}/etapes/publier-auto`, { auto_publication: "on" });
  const jour1 = await statuts();
  check("dépôt pendant la publication : l'offre complète part, celle dont la photo manque attend", avant === 200 && attendues.length === 2 && jour1.map((x) => x.statut).sort().join() === "auto_draft,programme" && jour1.some((x) => x.motifs?.join() === "image_absente"), { avant, jour1 });
  await photoPosee(RUN_T, attendues[1]?.public_id);
  const l2 = lot("Puma", "tard2", 1, true);
  const tard = await appeler("POST", `/runs/${RUN_T + 1}/depots`, { source: "puma", ...l2, images_actives: true });
  const e2 = await attendreEtat(tard.json?.id, ["termine", "echoue"], 30_000);
  await photoPosee(RUN_T + 1, e2?.images_attendues?.[0]?.public_id);
  // Le lendemain, 24 h plus tard, sans que la collecte ait revu ces offres.
  await pool.query("update deals set vu_le = now() - interval '25 hours' where lien like 'https://ma.puma.com/essai-tard%'");
  await appeler("POST", `/runs/${RUN_T + 2}/etapes/expirer-auto-draft`, {});
  await appeler("POST", `/runs/${RUN_T + 2}/etapes/publier-auto`, { auto_publication: "on" });
  const lendemain = (await pool.query("select statut from deals where lien like 'https://ma.puma.com/essai-tard%'")).rows as { statut: string }[];
  check("dépôt après la publication : tout est programmé le lendemain, rien n'est perdu", lendemain.length === 3 && lendemain.every((x) => x.statut === "programme"), lendemain);
}

{
  // RATTRAPAGE-1 : dans le MÊME run, dépôt d'une source muette après la publication, puis seconde publication.
  const RUN_R = RUN + 28;
  const statuts = async () => (await pool.query("select lien, statut from deals where lien like 'https://ma.puma.com/essai-rattrapage-%' order by lien")).rows as { lien: string; statut: string }[];
  const vagues = async () => JSON.stringify((await pool.query("select public_id, statut, updated_at from deals where statut = 'programme' and lien not like 'https://ma.puma.com/essai-rattrapage-%' order by public_id")).rows);
  await appeler("POST", `/runs/${RUN_R}/etapes/publier-auto`, { auto_publication: "on" });
  const dejaProgrammees = await vagues();
  const l = lot("Puma", "rattrapage", 2, true);
  const depot = await appeler("POST", `/runs/${RUN_R}/depots`, { source: "puma", ...l, images_actives: true });
  const e = await attendreEtat(depot.json?.id, ["termine", "echoue"], 30_000);
  for (const i of e?.images_attendues ?? []) await appeler("PUT", `/deals/${i.public_id}/image?run=${RUN_R}`, webp, { contentType: "image/webp" });
  await appeler("POST", `/runs/${RUN_R}/etapes/publier-auto`, { auto_publication: "on" });
  const apres = await statuts();
  check("rattrapage : offres déposées après la publication du run, programmées le jour même par la seconde", e?.etat === "termine" && apres.length === 2 && apres.every((x) => x.statut === "programme"), { e: e?.etat, apres });
  check("rattrapage : la seconde publication ne touche pas aux offres déjà programmées", (await vagues()) === dejaProgrammees);
  await appeler("POST", `/runs/${RUN_R}/depots`, { source: "puma", ...l, images_actives: true });
  const suivant = await appeler("POST", `/runs/${RUN_R + 1}/depots`, { source: "puma", ...l, images_actives: true });
  await attendreEtat(suivant.json?.id, ["termine", "echoue"], 30_000);
  check("rattrapage : même dépôt rejoué, puis collecte suivante : aucune offre en double", (await statuts()).length === 2);
  const tard = await appeler("POST", `/runs/${RUN_R}/echecs`, { source: "puma", cause: "injoignable" });
  check("rattrapage : une source déposée ne peut plus être notée « injoignable » dans le même run (409)", tard.status === 409 && (await pool.query("select cause from pipeline_runs where run_id = $1", [RUN_R])).rows.map((x) => x.cause).join() === "ok", tard);
}

console.log("\nétapes, échecs, lectures");
check("publier-auto sans activation explicite → 400", (await appeler("POST", `/runs/${RUN}/etapes/publier-auto`, {})).status === 400);
const publierAuto = await appeler("POST", `/runs/${RUN}/etapes/publier-auto`, { auto_publication: "on" });
check("publier-auto avec auto_publication=on → 200", publierAuto.status === 200);
check("publier-auto : décisions par vague rendues (par_vague)", typeof publierAuto.json?.par_vague === "object" && Object.values<number>(publierAuto.json?.par_vague ?? {}).reduce((n, v) => n + v, 0) === publierAuto.json?.programmes, publierAuto.json);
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
{
  // DIAM-1 (amendement 81) : dépôt qui bloque des expirations, vérification du même jour, le tout par l'API.
  await pool.query("insert into enseignes (slug, nom) values ('diamantine', 'Diamantine Maroc') on conflict do nothing");
  const lienD = (n: number) => `https://diamantine.com/fr/djellaba/${80000 + n}-1-essai-api.html`;
  const nettoyer = async () => {
    await pool.query("delete from verifications_liens where deal_id in (select id from deals where lien like '%-1-essai-api.html')");
    await pool.query("delete from deals where lien like '%-1-essai-api.html'");
  };
  await nettoyer();
  await pool.query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, vu_le)
     select translate(lpad((80000 + g)::text, 10, '0'), '01', 'zy'), 'Djellaba essai api ' || g, (select id from enseignes where slug = 'diamantine'), 'Mode', 'en_ligne', 399, 799,
            'https://diamantine.com/fr/djellaba/' || (80000 + g) || '-1-essai-api.html', 'publie', now() - interval '1 day' from generate_series(1, 4) g`
  );
  const releves = [1, 2, 3, 4].map((n) => ({ titre: `Djellaba essai api ${n}`, prix: 799, prixNormal: null, lien: lienD(n), dateFin: null, categorie: "Mode", disponible: true }));
  const depot = await appeler("POST", `/runs/${RUN + 40}/depots`, { source: "diamantine", archive: [], trace: { lus: 4, plafondAtteint: false, interrompu: false, enseigne: "diamantine", releves }, images_actives: false });
  const e = await attendreEtat(depot.json?.id, ["termine", "echoue"], 30_000);
  const lus = await appeler("GET", "/verifications");
  const candidats = ((lus.json?.candidats ?? []) as Record<string, unknown>[]).filter((d) => d.source === "diamantine");
  check("DIAM-1 : 4 expirations bloquées, 4 candidates le jour même", e?.etat === "termine" && candidats.length === 4 && candidats.every((d) => d.motif_jour === "expiration_bloquee"), { e, candidats });
  const decisions = candidats.map((deal) => ({ deal, reponse: { code: 200, urlFinale: deal.lien }, offre: { disponible: true, prix: 799, barre: null }, decision: "promo_terminee", verifieLe: new Date().toISOString() }));
  const r = await appeler("POST", "/verifications", { verifications: decisions });
  check("DIAM-1 : décisions appliquées, les 4 offres expirent", r.status === 200 && r.json?.expirations === 4, r);
  await nettoyer();
}
const enLigne = await appeler("GET", "/verifications?en_ligne=ingtest");
check("SRC-6 : offres en ligne d'une source, [lien, prix]", enLigne.status === 200 && Array.isArray(enLigne.json?.en_ligne) && enLigne.json.en_ligne.every((x: unknown[]) => typeof x[0] === "string" && typeof x[1] === "number"), enLigne);
check("SRC-6 : source mal formée → 400", (await appeler("GET", "/verifications?en_ligne=A%20B")).status === 400);
check("décisions de vérification : corps vide → 400", (await appeler("POST", "/verifications", {})).status === 400);

console.log("\nlimitation par jeton");
await pool.query("insert into ingestion_nonces (nonce, jeton_id) select 'limite-' || g || repeat('x', 12), (select id from ingestion_jetons where nom = 'essai') from generate_series(1, 1300) g");
const limite = await appeler("GET", "/runs/jour");
const limiteBrute = await en("/runs/jour");
check("au-delà de 1 200 requêtes par 10 minutes → 429 RATE_LIMITED", limite.status === 429 && limite.json?.error?.code === "RATE_LIMITED", limite);
check("429 : en-tête Retry-After (secondes, entre 1 et 600)", limiteBrute.status === 429 && Number(limiteBrute.retryAfter) >= 1 && Number(limiteBrute.retryAfter) <= 600, limiteBrute);
await pool.query("delete from ingestion_nonces where nonce like 'limite-%'");
{
  // SRC-8 : les photos de deux jobs passent par le même jeton. Il reste 20 requêtes, chaque job en envoie 20 au même instant.
  const dejaComptes = (await pool.query("select count(*)::int as n from ingestion_nonces")).rows[0].n as number;
  await pool.query("insert into ingestion_nonces (nonce, jeton_id) select 'limite-' || g || repeat('x', 12), (select id from ingestion_jetons where nom = 'essai') from generate_series(1, $1::int) g", [1180 - dejaComptes]);
  const reponses = await Promise.all(Array.from({ length: 40 }, () => en("/runs/jour")));
  const acceptees = reponses.filter((x) => x.status === 200).length;
  check("limite commune à deux jobs : 20 requêtes acceptées au plus, les autres attendent (429 et Retry-After)", acceptees <= 20 && reponses.every((x) => x.status === 200 || (x.status === 429 && Number(x.retryAfter) >= 1)), { acceptees, statuts: reponses.map((x) => x.status).join() });
  await pool.query("delete from ingestion_nonces where nonce like 'limite-%'");
}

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
