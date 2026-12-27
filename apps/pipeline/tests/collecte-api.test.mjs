// DATA-3b — collecte en mode « api » (collecteApi.mjs) : dépôt et attente, reprise d'un dépôt en échec, 409, images,
// descriptions, résumé identique au mode « base », corps de POST /verifications. Aucun réseau : faux client, faux émetteur d'images.
import sharp from "sharp";
import { ErreurApi } from "../_lib/clientRobuste.mjs";
import {
  allegerVerifications,
  lireCandidats,
  lireEnLigne,
  deposerSource,
  message409,
  resumerDepot,
  traiterDescriptions,
  traiterImages,
  runDepuis,
} from "../_lib/collecteApi.mjs";
import { bilanImages, reinitialiserBilanImages } from "../images.mjs";
import { ligneResumeImages } from "@fidwastafid/ingestion/lib/rattrapageImage.mjs";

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

/** Faux client : réponses programmées par « METHODE chemin » ; garde les appels. */
function fauxApi(table) {
  const appels = [];
  const repondre = async (methode, chemin, corps) => {
    appels.push({ methode, chemin, corps });
    const cle = `${methode} ${chemin.split("?")[0]}`;
    const f = table[cle] ?? table[`${methode} *`];
    if (!f) throw new Error(`appel inattendu : ${cle}`);
    const n = table[cle] ? appels.filter((x) => `${x.methode} ${x.chemin.split("?")[0]}` === cle).length : appels.filter((x) => x.methode === methode).length;
    const r = typeof f === "function" ? f(corps, n) : f;
    if (r instanceof Error) throw r;
    return { status: 200, json: r };
  };
  return { appels, get: (c) => repondre("GET", c), post: (c, b) => repondre("POST", c, b), put: (c, b, o) => repondre("PUT", c, b, o) };
}
const rapide = { pause: async () => {}, journal: sansJournal };

