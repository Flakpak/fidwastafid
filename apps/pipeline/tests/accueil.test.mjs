// SOLDES-2 (amendement 75) — accueil des enseignes : textes relevés, page liée, refus, pages vides, parité hors fenêtre.
// Pages réelles réduites (fixtures/accueil) ; Mobilia et Kiabi : accueil reconstitué, libellés réels de l'audit du 16/12.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACCUEILS, accueilNonLu, editionsPossibles, estApparu, evaluerEnseigne, suivreAccueil, validerEvenements } from "@fidwastafid/ingestion/lib/evenements.mjs";
import { creerClient } from "@fidwastafid/robot";
import { accueilPrevu, avecAccueil, completerTrace, creerPagesLues, creerTempsAccueils, INCIDENTS_ACCUEIL, libellesAccueil, lireAccueil } from "../_lib/accueil.mjs";
import { analyserIncidents, ETAPES_SOURCES, evaluerSources, LIMITE_DISCORD, separerEditions } from "../_lib/messageFinRun.mjs";
import { rattraper, tempsAccueilMs } from "../rattraper.mjs";
import { DELAIS_PAR_SITE, DISPARUE, lireIncidents } from "../robots.mjs";
import { noterPages } from "../scraper-src5.mjs";
import { cheminTrace, ecrireArchiveEtTrace, lireTrace } from "../_lib/traceScraper.mjs";

let echecs = 0;
function check(nom, condition, detail) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!condition) echecs++;
}
const JOUR = "2027-01-05";
const editions = editionsPossibles(JOUR);
const muet = () => {};
const fixture = (nom) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures/accueil", `${nom}.html`), "utf8");
const menu = Array.from({ length: 12 }, (_, i) => `<li><a href="/rayon-${i}">Rayon de la boutique numéro ${i}</a></li>`).join("");
const page = (corps) => `<html><head><title>Soldes d'hiver 2027</title></head><body><ul>${menu}</ul>${corps}</body></html>`;
const lus = (corps) => libellesAccueil(page(corps), "https://boutique.ma/", editions);
/** Réseau simulé derrière le vrai client du robot : { chemin: corps | { statut, entetes } }. */
function reseau(reponses) {
  const urls = [];
  const envoyer = async (url) => {
    const u = new URL(url);
    if (u.pathname === "/robots.txt") return new Response(reponses.robots ?? "", { status: 200 });
    urls.push(url);
    const r = reponses[u.pathname];
    if (r === undefined) return new Response("", { status: 404 });
    return typeof r === "string" ? new Response(r, { status: 200 }) : new Response(r.corps ?? "", { status: r.statut, headers: r.entetes });
  };
  const client = ({ observateur, horloge, budgetMs }) => creerClient({ envoyer, essaiSansSignature: true, observateur, budgetMs, horloge: { ...horloge, dormir: async () => {} } });
  return { urls, client };
}
const produit = (hote, i, promo = true) => ({ titre: `Produit ${i}`, prix: 70, prixNormal: promo ? 100 : 70, lien: `https://${hote}/products/p${i}` });

console.log("SOLDES-2 — table des accueils");
check("29 sources, les mêmes que le pipeline", Object.keys(ACCUEILS).sort().join() === Object.keys(ETAPES_SOURCES).sort().join(), Object.keys(ACCUEILS).length);
check("sans accueil : la raison est donnée", Object.values(ACCUEILS).every((a) => a.url || a.raison));

