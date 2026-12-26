// Crawl-delay de robots.txt et budget de temps d'une source (lot SRC-5, 52ᵉ amendement). Aucun réseau.
import { analyserCrawlDelay, creerBudgetTemps, creerClient, BUDGET_SOURCE_MS } from "@fidwastafid/robot";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

console.log("crawl-delay — analyse des groupes");
check("absent : null", analyserCrawlDelay("User-agent: *\nDisallow: /x") === null);
check("robots.txt vide : null", analyserCrawlDelay("") === null && analyserCrawlDelay(undefined) === null);
check("groupe * : 10", analyserCrawlDelay("User-agent: *\nCrawl-delay: 10\nDisallow: /x") === 10);
check("décimale : 2,5", analyserCrawlDelay("User-agent: *\nCrawl-delay: 2.5") === 2.5);
check("casse de la directive ignorée", analyserCrawlDelay("User-agent: *\nCRAWL-DELAY: 4") === 4);
check("le groupe FidwastafidBot prime sur *", analyserCrawlDelay("User-agent: *\nCrawl-delay: 10\n\nUser-agent: FidwastafidBot\nCrawl-delay: 3") === 3);
check("groupe FidwastafidBot sans délai : celui de * ne s'applique pas", analyserCrawlDelay("User-agent: *\nCrawl-delay: 10\n\nUser-agent: FidwastafidBot\nDisallow: /x") === null);
check("User-agent multiples dans un même groupe", analyserCrawlDelay("User-agent: Autre\nUser-agent: fidwastafidbot\nCrawl-delay: 7") === 7);
check("le groupe d'un autre robot est ignoré", analyserCrawlDelay("User-agent: GPTBot\nCrawl-delay: 30\n\nUser-agent: *\nDisallow: /x") === null);
check("version du jeton ignorée (FidwastafidBot/1.0)", analyserCrawlDelay("User-agent: FidwastafidBot/1.0\nCrawl-delay: 6") === 6);
check("commentaires et espaces ignorés", analyserCrawlDelay("User-agent: *   # tous\nCrawl-delay :  8  # huit") === 8);
check("fins de ligne Windows", analyserCrawlDelay("User-agent: *\r\nCrawl-delay: 5\r\n") === 5);
check("directive hors de tout groupe : ignorée", analyserCrawlDelay("Crawl-delay: 9\nUser-agent: *\nDisallow: /x") === null);
check("valeur non numérique : ignorée", analyserCrawlDelay("User-agent: *\nCrawl-delay: bientôt") === null);
check("valeur négative : ignorée", analyserCrawlDelay("User-agent: *\nCrawl-delay: -5") === null);
check("valeur nulle : ignorée", analyserCrawlDelay("User-agent: *\nCrawl-delay: 0") === null);
check("notation scientifique : ignorée", analyserCrawlDelay("User-agent: *\nCrawl-delay: 1e3") === null);
check("première valeur valide d'un groupe retenue", analyserCrawlDelay("User-agent: *\nCrawl-delay: x\nCrawl-delay: 4\nCrawl-delay: 9") === 4);