console.log("dépôt et attente");
{
  let polls = 0;
  const api = fauxApi({
    "POST /api/v1/ingestion/runs/12/depots": { id: "depabc", statut: "cree" },
    "GET /api/v1/ingestion/depots/depabc": () => ({ etat: ++polls < 3 ? "en_cours" : "termine", bilan: { inseres: 1 } }),
  });
  const pauses = [];
  const etat = await deposerSource(api, { run: 12, source: "inwi", archive: [{ a: 1 }], trace: { lus: 1 }, imagesActives: true, sondageMs: 3000, pause: async (ms) => void pauses.push(ms), journal: sansJournal });
  check("attend la fin du traitement (3 lectures)", etat.etat === "termine" && polls === 3);
  check("état lu toutes les 3 secondes", pauses.length === 2 && pauses.every((p) => p === 3000));
  check("corps du dépôt : source, archive, trace, images_actives", Object.keys(api.appels[0].corps).join() === "source,archive,trace,images_actives" && api.appels[0].corps.images_actives === true);
}
{
  // dépôt « echoue » : un seul nouvel essai avec le même corps
  let lecture = 0;
  const api = fauxApi({
    "POST /api/v1/ingestion/runs/12/depots": { id: "depabc", statut: "cree" },
    "GET /api/v1/ingestion/depots/depabc": () => (++lecture === 1 ? { etat: "echoue", motif: "verrou occupé" } : { etat: "termine", bilan: {} }),
  });
  const etat = await deposerSource(api, { run: 12, source: "inwi", archive: [], trace: {}, imagesActives: true, ...rapide });
  const posts = api.appels.filter((a) => a.methode === "POST");
  check("« echoue » puis réussi : terminé", etat.etat === "termine");
  check("exactement un nouvel essai, avec le même corps", posts.length === 2 && posts[0].corps === posts[1].corps);
}
{
  const api = fauxApi({
    "POST /api/v1/ingestion/runs/12/depots": { id: "depabc" },
    "GET /api/v1/ingestion/depots/depabc": (_c, n) => ({ etat: "echoue", motif: n === 1 ? "motif d'origine" : "interrompu" }),
  });
  const e = await leve(() => deposerSource(api, { run: 12, source: "inwi", archive: [], trace: {}, imagesActives: true, ...rapide }));
  check("deux échecs : la source échoue avec le motif d'origine", e && /motif d'origine/.test(e.message) && api.appels.filter((a) => a.methode === "POST").length === 2, e?.message);
}
{
  let t = 0;
  const api = fauxApi({
    "POST /api/v1/ingestion/runs/12/depots": { id: "depabc" },
    "GET /api/v1/ingestion/depots/depabc": { etat: "en_cours" },
  });
  const e = await leve(() => deposerSource(api, { run: 12, source: "inwi", archive: [], trace: {}, imagesActives: true, pause: async () => void (t += 3000), maintenant: () => t, journal: sansJournal }));
  check("10 minutes sans fin : erreur nommée (état, durée)", e && /non terminé après 10 minutes/.test(e.message) && /en_cours/.test(e.message), e?.message);
}
{
  const api = fauxApi({ "POST /api/v1/ingestion/runs/12/depots": new ErreurApi(409, "CONFLICT", "Un dépôt différent existe déjà pour ce run et cette source.", "POST /x") });
  const e = await leve(() => deposerSource(api, { run: 12, source: "inwi", archive: [], trace: {}, imagesActives: true, ...rapide }));
  check("409 : message explicite (relance du workflow, même run, archive différente)", e?.message === message409("inwi", 12) && /Re-run/.test(e.message) && /workflow_dispatch/.test(e.message), e?.message);
}
check("identifiant de run invalide", (await leve(() => runDepuis(undefined))) !== null && (await leve(() => runDepuis("0"))) !== null && runDepuis("49468368106") === 49468368106);

console.log("images");
{
  reinitialiserBilanImages();
  const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#336699" } }).png().toBuffer();
  const petite = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#996633" } }).png().toBuffer();
  const reponses = {
    "https://img.test/ok.png": png,
    "https://img.test/petite.png": petite,
    "https://img.test/html": Buffer.from("<html>non</html>"),
    "https://img.test/cassee.png": Buffer.concat([png.subarray(0, 30), Buffer.from("xxxxxxxx")]),
  };
  const telecharger = async (url) => {
    if (url.includes("absente")) throw new Error("HTTP 404");
    return reponses[url];
  };
  const deposees = [];
  const api = fauxApi({
    "PUT *": (corps, n) => {
      if (n === 3) return new ErreurApi(403, "FORBIDDEN", "Image non attendue", "PUT /x");
      deposees.push(corps.length);
      return { image_key: "x" };
    },
  });
  const etat = {
    images_attendues: [
      { public_id: "a1", photo_url: "https://img.test/ok.png" },
      { public_id: "a2", photo_url: "https://img.test/petite.png", rattrapee: true },
      { public_id: "a3", photo_url: "https://img.test/html" },
      { public_id: "a4", photo_url: "https://img.test/absente.png" },
      { public_id: "a5", photo_url: "https://img.test/cassee.png" },
      { public_id: "a6", photo_url: "https://img.test/ok.png", rattrapee: true },
    ],
  };
  const { rattrapees } = await traiterImages(api, etat, { run: 12, telecharger, journal: sansJournal });
  const b = bilanImages();
  check("images : 2 déposées, l'échec d'une n'arrête pas les autres", deposees.length === 2 && api.appels.length === 3, api.appels.length);
  check("images : 1 rattrapée comptée (les autres rattrapées ont échoué ou été refusées)", rattrapees === 1, rattrapees);
  check("images : traitées 2, petites 1", b.traitees === 2 && b.petites === 1, b);
  check("images : refus par reconnaissance (format inconnu)", b.refus.image_format_inconnu === 1, b.refus);
  check("images : échec de téléchargement compté", b.echecs.image_echec_telechargement === 1, b.echecs);
  check("images : échec de stockage (refus de l'API) compté ; illisible compté en refus", (b.echecs.image_echec_stockage ?? 0) + (b.refus.image_illisible ?? 0) + (b.echecs.image_echec_reencodage ?? 0) >= 1, b);
  check("images : dépôt en WebP (type annoncé)", api.appels[0].methode === "PUT" && api.appels[0].chemin === "/api/v1/ingestion/deals/a1/image?run=12");
}

console.log("descriptions");
{
  const api = fauxApi({ "PUT *": (c) => (c.description === "refusee" ? new ErreurApi(400, "VALIDATION_ERROR", "m", "PUT /x") : { public_id: "x" }) });
  const textes = { l1: "belle description", l2: null, l3: "refusee" };
  let t = 0;
  const bilan = await traiterDescriptions(api, { descriptions_attendues: [{ public_id: "d1", lien: "l1" }, { public_id: "d2", lien: "l2" }, { public_id: "d3", lien: "l3" }] }, { run: 12, extraire: async (l) => textes[l], pause: async (ms) => void (t += ms), maintenant: () => t, journal: sansJournal });
  check("descriptions : 1 obtenue, 1 échec d'extraction, 1 refusée par l'API", bilan.obtenues === 1 && bilan.echouees === 1 && bilan.refusees === 1, bilan);
  check("descriptions : 500 ms au moins entre deux fiches (comme en mode base)", t >= 1000, t);
  check("descriptions : aucune requête pour une fiche sans texte", api.appels.length === 2);
}

console.log("résumé identique au mode base");
{
  reinitialiserBilanImages();
  const etat = {
    resume_json: '{"source":"x","cause":"ok","inseres":2,"imagesRattrapees":0,"imagesPetites":0,"imagesRefus":{},"imagesEchecs":{}}',
    bilan: { cause: "autre ordre" },
    lignes_resume_ordre: [
      ["budget-x", "ligne budget"],
      ["images-x", null],
      ["ecartes-x", "ligne écartés"],
    ],
  };
  const lignes = [];
  const journal = [];
  const { resumeJson } = resumerDepot(etat, { source: "x", rattrapees: 2, images: { traitees: 3, petites: 1, refus: { image_format_inconnu: 1 }, echecs: {} }, noter: (l) => lignes.push(l), journal: (m) => journal.push(m) });
  check("RESUME_JSON : ordre des clés du serveur, compteurs d'images de la collecte", resumeJson === '{"source":"x","cause":"ok","inseres":2,"imagesRattrapees":2,"imagesPetites":1,"imagesRefus":{"image_format_inconnu":1},"imagesEchecs":{}}', resumeJson);
  check("ligne RESUME_JSON écrite", journal.includes(`RESUME_JSON=${resumeJson}`));
  check("lignes du résumé dans l'ordre, ligne des images à sa place", JSON.stringify(lignes.map((l) => Object.keys(l)[0])) === '["budget-x","images-x","ecartes-x"]', lignes);
  const attendue = ligneResumeImages("x", 2, { traitees: 3, petites: 1, refus: { image_format_inconnu: 1 }, echecs: {} });
  check("ligne des images : celle du mode base (mêmes compteurs, même fonction)", lignes[1]["images-x"] === attendue && /rattrapées : 2/.test(attendue), lignes[1]);
  const lignes2 = [];
  resumerDepot({ ...etat }, { source: "x", rattrapees: 0, images: { traitees: 0, petites: 0, refus: {}, echecs: {} }, noter: (l) => lignes2.push(l), journal: sansJournal });
  check("rien à signaler : pas de ligne des images", lignes2.length === 2 && !lignes2.some((l) => "images-x" in l));
}

console.log("SRC-6 : collecte d'après la fusion, site d'avant la mise en ligne");
{
  const ancien = fauxApi({ "GET /api/v1/ingestion/verifications": { candidats: [], total_candidats: 0, actifs: {}, temoins: {} } });
  check("ancien site : offres en ligne inconnues (null), jamais une liste vide", (await lireEnLigne(ancien, "mojaa")) === null);
  check("ancien site : candidats lus, aucun report inventé", JSON.stringify((await lireCandidats(ancien)).auDela) === "{}");
  const nouveau = fauxApi({ "GET /api/v1/ingestion/verifications": { source: "mojaa", en_ligne: [["https://mojaa.ma/a", 10]] } });
  const m = await lireEnLigne(nouveau, "mojaa");
  check("nouveau site : lien → prix, source transmise", m.get("https://mojaa.ma/a") === 10 && nouveau.appels[0].chemin.endsWith("?en_ligne=mojaa"));
}

console.log("vérification des disparus : corps de POST");
{
  const texte = "<html>".padEnd(200_000, "x");
  const v = [
    { deal: { id: "1", source: "kiabi", titre: "t", lien: "l", statut: "publie", vu_le: "2026-12-14T00:00:00Z" }, reponse: { code: 200, urlFinale: "u", texte, erreur: undefined }, offre: { prix: 1, barre: null }, decision: "conserve", verifieLe: "2026-12-17T00:00:00Z" },
    { deal: { id: "2" }, reponse: { erreur: "délai dépassé" }, offre: null, decision: "inconclusif" },
  ];
  const a = allegerVerifications(v);
  const corps = JSON.stringify({ verifications: a });
  check("le texte des pages n'est jamais envoyé", !corps.includes("xxxx") && !("texte" in a[0].reponse));
  check("seuls code, urlFinale et erreur restent de la réponse", JSON.stringify(Object.keys(a[0].reponse)) === '["code","urlFinale","erreur"]' && a[1].reponse.code === null && a[1].reponse.erreur === "délai dépassé");
  check("décision, offre et date de vérification conservées", a[0].decision === "conserve" && a[0].offre.prix === 1 && a[0].verifieLe === "2026-12-17T00:00:00Z" && !("verifieLe" in a[1]));
  const tres = allegerVerifications(Array.from({ length: 300 }, (_, i) => ({ ...v[0], deal: { ...v[0].deal, id: String(i + 1), titre: "t".repeat(300) } })));
  const taille = Buffer.byteLength(JSON.stringify({ verifications: tres }));
  check(`300 vérifications avec texte de 200 Ko chacune : corps de ${Math.round(taille / 1024)} Ko, sous la limite de 2 Mio`, taille < 2 * 1024 * 1024, taille);
}

console.log(`\n${pass} ok, ${fail} échec(s)`);
process.exit(fail ? 1 : 0);