console.log("SOLDES-2 — textes visibles");
{
  const s = libellesAccueil(fixture("skechers"), "https://skechers.ma/", editions);
  check("Skechers (page réelle) : « SOLDE D'HIVER », saison, sans lien", JSON.stringify(s) === JSON.stringify([{ libelle: "SOLDE D'HIVER", url: null, nature: "saison" }]), s);
  check("Gobébé (page réelle) : « super-soldes » n'est que dans une adresse, aucun libellé", libellesAccueil(fixture("gobebe"), "https://gobebe.ma/", editions).length === 0);
  check("King Jouet (page réelle) : aucun libellé", libellesAccueil(fixture("king-jouet"), "https://king-jouet.ma/", editions).length === 0);
  check("Le Mobilier : « Solde! » permanent, aucun libellé", lus("<span class='sale'>Solde!</span><a href='/399-promotions'>Promotions</a>").length === 0);
  check("image, description, titre d'onglet, script, élément caché : jamais lus", lus(`<img alt="Soldes d'hiver"><a href="/x" title="Soldes d'hiver"><img src="/soldes-hiver.jpg"></a><script>"Soldes d'hiver"</script><p hidden>Soldes d'hiver</p><div style="display: none">Soldes d'hiver</div>`).length === 0);
  check("texte long : ignoré", lus(`<p>Les Soldes d'hiver arrivent chez nous et nous vous proposons une sélection de produits pour toute la famille</p>`).length === 0);
  const m = lus(`<div><a href="/collections/soldes?x=1#haut"><b>Soldes d'hiver</b></a></div><p>Soldes d’hiver !</p><a href="https://autre.ma/s">SOLDES</a><a href="/">Soldes 2027</a>`);
  check("lien le plus proche ; doublon de casse et de ponctuation réuni ; autre site et accueil : sans lien ; édition d'abord", JSON.stringify(m.map((l) => [l.nature, l.url])) === JSON.stringify([["edition", null], ["saison", "https://boutique.ma/collections/soldes?x=1"], ["generique", null]]), m);
  const mojaa = lus(`<nav><ul><li><a href="/collections/essentiels-d-hiver">Essentiels d’Hiver</a></li><li><a href="/collections/sports">Sports</a></li><li><a href="/collections/outlet">Soldes</a></li></ul></nav><div><span><a href="/h">Hiver</a> <a href="/s">Soldes</a></span></div><ul><li>Hiver</li><li>Soldes</li></ul>`);
  check("Mojaa (menu réel, essai du 29/12) : les entrées d'un menu ne forment jamais un libellé", mojaa.length === 1 && mojaa[0].nature === "generique" && mojaa[0].url === "https://boutique.ma/collections/outlet", mojaa);
  check("titre d'un produit : pas une annonce", lus(`<a href="/products/pull">Pull Soldes d'hiver</a><a href="/produit/sac/">Soldes : sac</a>`).length === 0);
  check("page vide ou sans liens : null, pas « aucun libellé »", libellesAccueil("<html><body><div id=root></div></body></html>", "https://x.ma/", editions) === null && libellesAccueil(`<body>${"maintenance ".repeat(40)}</body>`, "https://x.ma/", editions) === null);
}

