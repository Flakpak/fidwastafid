// Lot CONF-1b (51ᵉ amendement) : sources retirées contrôlées chaque jour, alerte au retour seulement.
// Aucun réseau, aucune base, aucune requête vers une enseigne.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RefusRobots } from "../robots.mjs";
import { requetePage, parseProduits } from "../scraper-bestmark.mjs";
import { RECONNAISSANCE } from "../controler-sources-retirees.mjs";
import { controlerSource, decider, evaluerAccessibilite, messageRetour } from "../_lib/controleSourcesRetirees.mjs";
import { serieActuelle } from "../_lib/seriesSources.mjs";
import { NOMS_SOURCES_RETIREES, REQUETE_BESTMARK, SOURCES_RETIREES, estRetiree, sourcesASurveiller } from "../_lib/sourcesRetirees.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WORKFLOW = readFileSync(join(RACINE, ".github", "workflows", "pipeline-quotidien.yml"), "utf8");

const reponseBestmark = (items) => JSON.stringify({ data: { products: { total_count: items.length, items } } });
const produitBestmark = { name: "Tiroir de Caisse", sku: "S1", url_key: "tiroir-de-caisse", url_suffix: ".html", stock_status: "IN_STOCK", small_image: { url: "https://cdn/p.webp" }, price_range: { minimum_price: { regular_price: { value: 750 }, final_price: { value: 630 } } } };
const CARTE_DECATHLON = `<html><head><title>Promotions - Decathlon Maroc</title></head><body><article class="product-card"><h2>Tente 2 places</h2>
  <a href="/p/tente-2-places/_/R-p-123"><img src="https://contents.mediadecathlon.com/p.jpg"></a>
  <span data-testid="current-price">259,00 MAD</span><span data-testid="price-before-reduction"><span class="u-sr-only">Prix avant la réduction</span>299,00 MAD</span></article></body></html>`;
const DEF = Object.fromEntries(SOURCES_RETIREES.map((d) => [d.source, d]));

// ------------------------------------------------------------------
console.log("liste de référence des sources retirées");
check("bestmark et decathlon", NOMS_SOURCES_RETIREES.join() === "bestmark,decathlon");
check("chaque source retirée a son lecteur de produits", NOMS_SOURCES_RETIREES.every((n) => typeof RECONNAISSANCE[n] === "function") && Object.keys(RECONNAISSANCE).length === NOMS_SOURCES_RETIREES.length);
{
  const attendues = (WORKFLOW.match(/SOURCES_ATTENDUES: >-\n([\s\S]*?)\n\njobs:/)?.[1] ?? "").split(/[\s,]+/).filter(Boolean);
  check("aucune source à la fois retirée et attendue (SOURCES_ATTENDUES)", attendues.length === 18 && !attendues.some(estRetiree));
}
check("requête Bestmark = celle du scraper, pour un seul produit", REQUETE_BESTMARK === requetePage(1).query.replace("pageSize: 100", "pageSize: 1"));
check("chaque contrôle : une URL https, domaine déclaré", SOURCES_RETIREES.every((d) => d.url.startsWith("https://") && new URL(d.url).hostname.endsWith(d.domaine)));
check("lecteurs : produit reconnu dans une réponse réelle", RECONNAISSANCE.bestmark(reponseBestmark([produitBestmark])) === 1 && RECONNAISSANCE.decathlon(CARTE_DECATHLON) === 1);
check("lecteurs : rien dans une page de challenge ou une liste vide", RECONNAISSANCE.decathlon("<html><title>Just a moment...</title></html>") === 0 && RECONNAISSANCE.bestmark(reponseBestmark([])) === 0);
check("lecteur Bestmark = parseProduits du scraper", parseProduits(JSON.parse(reponseBestmark([produitBestmark]))).releves.length === 1);

