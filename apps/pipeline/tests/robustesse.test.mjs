// DATA-3b — trois garanties de robustesse du mode « api » : coupe-circuit des images et descriptions,
// appels non rejouables (POST /verifications), rejeu signalé des étapes de base. Aucun réseau : faux émetteur.
import sharp from "sharp";
import { creerAcces } from "../_lib/acces.mjs";
import { ErreurApi, ErreurReseau, ErreurResultatInconnu } from "../_lib/clientRobuste.mjs";
import { appliquerVerifications, lancerEtape, resumerDepot, traiterDescriptions, traiterImages } from "../_lib/collecteApi.mjs";
import { messageFinRun } from "../_lib/messageFinRun.mjs";
import { bilanImages, reinitialiserBilanImages } from "../images.mjs";

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  }
}
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (e) {
    return e;
  }
};
const sansJournal = () => {};

/** Faux client de collecte : une réponse (ou erreur) par appel PUT, dans l'ordre. */
function fauxApi(suite) {
  const appels = [];
  const repondre = async (methode, chemin, corps) => {
    appels.push({ methode, chemin });
    const r = suite[Math.min(appels.length - 1, suite.length - 1)];
    if (r instanceof Error) throw r;
    return { status: 200, json: r };
  };
  return { appels, put: (c, b) => repondre("PUT", c, b) };
}
const reseau = () => new ErreurReseau("coupure réseau (ECONNRESET), 3 tentatives sans réponse", "PUT /x");
const refus = () => new ErreurApi(403, "FORBIDDEN", "Image non attendue", "PUT /x");
const trop = () => new ErreurApi(429, "RATE_LIMITED", "limite de requêtes : attente cumulée de 10 minutes dépassée", "PUT /x");
const ok = { image_key: "x" };

const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#336699" } }).png().toBuffer();
const etatImages = (n) => ({ images_attendues: Array.from({ length: n }, (_, i) => ({ public_id: `d${i + 1}`, photo_url: `https://img.test/${i + 1}.png` })) });
const telechargeur = () => {
  const vus = [];
  return { vus, telecharger: async (url) => (vus.push(url), png) };
};

console.log("coupe-circuit : images");
{
  reinitialiserBilanImages();
  const t = telechargeur();
  const api = fauxApi([ok, reseau(), reseau(), reseau(), ok, ok, ok, ok]);
  const r = await traiterImages(api, etatImages(8), { run: 1, telecharger: t.telecharger, journal: sansJournal });
  const b = bilanImages();
  check("3 pannes de suite : l'envoi s'arrête (4 envois seulement)", api.appels.length === 4, api.appels.length);
  check("les images suivantes ne sont pas téléchargées chez l'enseigne (4 téléchargements sur 8)", t.vus.length === 4, t.vus);
  check("4 images interrompues rendues à l'appelant", r.interrompues === 4, r);
  check("toutes comptées en échec de stockage (3 pannes + 4 interrompues = 7)", b.echecs.image_echec_stockage === 7, b);
  check("1 image réussie", b.traitees === 1, b);
  const lignes = [];
  resumerDepot({ resume_json: '{"source":"x"}', lignes_resume_ordre: [] }, { source: "x", rattrapees: 0, images: b, interrompues: r.interrompues, noter: (l) => lignes.push(l), journal: sansJournal });
  const cc = lignes.filter((l) => Object.keys(l)[0] === "coupe-circuit-x");
  check("une seule ligne de résumé Discord, avec le nombre", cc.length === 1 && /4 image\(s\)/.test(cc[0]["coupe-circuit-x"]), lignes);
}
{
  // un envoi réussi remet le compteur à zéro
  reinitialiserBilanImages();
  const t = telechargeur();
  const api = fauxApi([ok, reseau(), reseau(), ok, reseau(), reseau(), ok]);
  const r = await traiterImages(api, etatImages(7), { run: 1, telecharger: t.telecharger, journal: sansJournal });
  check("2 pannes, succès, 2 pannes, succès : aucun arrêt (7 envois)", api.appels.length === 7 && r.interrompues === 0, { appels: api.appels.length, r });
  const lignes = [];
  resumerDepot({ resume_json: '{"source":"x"}', lignes_resume_ordre: [] }, { source: "x", rattrapees: 0, images: bilanImages(), interrompues: 0, noter: (l) => lignes.push(l), journal: sansJournal });
  check("pas de ligne de coupe-circuit sans interruption", lignes.length === 0, lignes);
}
{
  // un refus 4xx n'est pas une panne
  reinitialiserBilanImages();
  const t = telechargeur();
  const api = fauxApi([refus()]);
  const r = await traiterImages(api, etatImages(6), { run: 1, telecharger: t.telecharger, journal: sansJournal });
  check("6 refus 4xx de suite : aucun arrêt (6 envois, 6 téléchargements)", api.appels.length === 6 && t.vus.length === 6 && r.interrompues === 0, { appels: api.appels.length, vus: t.vus.length });
}
{
  // 429 à attente épuisée : arrêt immédiat
  reinitialiserBilanImages();
  const t = telechargeur();
  const api = fauxApi([ok, trop()]);
  const r = await traiterImages(api, etatImages(6), { run: 1, telecharger: t.telecharger, journal: sansJournal });
  check("429 dont l'attente est épuisée : arrêt immédiat (2 envois, 2 téléchargements)", api.appels.length === 2 && t.vus.length === 2 && r.interrompues === 4, { appels: api.appels.length, vus: t.vus.length, r });
  check("les 4 restantes comptées en échec de stockage (1 + 4)", bilanImages().echecs.image_echec_stockage === 5, bilanImages());
}