console.log("SOLDES-2 — lecture, page liée, refus");
{
  const releves = Array.from({ length: 30 }, (_, i) => produit("mobilia.ma", i, i < 5));
  const accueil = page(`<a href="https://mobilia.ma/collections/soldes">PROFITEZ DE NOS SOLDES JUSQU’À -70 %</a>`);
  let r = reseau({ "/": accueil, "/collections/soldes/products.json": JSON.stringify({ products: Array.from({ length: 12 }, (_, i) => ({ handle: `p${i}` })).concat({ handle: "inconnu" }) }) });
  let a = await lireAccueil("mobilia", { releves, jour: JOUR, client: r.client, journal: muet });
  check("Mobilia : page liée lue en une requête, seuls les produits de la collecte", a.lecture === "complete" && a.libelles.length === 1 && a.libelles[0].produits.length === 12 && r.urls.length === 2, [a, r.urls]);
  check("champ accepté par le serveur", validerEvenements({ version: 1, lecture: "complete", pages: [], etiquettes: [], accueil: a }).accueil === a);

  r = reseau({ "/": page(`<a href="/collections/soldes-1">SOLDES</a><a href="/collections/h">Soldes : Jusqu'à -50 % (homme)</a>`) });
  const pages = ["soldes-1", "h"].map((h) => ({ url: `https://kiabi.ma/collections/${h}`, produits: ["https://kiabi.ma/products/p1"] }));
  a = await lireAccueil("kiabi", { releves: [produit("kiabi.ma", 1)], pages, jour: JOUR, client: r.client, journal: muet });
  check("Kiabi : pages déjà lues par la collecte, aucune requête de plus", a.lecture === "complete" && a.libelles.length === 2 && a.libelles.every((l) => l.produits.length === 1) && r.urls.length === 1, [a, r.urls]);

  r = reseau({ "/": page(`<a href="/collections/a">Soldes d'hiver</a><a href="/collections/b">SOLDES</a>`) });
  a = await lireAccueil("mobilia", { releves, jour: JOUR, client: r.client, journal: muet });
  check("page liée en 404 : lecture partielle, une seule page liée demandée", a.lecture === "partielle" && a.libelles.length === 2 && r.urls.length === 2, [a, r.urls]);

  r = reseau({ "/": page("<h2>Soldes d'hiver</h2>") });
  a = await lireAccueil("gobebe", { releves: [produit("gobebe.ma", 1), produit("gobebe.ma", 2, false)], jour: JOUR, client: r.client, journal: muet });
  check("sans lien : les offres de la page de promotions de l'enseigne", a.libelles[0].produits.join() === "https://gobebe.ma/products/p1" && a.libelles[0].page === "https://gobebe.ma/", a);

  for (const [nom, reponse] of [["401", { statut: 401 }], ["403", { statut: 403 }], ["429 (Retry-After 0 compris)", { statut: 429, entetes: { "retry-after": "0" } }], ["429 sans délai", { statut: 429 }], ["503", { statut: 503 }], ["défi", { statut: 200, corps: "x", entetes: { "cf-mitigated": "challenge" } }]]) {
    r = reseau({ "/": reponse });
    a = await lireAccueil("gobebe", { releves: [], jour: JOUR, client: r.client, journal: muet });
    check(`${nom} : une seule requête, lecture en échec, rien ne lève`, a.lecture === "echec" && r.urls.length === 1, [a, r.urls]);
  }
  r = reseau({ robots: "User-agent: *\nDisallow: /", "/": page("") });
  a = await lireAccueil("gobebe", { releves: [], jour: JOUR, client: r.client, journal: muet });
  check("robots.txt interdit : aucune requête", a.lecture === "echec" && r.urls.length === 0, a);
  r = reseau({ "/": "<html><body></body></html>" });
  a = await lireAccueil("gobebe", { releves: [], jour: JOUR, client: r.client, journal: muet });
  check("accueil vide : échec, jamais « plus de soldes »", a.lecture === "echec" && a.motif.startsWith("accueil vide (26 caractères reçus"), a);
  const attente = (o) => creerClient({ envoyer: async () => new Response("User-agent: *\nCrawl-delay: 60"), essaiSansSignature: true, horloge: o.horloge, budgetMs: 0 });
  a = await lireAccueil("skechers", { releves: [], jour: JOUR, debut: Date.now() - 340_000, client: attente, journal: muet });
  check("Skechers : plus le temps d'attendre 60 s, accueil laissé, sans dormir", a.lecture === "echec" && a.motif.includes("temps manquant"), a);
}