console.log("crawl-delay — cadence (horloge simulée)");
/** Client sur horloge virtuelle : `dormir` avance le temps. */
function virtuel(robots, { delaiMinMs } = {}) {
  let t = 0;
  const envois = [];
  const client = creerClient({
    essaiSansSignature: true,
    ...(delaiMinMs === undefined ? {} : { delaiMinMs }),
    horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
    envoyer: async (url) => {
      envois.push({ url, t });
      return url.endsWith("/robots.txt") ? new Response(robots, { status: 200 }) : new Response("ok", { status: 200 });
    },
  });
  return { client, envois };
}
const ecarts = (envois) => envois.slice(1).map((e, i) => e.t - envois[i].t);
{
  const { client, envois } = virtuel("User-agent: *\nCrawl-delay: 5");
  for (const p of ["a", "b", "c"]) await client.requeter(`https://exemple.ma/${p}`);
  check(`Crawl-delay 5 : robots.txt puis 3 pages à 5 s (${ecarts(envois).join(", ")} ms)`, envois.length === 4 && ecarts(envois).every((d) => d === 5000));
  check("intervalle appliqué exposé par delais()", client.delais()["exemple.ma"].intervalleMs === 5000 && client.delais()["exemple.ma"].crawlDelayS === 5);
}
{
  const { client, envois } = virtuel("User-agent: *\nAllow: /");
  for (const p of ["a", "b"]) await client.requeter(`https://exemple.ma/${p}`);
  check("sans Crawl-delay : 1 s", ecarts(envois).every((d) => d === 1000) && client.delais()["exemple.ma"].crawlDelayS === null);
}
{
  const { client, envois } = virtuel("User-agent: *\nCrawl-delay: 0.5");
  await client.requeter("https://exemple.ma/a");
  await client.requeter("https://exemple.ma/b");
  check("Crawl-delay 0,5 : le plancher d'1 s l'emporte", ecarts(envois).every((d) => d === 1000) && client.delais()["exemple.ma"].intervalleMs === 1000);
}
{
  const { client, envois } = virtuel("User-agent: *\nCrawl-delay: 1.5");
  await client.requeter("https://exemple.ma/a");
  await client.requeter("https://exemple.ma/b");
  check("Crawl-delay décimal 1,5 : 1,5 s", ecarts(envois).every((d) => d === 1500));
}
{
  // Deux hôtes : le Crawl-delay de l'un ne ralentit pas l'autre.
  let t = 0;
  const envois = [];
  const client = creerClient({
    essaiSansSignature: true,
    horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
    envoyer: async (url) => {
      envois.push({ hote: new URL(url).host, t });
      if (url.endsWith("/robots.txt")) return new Response(url.includes("lent") ? "User-agent: *\nCrawl-delay: 20" : "User-agent: *\nAllow: /", { status: 200 });
      return new Response("ok", { status: 200 });
    },
  });
  await client.requeter("https://lent.ma/a");
  await client.requeter("https://lent.ma/b");
  const rapide = [];
  await client.requeter("https://rapide.ma/a");
  rapide.push(t);
  check("hôte à Crawl-delay 20 : 20 s entre ses pages", envois.filter((e) => e.hote === "lent.ma").slice(1).map((e, i, a) => e.t - (i === 0 ? envois[0].t : a[i - 1].t))[0] === 20000);
  check("l'autre hôte n'est pas ralenti (premier envoi sans attente)", envois.find((e) => e.hote === "rapide.ma").t === envois.filter((e) => e.hote === "lent.ma").at(-1).t);
}
{
  const { client } = virtuel("User-agent: *\nCrawl-delay: 5", { delaiMinMs: 12_000 });
  await client.requeter("https://exemple.ma/a");
  check("délai du client plus long que le Crawl-delay : le plus long s'applique", client.delais()["exemple.ma"].intervalleMs === 12_000);
}

console.log("crawl-delay — budget de temps de la source");
{
  check("budget par défaut : 15 minutes", BUDGET_SOURCE_MS === 15 * 60 * 1000);
  let t = 1000;
  const b = creerBudgetTemps({ maintenant: () => t });
  check("au départ : non épuisé", !b.epuise());
  t += 14 * 60 * 1000 + 59_000;
  check("à 14 min 59 s : non épuisé", !b.epuise() && b.ecoule() === 14 * 60 * 1000 + 59_000);
  t += 1000;
  check("à 15 min : épuisé", b.epuise());
  // Boucle de collecte : intervalle de 20 s, budget de 15 min : 45 requêtes, puis arrêt avec « partiel ».
  let horloge = 0;
  const budget = creerBudgetTemps({ maintenant: () => horloge });
  let lues = 0;
  let partiel = false;
  const pagesPrevues = 100;
  for (let page = 1; page <= pagesPrevues; page++) {
    if (budget.epuise()) {
      partiel = true;
      break;
    }
    lues++;
    horloge += 20_000;
  }
  check(`Crawl-delay 20 s, 100 pages prévues : ${lues} pages lues, partiel`, lues === 45 && partiel);
  horloge = 0;
  const b2 = creerBudgetTemps({ maintenant: () => horloge });
  let partiel2 = false;
  for (let page = 1; page <= 10; page++) {
    if (b2.epuise()) {
      partiel2 = true;
      break;
    }
    horloge += 1000;
  }
  check("1 s, 10 pages : tout est lu, non partiel", !partiel2);
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