// ------------------------------------------------------------------
console.log("accessibilité : robots.txt lisible, page autorisée, 200, produit reconnu");
const reponse = (status, corps = "") => async () => new Response(corps, { status });
const evaluer = (nom, requeter) => evaluerAccessibilite(DEF[nom], { requeter, reconnaitre: RECONNAISSANCE[nom] });
{
  const demandes = [];
  const ok = await evaluer("decathlon", async (url, options) => (demandes.push([url, options.method ?? "GET"]), new Response(CARTE_DECATHLON, { status: 200 })));
  check("decathlon : 200 avec produit → accessible", ok.accessible === true && ok.detail === "HTTP 200, 1 produit(s) reconnu(s)");
  check("une seule page demandée par le contrôle", demandes.length === 1 && demandes[0][0] === "https://www.decathlon.ma/5080-promotions");
  const b = await evaluer("bestmark", reponse(200, reponseBestmark([produitBestmark])));
  check("bestmark : 200 avec produit → accessible", b.accessible === true);
  check("200 sans produit reconnu → inaccessible", (await evaluer("decathlon", reponse(200, "<html><title>Just a moment...</title></html>"))).accessible === false);
  check("200 avec contenu illisible → inaccessible", (await evaluer("bestmark", reponse(200, "<html>pas du JSON</html>"))).accessible === false);
  const e403 = await evaluer("decathlon", reponse(403, "bloqué"));
  check("HTTP 403 → inaccessible, cause citée", e403.accessible === false && e403.detail === "HTTP 403");
  const robots = await evaluer("decathlon", async (url) => { throw new RefusRobots(url, "robots.txt injoignable : CERT_HAS_EXPIRED"); });
  check("robots.txt injoignable → inaccessible, cause citée", robots.accessible === false && robots.detail === "robots.txt injoignable : CERT_HAS_EXPIRED");
  const interdit = await evaluer("decathlon", async (url) => { throw new RefusRobots(url, "interdit par robots.txt"); });
  check("page interdite par robots.txt → inaccessible", interdit.accessible === false && interdit.detail === "interdit par robots.txt");
  const reseau = await evaluer("bestmark", async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }); });
  check("erreur réseau → inaccessible, cause citée", reseau.accessible === false && reseau.detail === "ENOTFOUND");
  const delai = await evaluer("bestmark", async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); });
  check("délai dépassé → inaccessible", delai.accessible === false && delai.detail === "délai dépassé");
}

// ------------------------------------------------------------------
console.log("décision : alerte uniquement au passage inaccessible → accessible");
{
  const non = { accessible: false };
  const oui = { accessible: true };
  check("jamais vue, inaccessible : état créé, aucun message", JSON.stringify(decider(null, non)) === '{"action":"creer","alerter":false,"changement":true}');
  check("jamais vue, accessible : état créé, aucun message", decider(null, oui).alerter === false && decider(null, oui).action === "creer");
  check("inaccessible → inaccessible : aucun message", decider(non, non).alerter === false && decider(non, non).changement === false);
  check("inaccessible → accessible : UN message", decider(non, oui).alerter === true && decider(non, oui).changement === true);
  check("accessible → accessible : aucun message", decider(oui, oui).alerter === false);
  check("accessible → inaccessible : aucun message, état mis à jour", decider(oui, non).alerter === false && decider(oui, non).changement === true);
  check("message : source nommée, « de nouveau accessible » et « à réexaminer »", messageRetour("decathlon").includes("Source retirée de nouveau accessible : decathlon — à réexaminer"));
}