console.log("SOLDES-2 — avec REPRISE-1 (amendement 76)");
{
  // Client réel, dossier de run réel, horloge et réseau simulés.
  const dossier = mkdtempSync(join(tmpdir(), "accueil-76-"));
  const avant = process.env.RUNNER_TEMP;
  const sans = () => Object.assign(new Error("délai"), { name: "TimeoutError" });
  const monter = (reponse) => {
    process.env.RUNNER_TEMP = mkdtempSync(join(dossier, "run-"));
    const urls = [];
    const attentes = [];
    const client = ({ horloge, ...o }) => creerClient({ ...o, essaiSansSignature: true, delaiMinMs: 0, horloge: { maintenant: horloge.maintenant, dormir: async (ms) => void attentes.push(ms) }, envoyer: async (url) => (urls.push(url), reponse(url)) });
    return { client, urls, attentes, dossier: process.env.RUNNER_TEMP };
  };
  try {
    const muetRobots = (url) => { if (url.endsWith("/robots.txt")) throw sans(); return new Response(page("")); };
    let m = monter(muetRobots);
    let a = await lireAccueil("gobebe", { releves: [], jour: JOUR, client: m.client, journal: muet });
    check("robots.txt sans réponse : une seule tentative, aucune attente", a.lecture === "echec" && a.motif.includes("robots.txt injoignable") && m.urls.length === 1 && m.attentes.length === 0, [a, m.urls, m.attentes]);
    m = monter(muetRobots);
    await lireAccueil("gobebe", { releves: [], jour: JOUR, client: m.client, journal: muet, plafondAttentesRobotsMs: 600_000 });
    check("essai GitHub seulement : seconde tentative deux minutes plus tard", m.urls.length === 2 && m.attentes.some((ms) => ms === 120_000), [m.urls, m.attentes]);

    m = monter((url) => (url.endsWith("/robots.txt") ? new Response("") : new Response("<title>Access denied</title>error code: 1009", { status: 403 })));
    a = await lireAccueil("gobebe", { releves: [], jour: JOUR, client: m.client, journal: muet });
    check("accueil refusé : la cause est gardée dans le motif", a.lecture === "echec" && a.motif === "HTTP 403, pays", a);
    const lignes = readFileSync(join(m.dossier, "fidwastafid-robots", INCIDENTS_ACCUEIL), "utf8");
    check("cause écrite dans le fichier des accueils, rien dans celui de la collecte", lignes.includes('"type":"cause"') && lireIncidents(m.dossier).length === 0);
    const jugee = (incidents) => evaluerSources({ attendues: ["gobebe"], lignes: [{ source: "gobebe", cause: "ok", inseres: 3, interrompu: false }], incidents: analyserIncidents(incidents) })[0];
    check("message de fin : source ok, aucun refus ; les mêmes incidents dans la collecte l'auraient rendue dégradée", jugee(lireIncidents(m.dossier)).statut === "ok" && jugee(lireIncidents(m.dossier)).refus === 0 && jugee(lignes.trim().split("\n").map((l) => JSON.parse(l))).statut === "degrade");

    // « attendus » traverse le lecteur qui note les pages : une fiche disparue n'est pas un refus.
    const c = creerClient({ essaiSansSignature: true, delaiMinMs: 0, envoyer: async (url) => (url.endsWith("/robots.txt") ? new Response("") : new Response("disparue", { status: 404 })) });
    const vus = [];
    const lire = noterPages(async (url, accept, attendus) => (await c.requeter(url, { headers: { Accept: accept }, attendus })).text(), { noter: (url) => vus.push(url) });
    await lire("https://ma.puma.com/sneakers/1.html", "text/html", DISPARUE);
    check("fiche disparue (404 attendu) : aucune cause de refus, page notée", c.constats.length === 0 && vus.length === 1, c.constats);
    await lire("https://ma.puma.com/290-promos", "text/html");
    check("404 non attendu : cause gardée, comme avant", c.constats.length === 1);
  } finally {
    if (avant === undefined) delete process.env.RUNNER_TEMP;
    else process.env.RUNNER_TEMP = avant;
    rmSync(dossier, { recursive: true, force: true });
  }
}