console.log("coupe-circuit : descriptions");
{
  const etat = { descriptions_attendues: Array.from({ length: 8 }, (_, i) => ({ public_id: `d${i + 1}`, lien: `l${i + 1}` })) };
  const api = fauxApi([{ public_id: "x" }, reseau(), reseau(), reseau(), { public_id: "x" }]);
  const fiches = [];
  let t = 0;
  const b = await traiterDescriptions(api, etat, { run: 1, extraire: async (l) => (fiches.push(l), "texte"), pause: async (ms) => void (t += ms), maintenant: () => t, journal: sansJournal });
  check("3 pannes de suite : fiches suivantes non téléchargées chez l'enseigne (4 fiches sur 8)", fiches.length === 4 && api.appels.length === 4, { fiches: fiches.length, appels: api.appels.length });
  check("4 descriptions interrompues comptées", b.interrompues === 4 && b.obtenues === 1, b);
  const api2 = fauxApi([{ public_id: "x" }, reseau(), reseau(), { public_id: "x" }, reseau(), reseau(), { public_id: "x" }]);
  const b2 = await traiterDescriptions(api2, { descriptions_attendues: etat.descriptions_attendues.slice(0, 7) }, { run: 1, extraire: async () => "texte", pause: async () => {}, maintenant: () => 0, journal: sansJournal });
  check("un succès remet le compteur à zéro", b2.interrompues === 0 && b2.obtenues === 3 && api2.appels.length === 7, b2);
  const api3 = fauxApi([refus()]);
  const b3 = await traiterDescriptions(api3, { descriptions_attendues: etat.descriptions_attendues.slice(0, 5) }, { run: 1, extraire: async () => "texte", pause: async () => {}, maintenant: () => 0, journal: sansJournal });
  check("refus 4xx : aucune interruption", b3.interrompues === 0 && b3.refusees === 5, b3);
}

console.log("POST /verifications : non rejouable");
const ENV_API = { INGESTION_MODE: "api", INGESTION_URL: "https://ingestion.exemple.test", INGESTION_JETON: "j".repeat(40), INGESTION_CLE_SIGNATURE: "c".repeat(40) };
function client(suite) {
  const appels = [];
  const envoyer = async (url, init) => {
    appels.push({ url, init });
    const p = suite[Math.min(appels.length - 1, suite.length - 1)];
    if (p instanceof Error) throw p;
    return new Response(JSON.stringify(p.corps ?? { ok: true }), { status: p.status ?? 200, headers: { "content-type": "application/json", ...(p.entetes ?? {}) } });
  };
  const pauses = [];
  const acces = creerAcces(ENV_API, { envoyer, pause: async (ms) => void pauses.push(ms) });
  return { api: acces.api(), appels, pauses };
}
const verifs = [{ deal: { id: "1", source: "kiabi" }, reponse: { code: 200, urlFinale: "u" }, offre: null, decision: "conserve" }];
const coupure = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
const delai = () => Object.assign(new Error("délai"), { name: "TimeoutError" });
{
  for (const [nom, suite] of [["coupure", [coupure(), { status: 200, corps: { expirations: 0 } }]], ["délai dépassé", [delai(), { status: 200 }]], ["502", [{ status: 502, corps: {} }, { status: 200 }]], ["504", [{ status: 504, corps: {} }, { status: 200 }]]]) {
    const c = client(suite);
    const e = await leve(() => appliquerVerifications(c.api, verifs));
    check(`${nom} : « résultat inconnu », aucun nouvel essai`, e instanceof ErreurResultatInconnu && e.name === "ErreurResultatInconnu" && /résultat inconnu/.test(e.message) && c.appels.length === 1 && c.pauses.length === 0, { e: e?.message, appels: c.appels.length });
  }
  for (const [nom, suite] of [["503", [{ status: 503, corps: {} }, { status: 200, corps: { expirations: 2 } }]], ["429", [{ status: 429, corps: {}, entetes: { "Retry-After": "5" } }, { status: 200, corps: { expirations: 2 } }]]]) {
    const c = client(suite);
    const r = await appliquerVerifications(c.api, verifs);
    check(`${nom} (émis avant tout traitement) : reste rejouable`, r.expirations === 2 && c.appels.length === 2);
  }
  const g = client([coupure(), { status: 200 }]);
  check("une lecture (GET) reste rejouable après une coupure", (await g.api.get("/api/v1/ingestion/runs/jour")).status === 200 && g.appels.length === 2);
  check("ErreurResultatInconnu est une ErreurReseau (coupe-circuit, alerte)", new ErreurResultatInconnu("x", "POST /y") instanceof ErreurReseau);
}