// ------------------------------------------------------------------
console.log("scénario sur plusieurs jours (état en mémoire, Discord simulé)");
{
  const etats = new Map([["decathlon", { accessible: false }]]); // état amorcé par la migration 0051
  const messages = [];
  const jour = async (page) =>
    controlerSource(DEF.decathlon, {
      requeter: page,
      reconnaitre: RECONNAISSANCE.decathlon,
      lireEtat: async (s) => etats.get(s) ?? null,
      ecrireEtat: async (s, e) => etats.set(s, { accessible: e.accessible }),
      alerter: async (m) => void messages.push(m),
    });
  const bloquee = reponse(403, "x");
  const revenue = async () => new Response(CARTE_DECATHLON, { status: 200 });
  for (let i = 0; i < 5; i++) await jour(bloquee);
  check("source retirée toujours en échec (5 jours) : aucune alerte", messages.length === 0 && etats.get("decathlon").accessible === false);
  await jour(revenue);
  check("jour du retour : une seule alerte, état « accessible »", messages.length === 1 && messages[0].includes("decathlon") && etats.get("decathlon").accessible === true);
  await jour(revenue);
  check("deuxième jour accessible : aucune nouvelle alerte", messages.length === 1);
  await jour(bloquee);
  check("redevient inaccessible avant réactivation : état mis à jour, aucun message", messages.length === 1 && etats.get("decathlon").accessible === false);
  await jour(bloquee);
  await jour(revenue);
  check("nouveau retour plus tard : une nouvelle alerte (la précédente n'est pas rejouée)", messages.length === 2);
}
{
  // Discord en panne le jour du retour : l'état reste « inaccessible », l'alerte est retentée le lendemain.
  const etats = new Map([["decathlon", { accessible: false }]]);
  let discordEnPanne = true;
  const messages = [];
  const jour = () =>
    controlerSource(DEF.decathlon, {
      requeter: async () => new Response(CARTE_DECATHLON, { status: 200 }),
      reconnaitre: RECONNAISSANCE.decathlon,
      lireEtat: async (s) => etats.get(s) ?? null,
      ecrireEtat: async (s, e) => etats.set(s, { accessible: e.accessible }),
      alerter: async (m) => {
        if (discordEnPanne) throw new Error("Alerte Discord non envoyée (HTTP 500).");
        messages.push(m);
      },
    });
  let erreur = null;
  try { await jour(); } catch (err) { erreur = err; }
  check("envoi en échec : l'erreur remonte, l'état n'est pas avancé", erreur !== null && etats.get("decathlon").accessible === false);
  discordEnPanne = false;
  await jour();
  check("le lendemain : l'alerte part, une seule fois", messages.length === 1 && etats.get("decathlon").accessible === true);
}

// ------------------------------------------------------------------
console.log("alertes de série : sources retirées ignorées, sources actives inchangées");
{
  check("sources à surveiller : les retirées en sont exclues", sourcesASurveiller(["bestmark", "decathlon", "kiabi", "inwi", "bringo-casablanca"]).join() === "kiabi,inwi,bringo-casablanca");
  const serieDecathlon = serieActuelle(["injoignable", "injoignable", "injoignable", "injoignable"]);
  check("Decathlon (4 échecs) : série détectée mais source non surveillée → aucune alerte", serieDecathlon?.serie === 4 && !sourcesASurveiller(["decathlon"]).includes("decathlon"));
  const serieKiabi = serieActuelle(["injoignable", "injoignable", "ok"]);
  check("source active en série d'échecs : toujours surveillée, série détectée (seuil 2)", sourcesASurveiller(["kiabi"]).includes("kiabi") && serieKiabi?.serie === 2 && serieKiabi.cause === "injoignable");
  const script = readFileSync(join(RACINE, "apps", "pipeline", "verifier-sources-mortes.mjs"), "utf8");
  check("script de séries : seuils et message ALERTE inchangés", /injoignable: 2,\s+rien_retenu: 5,\s+deja_en_base: 7,/.test(script) && script.includes("console.log(`ALERTE=${JSON.stringify({ source, cause: etat.cause, serie: etat.serie, seuil })}`);"));
  check("script de séries : lit la liste de référence unique", script.includes('from "./_lib/sourcesRetirees.mjs"') && script.includes("sourcesASurveiller(toutes)"));
}

// ------------------------------------------------------------------
console.log("workflow et fichiers");
{
  const debut = WORKFLOW.indexOf("      - name: Contrôle des sources retirées");
  const bloc = WORKFLOW.slice(debut, WORKFLOW.indexOf("\n\n", debut));
  check("étape de contrôle isolée (continue-on-error) avec son id", bloc.includes("id: sources_retirees") && bloc.includes("continue-on-error: true"));
  check("après les sources actives, avant les étapes aval", debut > WORKFLOW.indexOf("id: insertion_biougnach") && debut < WORKFLOW.indexOf("id: publication"));
  check("incidents robots de l'étape hors du message de fin de run", bloc.includes("ROBOTS_DOSSIER: ${{ runner.temp }}/sources-retirees"));
  let hebdo = true;
  try { readFileSync(join(RACINE, ".github", "workflows", "sources-retirees-reexamen.yml")); } catch { hebdo = false; }
  check("réexamen hebdomadaire supprimé", hebdo === false);
}

if (echecs > 0) {
  console.error(`\n${echecs} vérification(s) en échec.`);
  process.exit(1);
}
console.log("\nCONF-1b : toutes les vérifications passent.");