console.log("SOLDES-2 — temps des accueils, plafonné par job");
{
  const dossier = mkdtempSync(join(tmpdir(), "accueil-temps-"));
  try {
    check("nouvelles-enseignes (60 s) : King Jouet a ses 15 s", creerTempsAccueils({ ACCUEILS_MAX_S: "60" }).delai() === 15_000);
    const env = { ACCUEILS_MAX_S: "12", RUNNER_TEMP: dossier };
    const t = creerTempsAccueils(env);
    check("une page : la moitié du temps au plus, 15 s au plus", t.delai() === 6000 && creerTempsAccueils({ ACCUEILS_MAX_S: "180" }).delai() === 15_000 && creerTempsAccueils({}).delai() === 15_000);
    t.prendre(6000);
    check("partagé entre les étapes du job", creerTempsAccueils(env).reste() === 6000);
    creerTempsAccueils(env).prendre(5500);
    const r = reseau({ "/": page("<b>Soldes d'hiver</b>") });
    const a = await lireAccueil("gobebe", { releves: [], jour: JOUR, client: r.client, journal: muet, temps: creerTempsAccueils(env) });
    check("temps épuisé : aucune requête, accueil laissé pour ce jour", a.lecture === "echec" && a.motif === "temps des accueils épuisé pour ce job" && r.urls.length === 0, a);
    check("valeur illisible : aucun accueil, jamais un temps illimité", creerTempsAccueils({ ACCUEILS_MAX_S: "x" }).reste() === 0);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

console.log("SOLDES-2 — accueil déjà lu par la collecte");
{
  const p = creerPagesLues("skechers");
  p.noter("https://skechers.ma/promotions/", `<a href="https://skechers.ma/produit/a/">A</a>`);
  p.noter("https://skechers.ma/promotions/page/2/", `<a href="https://skechers.ma/produit/b/">B</a>`);
  p.noter("https://skechers.ma/hommes/", `<a href="https://skechers.ma/produit/c/">C</a>`);
  p.noter("https://skechers.ma/", fixture("skechers"));
  const r = reseau({});
  const releves = ["a", "b", "c"].map((x) => ({ titre: x, prix: 1, prixNormal: 2, lien: `https://skechers.ma/produit/${x}/` }));
  const a = await lireAccueil("skechers", { releves, lues: p.lues, jour: JOUR, client: r.client, journal: muet });
  check("aucune requête ; libellé sans lien : produits de /promotions/ seulement", r.urls.length === 0 && a.libelles[0].produits.length === 2 && a.libelles[0].page === "https://skechers.ma/promotions/", [a, r.urls]);
}

console.log("SOLDES-2 — avec RATTRAPAGE-1 (amendement 77)");
{
  const dossier = mkdtempSync(join(tmpdir(), "rattrapage-accueil-"));
  const avant = process.env.RUNNER_TEMP;
  const maxAvant = process.env.ACCUEILS_MAX_S;
  process.env.RUNNER_TEMP = dossier;
  process.env.ACCUEILS_MAX_S = "60";
  const env = { CONTROLE_CLE_EXIGE: "oui" };
  const page60 = page("<b>Soldes d'hiver</b>");
  try {
    // a. Plafond du job et heure de fin.
    const t = (o) => creerTempsAccueils({ ACCUEILS_MAX_S: "60", ...o });
    check("a. heure de fin passée : plus aucun accueil", t({ ACCUEILS_FIN: String(Date.now() - 1) }).reste() === 0);
    check("a. heure de fin proche : le temps restant, jamais plus", t({ ACCUEILS_FIN: String(Date.now() + 5000) }).reste() <= 5000 && t({ ACCUEILS_FIN: String(Date.now() + 5000) }).delai() <= 5000);
    check("a. sans heure de fin, ou loin d'elle : le plafond du job seul", t({}).reste() === 60_000 && t({ ACCUEILS_FIN: String(Date.now() + 600_000) }).reste() === 60_000);
    check("a. heure illisible : aucun accueil, jamais un temps illimité", t({ ACCUEILS_FIN: "x" }).reste() === 0);

    // b. Délais par site transmis au client des accueils, mesurés sur le client réel.
    let options = null;
    const attentes = [];
    const client = (o) => {
      options = o;
      let heure = 1e6;
      return creerClient({ ...o, cleSignature: undefined, essaiSansSignature: true, envoyer: async (u) => new Response(String(u).endsWith("/robots.txt") ? "" : page60), horloge: { maintenant: () => heure, dormir: async (ms) => { attentes.push(ms); heure += ms; } } });
    };
    await lireAccueil("gobebe", { releves: [], jour: JOUR, client, journal: muet });
    check("b. gobebe.ma : deux secondes entre deux requêtes, accueil compris", options?.delaisParSite === DELAIS_PAR_SITE && attentes.length > 0 && Math.min(...attentes) === 2000 && Math.max(...attentes) === 2000, attentes);

    // c et d. Vraie boucle du rattrapage, vraie lecture de l'accueil, aucune requête.
    const jouer = async (etatAccueil, { collecteMuette = false, limite = Date.now() + 600_000 } = {}) => {
      const lectures = [];
      const appels = [];
      let trace = null;
      const d = mkdtempSync(join(dossier, "job-"));
      const executer = async (args, delai, plus) => {
        appels.push({ script: args[0], delai, plus, args });
        if (args[0].startsWith("scraper-")) return collecteMuette ? { code: 1, sortie: "" } : { code: 0, sortie: "→ Archive : extractions/x_gobebe.json\n" };
        if (args[0] === "insert-deals.mjs") {
          const lire = async (u) => {
            lectures.push(u);
            if (etatAccueil === "panne") throw new Error("HTTP 503");
            return page60;
          };
          trace = await avecAccueil("gobebe", { releves: [] }, { env, jour: JOUR, actif: true, lire, journal: muet });
        }
        return { code: 0, sortie: "" };
      };
      if (collecteMuette) { mkdirSync(join(d, "fidwastafid-robots"), { recursive: true }); writeFileSync(join(d, "fidwastafid-robots", "incidents.jsonl"), JSON.stringify({ type: "injoignable", detail: "https://gobebe.ma/robots.txt (délai dépassé, injoignable deux fois)" }) + "\n"); }
      const r = await rattraper({ aLire: [{ source: "gobebe" }], limite, machine: { fournisseur: "Azure", region: "westus2" }, dossier: d, executer, lireArchive: () => [{}] });
      return { r, lectures, appels, trace };
    };
    let j = await jouer("lu");
    check("c. source rattrapée : accueil lu une seule fois, à l'insertion", j.r.resultats.gobebe === "rattrapee" && j.lectures.join() === "https://gobebe.ma/" && j.trace.evenements.accueil.lecture === "complete", j);
    const insertion = j.appels.find((a) => a.script === "insert-deals.mjs");
    check("d. l'insertion garde ses deux minutes, le temps de l'accueil en plus", insertion.delai > 600_000 + 120_000 && insertion.delai <= 600_000 + 120_000 + 75_000 && tempsAccueilMs({}) === 0, insertion.delai);
    check("a. la lecture et l'insertion reçoivent l'heure de fin des accueils, 30 s avant la limite", j.appels.filter((a) => /^(scraper|insert)/.test(a.script)).every((a) => Number(a.plus.ACCUEILS_FIN) > Date.now() + 560_000 && Number(a.plus.ACCUEILS_FIN) < Date.now() + 570_001));
    j = await jouer("panne");
    check("d. accueil en échec : la source reste « rattrapée », son dépôt part", j.r.ok && j.r.resultats.gobebe === "rattrapee" && j.trace.evenements.accueil.lecture === "echec" && j.lectures.length === 1, j);
    j = await jouer("lu", { collecteMuette: true });
    check("c. source toujours muette : aucun accueil demandé, échec « injoignable » enregistré", j.r.resultats.gobebe === "muette" && j.lectures.length === 0 && j.appels.at(-1).args.join().endsWith("gobebe,injoignable"), j);
    // Muette le 1er et le 2 : lue le 0. Rien n'est cité au 3 avant la fin de la journée ; au 4, trois jours pleins sont passés.
    const etat = { luLe: "2027-01-10", suiviDepuis: "2027-01-05" };
    check("c. toujours muette : comptée « accueil non lu » dans la règle des 3 jours, jamais avant la fin du troisième", !accueilNonLu(etat, "2027-01-13", { jourCompte: false }) && accueilNonLu(etat, "2027-01-14", { jourCompte: false }));
  } finally {
    if (avant === undefined) delete process.env.RUNNER_TEMP; else process.env.RUNNER_TEMP = avant;
    if (maxAvant === undefined) delete process.env.ACCUEILS_MAX_S; else process.env.ACCUEILS_MAX_S = maxAvant;
    rmSync(dossier, { recursive: true, force: true });
  }
}

console.log("SOLDES-2 — parité : rien à lire, trace inchangée");
{
  const env = { CONTROLE_CLE_EXIGE: "oui" };
  const trace = { lus: 1, plafondAtteint: false, interrompu: false, enseigne: "gobebe", releves: [produit("gobebe.ma", 1)], partielCrawlDelay: false, crawlDelayS: null };
  const interdit = () => { throw new Error("aucune lecture attendue"); };
  const o = { env, jour: JOUR, lire: interdit, journal: muet };
  check("interrupteur coupé", (await avecAccueil("gobebe", trace, { ...o, actif: false })) === trace && !accueilPrevu("gobebe", { jour: JOUR, actif: false }));
  check("hors fenêtre (25/12, 01/03)", (await avecAccueil("gobebe", trace, { ...o, jour: "2026-12-25", actif: true })) === trace && (await avecAccueil("gobebe", trace, { ...o, jour: "2027-03-01", actif: true })) === trace);
  check("hors d'un workflow de collecte", (await avecAccueil("gobebe", trace, { ...o, env: {}, actif: true })) === trace);
  for (const s of ["bringo-casablanca", "biougnach", "inwi"]) check(`${s}, sans accueil utile : aucune lecture, collecte inchangée`, (await avecAccueil(s, trace, { ...o, actif: true })) === trace);
  const dossier = mkdtempSync(join(tmpdir(), "accueil-"));
  try {
    const fichier = join(dossier, "2027-01-05_06-00_gobebe.json");
    ecrireArchiveEtTrace(fichier, [], trace);
    const avant = readFileSync(cheminTrace(fichier), "utf8");
    await completerTrace("gobebe", fichier, lireTrace(fichier), { ...o, actif: false });
    check("fichier de trace identique octet pour octet, marquage coupé", readFileSync(cheminTrace(fichier), "utf8") === avant);
    let lectures = 0;
    const lire = async () => (lectures++, page("<b>Soldes d'hiver</b>"));
    const t = await completerTrace("gobebe", fichier, lireTrace(fichier), { ...o, lire, actif: true });
    const encore = await completerTrace("gobebe", fichier, lireTrace(fichier), { ...o, lire, actif: true });
    check("étape relancée : accueil gardé dans la trace, jamais relu", lectures === 1 && JSON.stringify(encore.evenements) === JSON.stringify(t.evenements) && t.evenements.accueil.libelles.length === 1 && existsSync(fichier));
    check("le reste de la trace ne change pas", JSON.stringify({ ...t, evenements: undefined }) === JSON.stringify({ ...lireTrace(fichier), evenements: undefined }));
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

console.log("SOLDES-2 — suivi d'un jour à l'autre");
{
  const lu = (jour, libelles, lecture = "complete") => ({ source: "skechers", jour, lecture, libelles: libelles.map((libelle) => ({ libelle, url: null, nature: "saison" })) });
  let s = suivreAccueil(null, lu("2027-01-02", ["SOLDE D'HIVER"]));
  check("premier jour : nouveau, pas « apparu »", s.nouveaux.length === 1 && !estApparu(s.etat, "SOLDE D'HIVER"));
  s = suivreAccueil(s.etat, lu("2027-01-02", ["SOLDE D'HIVER"]));
  check("même jour rejoué : aucune alerte", s.nouveaux.length === 0 && !s.termine);
  s = suivreAccueil(s.etat, lu("2027-01-03", ["Solde d’hiver !"]));
  check("même libellé, autre casse : aucune répétition, dates tenues", s.nouveaux.length === 0 && s.etat.libelles[0].premier === "2027-01-02" && s.etat.libelles[0].dernier === "2027-01-03");
  s = suivreAccueil(s.etat, lu("2027-01-04", []));
  check("disparu : terminé, une fois", s.termine && !suivreAccueil(s.etat, lu("2027-01-05", [])).termine);
  s = suivreAccueil(s.etat, lu("2027-01-06", ["SOLDE D'HIVER"]));
  check("revenu : toujours pas « apparu » (il était là à la première lecture)", !estApparu(s.etat, "SOLDE D'HIVER") && s.nouveaux.length === 0);

  s = suivreAccueil(null, lu("2027-01-02", []));
  s = suivreAccueil(s.etat, lu("2027-01-03", [], "echec"));
  check("échec : pas une disparition, pas une lecture", !s.termine && s.etat.luLe === "2027-01-02");
  s = suivreAccueil(s.etat, lu("2027-01-04", ["SOLDE D'HIVER"]));
  check("absent d'une lecture antérieure : « apparu »", s.nouveaux.length === 1 && estApparu(s.etat, "SOLDE D'HIVER"));
  const cites = [];
  for (const j of ["05", "06", "07", "08", "09"]) {
    s = suivreAccueil(s.etat, lu(`2027-01-${j}`, [], "echec"));
    if (s.citer) cites.push(j);
  }
  check("non lu 3 jours de suite : cité une fois, le 3e jour", cites.join() === "07", cites);
  let jamais = null;
  const c2 = [];
  for (const j of ["01", "02", "03", "04"]) {
    const x = suivreAccueil(jamais, lu(`2027-01-${j}`, [], "echec"));
    jamais = x.etat;
    if (x.citer) c2.push(j);
  }
  check("jamais lu : cité une fois, le 3e jour ; et le premier libellé lu ensuite n'est pas « apparu »", c2.join() === "03" && !estApparu(suivreAccueil(jamais, lu("2027-01-05", ["Soldes d'hiver"])).etat, "Soldes d'hiver"), c2);
}

console.log("SOLDES-2 — Skechers de bout en bout : bandeau absent la veille, puis apparu");
{
  const releves = Array.from({ length: 12 }, (_, i) => ({ titre: `P${i}`, prix: 75, prixNormal: 100, lien: `https://skechers.ma/produit/p${i}/` }));
  const liens = releves.map((r) => `<a href="${r.lien}">x</a>`).join("");
  const jourLu = async (nom, jour) => {
    const p = creerPagesLues("skechers");
    p.noter("https://skechers.ma/promotions/", liens);
    const a = await lireAccueil("skechers", { releves, lues: p.lues, jour, client: reseau({ "/": fixture(nom) }).client, journal: muet });
    return { a, lu: { source: "skechers", jour, lecture: a.lecture, libelles: a.libelles.map((l) => ({ ...l, nature: "saison" })) } };
  };
  const juger = (a, etat) => evaluerEnseigne({ edition: editions[0], pages: [], etiquettes: [], accueil: a.libelles.map((l) => ({ ...l, apparu: estApparu(etat, l.libelle) })), prix: new Map(), offres: new Map(a.libelles.flatMap((l) => l.produits).map((l, i) => [l, [String(i)]])) });
  const un = await jourLu("skechers", "2027-01-02");
  const s1 = suivreAccueil(null, un.lu);
  check("premier jour, bandeau déjà là : rien n'est marqué", un.a.libelles.length === 1 && !juger(un.a, s1.etat).enSoldes);
  const v = await jourLu("skechers-sans-bandeau", "2027-01-02");
  const s2 = suivreAccueil(suivreAccueil(null, v.lu).etat, (await jourLu("skechers", "2027-01-03")).lu);
  const r = juger(un.a, s2.etat);
  check("bandeau absent puis apparu : 12 offres de /promotions/ marquées, cas 1", v.a.libelles.length === 0 && r.enSoldes && r.cas === 1 && r.marques.size === 12, r);
}

console.log("SOLDES-2 — jugement (seuils inchangés)");
{
  const produits = Array.from({ length: 30 }, (_, i) => `p${i}`);
  const offres = new Map(produits.slice(0, 12).map((p, i) => [p, [String(i)]]));
  const prix = (baisses) => new Map(produits.map((p, i) => [p, { reference: 100, jour: i < baisses ? 70 : 100 }]));
  const juger = (libelle, apparu, baisses, o = offres) => evaluerEnseigne({ edition: editions[0], pages: [], etiquettes: [], accueil: [{ libelle, page: "https://skechers.ma/promotions/", apparu, produits }], prix: prix(baisses), offres: o });
  let r = juger("SOLDE D'HIVER", false, 0);
  check("Skechers, premier jour, prix inchangés : rien n'est marqué", !r.enSoldes && r.marques.size === 0, r);
  r = juger("SOLDE D'HIVER", true, 0);
  check("libellé apparu pendant la fenêtre : marqué, cas 1", r.enSoldes && r.cas === 1 && r.marques.size === 12, r);
  r = juger("SOLDE D'HIVER", false, 9);
  check("pas apparu mais 30 % de baisse : marqué, cas 2", r.enSoldes && r.cas === 2, r);
  check("générique, même apparu : baisse obligatoire", !juger("Super soldes", true, 0).enSoldes && juger("Super soldes", true, 9).cas === 2);
  check("moins de 10 offres : jamais en soldes", !juger("SOLDE D'HIVER", true, 0, new Map([...offres].slice(0, 9))).enSoldes);
}

console.log("SOLDES-2 — message Discord");
{
  const ligne = (i) => `🏷️ Soldes repérées : Enseigne ${i}, « ${"x".repeat(80)} ». Marquées sur la page des soldes : non. https://e${i}.ma/`;
  const { editions: m, reste } = separerEditions({ "edition-soldes-hiver-2027": "OUVERTE", ...Object.fromEntries(Array.from({ length: 28 }, (_, i) => [`edition-accueil-s${i}`, `${ligne(i)}\n${ligne(`${i}b`)}`])), autre: "z" });
  check("alertes regroupées, sous la limite, aucune ligne perdue ni coupée", m[0] === "OUVERTE" && m.length < 8 && m.every((t) => t.length <= LIMITE_DISCORD) && m.slice(1).flatMap((t) => t.split("\n")).length === 56 && m.slice(1).every((t) => t.split("\n").every((l) => l.endsWith(".ma/"))) && reste.join() === "z", m.map((t) => t.length));
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nTous les essais SOLDES-2 (accueil) passent.");