console.log("étapes de base : rejeu signalé");
{
  for (const etape of ["publier-auto", "expirer-publies", "expirer-auto-draft"]) {
    const c = client([coupure(), { status: 200, corps: { total: 0 } }]);
    const journal = [];
    const r = await lancerEtape(c.api, 12, etape, {}, (m) => journal.push(m));
    check(`${etape} : rejouée après une coupure, résultat rendu`, r.total === 0 && c.appels.length === 2);
    check(`${etape} : le rejeu est signalé (bilan pouvant afficher 0)`, journal.length === 1 && journal[0].includes(etape) && /rejouée/.test(journal[0]) && /0/.test(journal[0]), journal);
  }
  const c = client([{ status: 200, corps: { total: 3 } }]);
  const journal = [];
  await lancerEtape(c.api, 12, "publier-auto", {}, (m) => journal.push(m));
  check("sans rejeu : rien à signaler", journal.length === 0);
  const c503 = client([{ status: 503, corps: {} }, { status: 200, corps: { total: 3 } }]);
  const j2 = [];
  await lancerEtape(c503.api, 12, "publier-auto", {}, (m) => j2.push(m));
  check("rejeu après un 503 (avant tout traitement) : pas d'alerte", j2.length === 0);
}

// Message Discord : la ligne « mode » s'ajoute sans jamais déplacer une autre ligne (message plein identique dans les deux modes).
{
  const incidents = { domaines: new Set(), urlsRefusees: [], suspendus: 0, nonSignes: 0 };
  const gros = Array.from({ length: 60 }, (_, i) => ({ source: "source-" + i, statut: "ok", detail: "détail assez long pour remplir le message " + "x".repeat(20), inseres: i }));
  const petit = gros.slice(0, 2);
  // Balayage de la longueur des lignes : la coupure du message tombe forcément près de la limite pour l'une d'elles.
  let tousIdentiques = true;
  for (let pad = 0; pad < 40; pad++) {
    const s = gros.map((x) => ({ ...x, detail: x.detail + "y".repeat(pad) }));
    const a = messageFinRun({ jour: "j", run: "r", sources: s, incidents });
    const b = messageFinRun({ jour: "j", run: "r", sources: s, incidents, mode: "api" }).split("\n").filter((l) => l !== "mode : api").join("\n");
    if (a !== b) tousIdentiques = false;
  }
  check("40 longueurs de lignes : le message avec « mode » est toujours celui sans « mode », ligne mise à part", tousIdentiques);
  for (const [nom, sources] of [["plein", gros], ["court", petit]]) {
    const sans = messageFinRun({ jour: "2026-12-15", run: "https://x/1", sources, incidents });
    const avec = messageFinRun({ jour: "2026-12-15", run: "https://x/1", sources, incidents, mode: "api" });
    const sansLigneMode = avec.split("\n").filter((l) => l !== "mode : api").join("\n");
    check("message " + nom + " : identique au mode sans ligne « mode » hors cette ligne", sansLigneMode === sans);
    check("message " + nom + " : sous la limite de Discord", avec.length <= 2000);
    check("message " + nom + " : la ligne « mode » n'apparaît que s'il y a de la place", nom === "court" ? avec.includes("mode : api") : sans.length + 13 > 2000 ? !avec.includes("mode : api") : true);
  }
}

console.log(`\n${pass} ok, ${fail} échec(s)`);
process.exit(fail ? 1 : 0);
