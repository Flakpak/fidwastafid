/**
 * RETOUR-FIL-1 — essais dans de vrais navigateurs : ouvrir une offre, revenir, retrouver la même liste au même endroit.
 * Hors de `pnpm test` et de GitHub (navigateurs, base et site compilé). Sur le poste :
 * 1. un PostgreSQL jetable avec les migrations (supabase/postgres), DATABASE_URL sur localhost;
 * 2. pnpm --filter @fidwastafid/web build
 * 3. pnpm --filter @fidwastafid/web test:navigateur [chromium-360,chromium-1280,webkit-mobile] [début du nom d'un essai]
 * Playwright vient de apps/pipeline (npx playwright install chromium webkit). Les offres de la base d'essai sont EFFACÉES.
 */
import { spawn } from "node:child_process";
import { createServer, request } from "node:http";
import { createRequire } from "node:module";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, query } from "@fidwastafid/db";
import { MES_VOTES_MAX_IDS } from "@fidwastafid/schemas";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(ICI, "../..");
const pw = createRequire(path.join(WEB, "../pipeline/package.json"))("playwright");

if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) throw new Error("Base de test locale exigée (DATABASE_URL sur localhost)");
const PORT = Number(process.env.PORT_ESSAI ?? 3911);
const SITE = `http://localhost:${PORT}`;
const ECART_MAX = 20;
const MEMBRE = "11111111-1111-4111-8111-111111111111";

// --- données ---------------------------------------------------------------------------------------------------------
async function semer() {
  await query("delete from deals");
  await query("delete from evenement_editions where evenement = 'soldes-hiver'");
  const [e] = await query(
    "insert into enseignes (slug, nom) values ('essai-retour', 'Enseigne Essai') on conflict (slug) do update set nom = excluded.nom returning id::text"
  );
  // Hauteurs de carte variées (titre, description, photo), pour qu'une position ne tombe jamais juste par hasard.
  await query(
    `insert into deals (public_id, titre, enseigne_id, ville, categorie, type, prix_promo, prix_normal, description, lien, image_key, statut, score, created_at, vu_le)
     select 'essa' || translate(lpad(i::text, 6, '0'), '0123456789', 'abcdefghkm'),
            case when i % 7 = 0 then 'Air fryer essai numéro ' || i || ' ' || (3 + i % 6) || 'L' else 'Offre essai numéro ' || i end
              || case when i % 3 = 0 then ' avec un titre nettement plus long que les autres pour prendre deux lignes' else '' end,
            $1, case when i % 2 = 0 then 'Rabat' end, case when i % 2 = 0 then 'Électroménager' else 'Maison' end,
            case when i % 4 = 0 then 'physique' else 'les_deux' end, 500 + i % 90, 1500,
            case when i % 5 < 2 then 'Description de l''offre ' || i || ', assez longue pour occuper une ou deux lignes de la carte.' end,
            case when i % 6 <> 0 then 'https://essai.test/p' || i end, case when i % 4 <> 1 then 'deals/essa' || translate(lpad(i::text, 6, '0'), '0123456789', 'abcdefghkm') || '.webp' end,
            'publie', i % 40, now() - interval '50 hours' - i * interval '1 second', now()
       from generate_series(1, 700) i`,
    [e.id]
  );
  await query(
    `insert into evenement_editions (evenement, edition, etat, debut, fin_fenetre, ouverte_le)
     values ('soldes-hiver', '2027', 'ouverte', public.jour_maroc() - 1, public.jour_maroc() + 60, now())`
  );
  await query(
    `insert into deal_evenements (deal_id, evenement, edition, signal, libelle)
     select id, 'soldes-hiver', '2027', 'S2', 'SOLDES' from deals order by id limit 300`
  );
  await query("insert into users (id, public_id, pseudo) values ($1, 'membreessa', 'Membre essai') on conflict (id) do nothing", [MEMBRE]);
  await query("insert into votes (deal_id, user_id, sens) select id, $1, 'chaud' from deals where id % 3 = 0", [MEMBRE]);
}

/** Tient lieu de Supabase Auth : le jeton « membre » est un membre, tout autre jeton est refusé. */
function fauxComptes() {
  const s = createServer((req, res) => {
    const membre = req.headers.authorization === "Bearer membre";
    res.writeHead(membre ? 200 : 401, { "content-type": "application/json" });
    res.end(JSON.stringify(membre ? { id: MEMBRE, aud: "authenticated", user_metadata: {}, app_metadata: {}, created_at: "2026-01-01T00:00:00Z" } : { msg: "refusé" }));
  });
  return new Promise((ok) =>
    s.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${s.address().port}`, fermer: () => s.close() }))
  );
}

/**
 * Relais devant le site : retire « upgrade-insecure-requests », que WebKit applique aussi à http://localhost (aucun script ne se
 * chargerait). Le reste de la politique de sécurité est transmis tel quel.
 */
function relayer() {
  const s = createServer((req, res) => {
    const vers = request({ host: "localhost", port: PORT + 1, path: req.url, method: req.method, headers: req.headers }, (r) => {
      const csp = r.headers["content-security-policy"];
      if (csp) r.headers["content-security-policy"] = String(csp).replace(/upgrade-insecure-requests;?/, "");
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    vers.on("error", () => res.destroy());
    req.pipe(vers);
  });
  return new Promise((ok) => s.listen(PORT, () => ok({ fermer: () => s.close() })));
}

async function demarrerSite(comptes) {
  // Le cache de données survit aux redémarrages : il servirait la première page d'un semis précédent.
  await rm(path.join(WEB, ".next/cache/fetch-cache"), { recursive: true, force: true });
  const next = createRequire(path.join(WEB, "package.json")).resolve("next/dist/bin/next");
  const p = spawn(process.execPath, [next, "start", "-H", "localhost", "-p", String(PORT + 1)], {
    cwd: WEB,
    env: { ...process.env, NODE_ENV: "production", SUPABASE_URL: comptes, SUPABASE_PUBLISHABLE_KEY: "essai", SUPABASE_SECRET_KEY: "essai" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let journal = "";
  p.stdout.on("data", (d) => (journal += d));
  p.stderr.on("data", (d) => (journal += d));
  for (let i = 0; i < 120; i++) {
    if (p.exitCode !== null) throw new Error(`site arrêté :\n${journal}`);
    if (await fetch(`http://localhost:${PORT + 1}/robots.txt`).then((r) => r.ok, () => false)) return { fermer: () => p.kill() };
    await new Promise((r) => setTimeout(r, 250));
  }
  p.kill();
  throw new Error(`site non démarré :\n${journal}`);
}

// --- listes ----------------------------------------------------------------------------------------------------------
const FEED = { cartes: "main div.group", bouton: "Charger plus de deals", premiere: 24, pas: 24 };
const ACCUEIL = { nom: "accueil", adresse: "/", ...FEED };
const LISTES = [
  ACCUEIL,
  { nom: "accueil, recherche + filtre + tri", adresse: "/?ville=Rabat&tri=recent&q=essai", ...FEED },
  { nom: "catégorie", adresse: "/categorie/electromenager", ...FEED },
  { nom: "catégorie, recherche + tri", adresse: "/categorie/electromenager?tri=score&q=essai", ...FEED },
  { nom: "événement", adresse: "/bons-plans/soldes-hiver", ...FEED, cartes: "#bloc-annonces div.group" },
  { nom: "événement, filtre", adresse: "/bons-plans/soldes-hiver?filtre=meilleures-promos", ...FEED, cartes: "#bloc-annonces div.group" },
  { nom: "prix", adresse: "/prix/air-fryer", cartes: ".px-liste > li:not([hidden])", bouton: "Charger plus de promos", premiere: 12, pas: 12 },
];

const nombre = (p, l) => p.locator(l.cartes).count();
const ids = (p, l) =>
  p.locator(l.cartes).evaluateAll((cs) => cs.map((c) => c.querySelector('a[href^="/deal/"]').getAttribute("href")));
const haut = (p, l, href) =>
  p.evaluate(
    ([cartes, h]) => [...document.querySelectorAll(cartes)].find((c) => c.querySelector(`a[href="${h}"]`))?.getBoundingClientRect().top ?? null,
    [l.cartes, href]
  );
const position = (p) => p.evaluate(() => Math.round(window.scrollY));

async function attendre(quoi, f, ms = 8000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (await f().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`délai dépassé : ${quoi}`);
}
const calme = (p) => p.waitForTimeout(500);

async function ouvrir(p, l) {
  await p.goto(SITE + l.adresse, { waitUntil: "load" });
  await p.getByText(l.bouton, { exact: true }).waitFor();
  // Le bouton du fil est inactif tant que la page n'est pas interactive.
  await attendre("page interactive", () => p.getByText(l.bouton, { exact: true }).isEnabled());
}
async function chargerPlus(p, l, fois) {
  for (let i = 0; i < fois; i++) {
    const avant = await nombre(p, l);
    await p.getByText(l.bouton, { exact: true }).click();
    await attendre(`page suivante après ${avant} offres (${i + 1}/${fois})`, async () => (await nombre(p, l)) > avant);
  }
}
/** Place la carte à 180 px du haut, après le chargement des photos proches; rend son lien et sa hauteur à l'écran. */
async function viser(p, l, rang) {
  const href = (await ids(p, l))[rang];
  for (let i = 0; i < 3; i++) {
    const y = await haut(p, l, href);
    await p.evaluate((d) => window.scrollBy({ top: d, behavior: "instant" }), y - 180);
    await p.waitForTimeout(250);
  }
  return { href, haut: (await haut(p, l, href)) };
}
const surFiche = (p) => p.waitForURL(/\/deal\//).then(() => p.locator("h1").first().waitFor());
async function cliquer(p, l, href, quoi = "titre") {
  const carte = p.locator(l.cartes).filter({ has: p.locator(`a[href="${href}"]`) });
  if (l.nom === "prix") await carte.locator("a.px-fiche h3").click();
  else if (quoi === "commentaires") await carte.locator(`a[href="${href}#commentaires"]`).click();
  else if (quoi === "bouton") await carte.getByText("Voir le deal", { exact: true }).click();
  else await carte.locator(`a[href="${href}"]`).nth(quoi === "image" ? 0 : 1).click();
  await surFiche(p);
}
async function retour(p, l) {
  await p.goBack();
  await p.waitForURL(SITE + l.adresse);
  await p.locator(l.cartes).first().waitFor();
  await calme(p);
}

const verifier = (condition, message) => {
  if (!condition) throw new Error(message);
};
async function memeEndroit(p, l, attendu) {
  // Après un rechargement, la page doit d'abord devenir interactive ; le saut éventuel est mesuré à part (essais a et b).
  await attendre("", async () => (await nombre(p, l)) === attendu.n, 4000).catch(() => {});
  const n = await nombre(p, l);
  const h = await haut(p, l, attendu.href);
  const vu = `${attendu.n} offres à ${Math.round(attendu.haut)} px attendues, vu ${n} offres à ${h === null ? "—" : Math.round(h)} px (page à ${await position(p)} px)`;
  verifier(n === attendu.n && h !== null && Math.abs(h - attendu.haut) <= ECART_MAX, vu);
  return vu;
}
async function allerRetour(p, l, fois = 3, quoi) {
  await chargerPlus(p, l, fois);
  const n = await nombre(p, l);
  // « bouton » : une carte sans lien marchand porte « Voir le deal ».
  let rang = n - 7;
  if (quoi === "bouton") {
    const avec = await p.locator(l.cartes).evaluateAll((cs) => cs.map((c) => c.textContent .includes("Voir le deal")));
    rang = avec.lastIndexOf(true, n - 5);
  }
  const cible = await viser(p, l, rang);
  const avant = { n, ...cible, y: await position(p) };
  await cliquer(p, l, cible.href, quoi);
  return avant;
}
const sansDoublon = (l) => new Set(l).size === l.length;

// --- essais ----------------------------------------------------------------------------------------------------------
const ESSAIS = [
  ...LISTES.map(
    (l) => [
      `${l === ACCUEIL ? "a" : "b"}. ${l.nom} : trois « Charger plus », offre, retour`,
      async ({ page }) => {
        await ouvrir(page, l);
        const avant = await allerRetour(page, l);
        // Chaque image affichée au retour : la liste n'apparaît jamais ailleurs qu'à sa place.
        await page.evaluate(
          ([cartes, h]) => {
            const w = window;
            w.suivi = [];
            const voir = () => {
              const c = [...document.querySelectorAll(cartes)];
              if (c.length) w.suivi.push(c.find((x) => x.querySelector(`a[href="${h}"]`))?.getBoundingClientRect().top ?? 99999);
              requestAnimationFrame(() => setTimeout(voir));
            };
            voir();
          },
          [l.cartes, avant.href]
        );
        await retour(page, l);
        const vu = await memeEndroit(page, l, avant);
        const images = await page.evaluate(() => (window).suivi);
        const pire = Math.max(...images.map((x) => Math.abs(x - avant.haut)));
        verifier(pire <= ECART_MAX, `saut visible de ${Math.round(pire)} px au retour`);
        await chargerPlus(page, l, 1);
        const liste = await ids(page, l);
        verifier(liste.length === avant.n + l.pas && sansDoublon(liste), `suite après le retour : ${liste.length} offres, doublon : ${!sansDoublon(liste)}`);
        return `position ${avant.y} px; ${vu}`;
      },
    ]
  ),
  [
    "b. recherche tapée dans la page, puis retour",
    async ({ page }) => {
      await ouvrir(page, ACCUEIL);
      await page.locator('input[type="search"]:visible').first().fill("air fryer");
      await page.waitForURL(/q=air/);
      const l = { ...ACCUEIL, adresse: new URL(page.url()).pathname + new URL(page.url()).search };
      await attendre("liste filtrée", async () => (await page.locator(l.cartes).allTextContents()).every((t) => /air fryer/i.test(t)));
      const avant = await allerRetour(page, l, 2);
      await retour(page, l);
      await memeEndroit(page, l, avant);
      verifier((await page.locator('input[type="search"]:visible').first().inputValue()) === "air fryer", "champ de recherche vide au retour");
      await chargerPlus(page, l, 1);
      verifier((await page.locator(l.cartes).allTextContents()).every((t) => /air fryer/i.test(t)), "la suite n'est plus filtrée");
    },
  ],
  [
    "c. offre A, autre offre depuis la fiche, deux retours",
    async ({ page }) => {
      await ouvrir(page, ACCUEIL);
      const avant = await allerRetour(page, ACCUEIL);
      const a = new URL(page.url()).pathname;
      const autre = page.locator(`main a[href^="/deal/"]:not([href^="${a}"])`).first();
      const b = await autre.getAttribute("href");
      await autre.click();
      await page.waitForURL(SITE + b);
      await calme(page);
      await page.goBack();
      await page.waitForURL(SITE + a);
      await calme(page);
      await retour(page, ACCUEIL);
      return memeEndroit(page, ACCUEIL, avant);
    },
  ],
  [
    "d. retour, « Charger plus » : la même suite que sans départ",
    async ({ page }) => {
      await ouvrir(page, ACCUEIL);
      const avant = await allerRetour(page, ACCUEIL);
      await retour(page, ACCUEIL);
      await memeEndroit(page, ACCUEIL, avant);
      await chargerPlus(page, ACCUEIL, 2);
      const liste = await ids(page, ACCUEIL);
      verifier(sansDoublon(liste), "doublon");
      const recue = [];
      let curseur = null;
      do {
        const r = await fetch(`${SITE}/api/v1/deals?limit=24&tri=tendance${curseur ? `&cursor=${encodeURIComponent(curseur)}` : ""}`);
        const c = (await r.json());
        recue.push(...c.data.map((d) => d.publicId));
        curseur = c.nextCursor;
      } while (recue.length < liste.length);
      verifier(liste.every((h, i) => h.endsWith(recue[i])), "trou ou ordre différent de celui du serveur");
      return `${liste.length} offres, ordre du serveur`;
    },
  ],
  [
    "e. logo : haut de page, 24 offres",
    async ({ page }) => {
      // Next remonte la page à l'arrivée de la réponse, comme avant ce lot : un clic fait juste avant manquerait sa cible.
      const cliquerLogo = async () => {
        const reponse = page.waitForResponse((r) => /:\d+\/\?_rsc=/.test(r.url()) && !r.request().headers()["next-router-prefetch"]);
        await page.locator('header a[href="/"]').first().click();
        await reponse;
        await page.waitForTimeout(500);
      };
      const frais = async (cas) => {
        await calme(page);
        const n = await nombre(page, ACCUEIL);
        const y = await position(page);
        verifier(n === 24 && y === 0, `${cas} : ${n} offres, page à ${y} px`);
      };
      await ouvrir(page, ACCUEIL);
      const avant = await allerRetour(page, ACCUEIL, 2);
      await cliquerLogo();
      await page.waitForURL(`${SITE}/`);
      await frais("depuis la fiche");
      // Les deux retours : la fiche, puis la liste gardée.
      await page.goBack();
      await surFiche(page);
      await retour(page, ACCUEIL);
      await memeEndroit(page, ACCUEIL, avant);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await cliquerLogo();
      await frais("depuis la liste retrouvée");
      await chargerPlus(page, ACCUEIL, 1);
      verifier((await nombre(page, ACCUEIL)) === 48 && sansDoublon(await ids(page, ACCUEIL)), "suite après le logo");
      await page.locator('input[type="search"]:visible').first().fill("numéro 1");
      await page.waitForURL(/q=num/);
      await attendre("filtre", async () => (await page.locator(ACCUEIL.cartes).allTextContents()).every((t) => /numéro 1/.test(t)));
      await cliquerLogo();
      await page.waitForURL(`${SITE}/`);
      await frais("depuis une recherche");
      verifier((await page.locator('input[type="search"]:visible').first().inputValue()) === "", "recherche encore dans le champ");
    },
  ],
  [
    "f. offre ouverte, page rechargée, retour",
    async ({ page }) => {
      for (const l of [ACCUEIL, LISTES[4], LISTES[6] ]) {
        await ouvrir(page, l);
        const avant = await allerRetour(page, l);
        await page.reload({ waitUntil: "load" });
        await calme(page);
        await retour(page, l);
        await memeEndroit(page, l, avant);
      }
    },
  ],
  [
    "f. rechargement de la liste après un retour",
    async ({ page }) => {
      for (const l of [ACCUEIL, LISTES[4], LISTES[6] ]) {
        await ouvrir(page, l);
        const avant = await allerRetour(page, l);
        await retour(page, l);
        await memeEndroit(page, l, avant);
        const autre = await viser(page, l, 20);
        await page.reload({ waitUntil: "load" });
        await calme(page);
        await memeEndroit(page, l, { ...autre, n: avant.n });
      }
    },
  ],
  [
    "f. retour jusqu'avant la liste, puis avance",
    async ({ page }) => {
      await page.goto(`${SITE}/concept`, { waitUntil: "load" });
      await page.locator('header a[href="/"]').first().click();
      await page.getByText(ACCUEIL.bouton, { exact: true }).waitFor();
      const avant = await allerRetour(page, ACCUEIL, 1);
      await retour(page, ACCUEIL);
      await chargerPlus(page, ACCUEIL, 1);
      const autre = await viser(page, ACCUEIL, avant.n + 5);
      await page.goBack();
      await page.waitForURL(/concept/);
      await calme(page);
      await page.goForward();
      await page.waitForURL(`${SITE}/`);
      await page.locator(ACCUEIL.cartes).first().waitFor();
      await calme(page);
      await memeEndroit(page, ACCUEIL, { ...autre, n: avant.n + 24 });
    },
  ],
  ...(["image", "titre", "commentaires", "bouton"]).map(
    (quoi) => [
      `g. ouverture par : ${quoi}`,
      async ({ page }) => {
        await ouvrir(page, ACCUEIL);
        const avant = await allerRetour(page, ACCUEIL, 1, quoi);
        await retour(page, ACCUEIL);
        return memeEndroit(page, ACCUEIL, avant);
      },
    ]
  ),
  [
    "h. liste de plus de 30 minutes : liste fraîche",
    async ({ page }) => {
      await ouvrir(page, ACCUEIL);
      await allerRetour(page, ACCUEIL, 1);
      await page.evaluate(() => {
        const vrai = Date.now.bind(Date);
        Date.now = () => vrai() + 31 * 60_000;
      });
      await retour(page, ACCUEIL);
      verifier((await nombre(page, ACCUEIL)) === 24, `${await nombre(page, ACCUEIL)} offres`);
    },
  ],
  ...(["interdit", "plein", "illisible"]).map(
    (cas) => [
      `h. stockage ${cas} : comportement d'avant, sans erreur`,
      async ({ page }) => {
        if (cas !== "illisible") {
          await page.addInitScript((c) => {
            if (c === "interdit") Object.defineProperty(window, "sessionStorage", { get: () => { throw new DOMException("refusé", "SecurityError"); } });
            else Storage.prototype.setItem = () => { throw new DOMException("plein", "QuotaExceededError"); };
          }, cas);
        }
        for (const l of [ACCUEIL, LISTES[4], LISTES[6] ]) {
          await ouvrir(page, l);
          await allerRetour(page, l, 1);
          if (cas === "illisible") {
            await page.evaluate(() => {
              const cles = Object.keys(sessionStorage);
              cles.forEach((c, i) => sessionStorage.setItem(c, i % 2 ? '{"v":1,"donnees":{"deals":[null]}}' : "{pas du json"));
            });
          }
          await retour(page, l);
          verifier((await nombre(page, l)) === l.premiere, `${l.nom} : ${await nombre(page, l)} offres`);
          verifier((await page.locator('main [role="alert"]').count()) === 0, "message d'erreur visible");
        }
      },
    ]
  ),
  ...[ACCUEIL, LISTES[4] ].map(
    (l) => [
      `h. visiteur connecté, ${l.nom} : votes redemandés par lots`,
      async ({ page }) => {
        const demandes = [];
        page.on("response", (r) => {
          const u = new URL(r.url());
          if (u.pathname.endsWith("/mes-votes")) demandes.push(r.status() === 200 ? u.searchParams.get("ids") .split(",").length : -1);
        });
        const votes = () => page.locator(l.cartes).evaluateAll((cs) => cs.map((c) => c.querySelector('button[aria-label="Voter ربح (chaud)"]') .className.split(" ").includes("bg-hot")));
        await ouvrir(page, l);
        const avant = await allerRetour(page, l);
        await page.goBack();
        demandes.length = 0;
        await page.waitForURL(SITE + l.adresse);
        await calme(page);
        await memeEndroit(page, l, avant);
        const deals = (await ids(page, l)).map((h) => h.slice(-10));
        const votees = new Set((await query("select d.public_id from votes v join deals d on d.id = v.deal_id where v.user_id = $1", [MEMBRE])).map((x) => x.public_id));
        await attendre("votes affichés comme dans la base", async () => {
          const vus = await votes();
          return deals.every((id, i) => votees.has(id) === vus[i]);
        });
        verifier(avant.n > MES_VOTES_MAX_IDS && demandes.every((n) => n > 0 && n <= MES_VOTES_MAX_IDS), `lots : ${demandes.join(", ")}`);
        const garde = await page.evaluate(() => JSON.stringify({ ...sessionStorage }));
        verifier(!/monVote|mesVotes|"chaud"|"froid"|Membre essai|"membre"/.test(garde), "donnée de compte ou vote dans le stockage");
        return `${avant.n} offres, lots de ${demandes.join(" + ")}`;
      },
      { connecte: true },
    ]
  ),
  [
    "i. retour arrière entre deux filtres",
    async ({ page }) => {
      const q = page.locator('input[type="search"]:visible').first();
      await ouvrir(page, ACCUEIL);
      await chargerPlus(page, ACCUEIL, 1);
      await q.fill("numéro 1");
      await page.waitForURL(/q=num/);
      await attendre("premier filtre", async () => (await page.locator(ACCUEIL.cartes).allTextContents()).every((t) => /numéro 1/.test(t)));
      const premier = await ids(page, ACCUEIL);
      await q.fill("numéro 2");
      await attendre("second filtre", async () => (await page.locator(ACCUEIL.cartes).allTextContents()).every((t) => /numéro 2/.test(t)));
      await page.goBack();
      await attendre("retour au premier filtre", async () => (await page.locator(ACCUEIL.cartes).allTextContents()).every((t) => /numéro 1/.test(t)));
      const n = (await ids(page, ACCUEIL)).join();
      verifier(n === premier.join(), "liste du premier filtre différente");
      await page.goBack();
      await page.waitForURL(`${SITE}/`);
      await attendre("sans filtre", async () => !(await page.locator(ACCUEIL.cartes).allTextContents()).every((t) => /numéro 1/.test(t)));
      verifier((await nombre(page, ACCUEIL)) === 24, `${await nombre(page, ACCUEIL)} offres sans filtre`);
    },
  ],
  [
    "j. curseur refusé après un retour : message actuel, liste conservée",
    async ({ page }) => {
      for (const l of [ACCUEIL, LISTES[4] ]) {
        await ouvrir(page, l);
        const avant = await allerRetour(page, l, 1);
        await retour(page, l);
        await page.route("**/api/v1/deals?*cursor=*", (r) => r.fulfill({ status: 400, json: { error: { code: "VALIDATION_ERROR", message: "curseur" } } }));
        await page.getByText(l.bouton, { exact: true }).click();
        await page.getByText("Impossible de charger les deals.").waitFor();
        verifier((await nombre(page, l)) === avant.n, "liste perdue");
        await page.unroute("**/api/v1/deals?*cursor=*");
      }
    },
  ],
  [
    "j. le visiteur fait défiler dès le retour : jamais ramené en arrière",
    async ({ page, navigateur }) => {
      if (navigateur === "webkit-mobile") return "sans objet : pas de molette simulée dans WebKit mobile";
      await ouvrir(page, ACCUEIL);
      const avant = await allerRetour(page, ACCUEIL, 2);
      await page.mouse.move(150, 300);
      await page.goBack();
      await page.waitForURL(`${SITE}/`);
      await page.locator(ACCUEIL.cartes).nth(avant.n - 1).waitFor({ state: "attached" });
      await page.mouse.wheel(0, -700);
      await page.waitForTimeout(1500);
      const h = await haut(page, ACCUEIL, avant.href);
      verifier(h !== null && h > avant.haut + 500, `ramené à ${h} px`);
    },
  ],
  [
    "j. cinq listes gardées au plus",
    async ({ page }) => {
      for (const s of ["/", "/?tri=score", "/?tri=recent", "/?ville=Rabat", "/?q=essai", "/categorie/electromenager", "/categorie/maison"]) {
        const l = { ...ACCUEIL, adresse: s };
        await ouvrir(page, l);
        await cliquer(page, l, (await viser(page, l, 3)).href);
      }
      const n = await page.evaluate(() => sessionStorage.length);
      verifier(n === 5, `${n} listes`);
    },
  ],
  [
    "e. logo : liste fraîche reçue pendant « Charger plus »",
    async ({ page }) => {
      const bouton = page.getByText(ACCUEIL.bouton, { exact: true });
      let lacher = () => {};
      let fraiche = false;
      await page.route(/:\d+\/\?_rsc=/, async (r) => {
        if (r.request().headers()["next-router-prefetch"]) return r.continue();
        await new Promise((ok) => (lacher = ok));
        await r.continue();
        fraiche = true;
      });
      await ouvrir(page, ACCUEIL);
      await calme(page);
      await page.locator('header a[href="/"]').first().click();
      await page.waitForTimeout(300);
      await bouton.click();
      lacher();
      await attendre("liste fraîche", async () => fraiche);
      await attendre("page suivante", async () => (await nombre(page, ACCUEIL)) === 48);
      await page.waitForTimeout(700);
      verifier((await nombre(page, ACCUEIL)) === 48 && sansDoublon(await ids(page, ACCUEIL)), "page suivante perdue");
    },
  ],
  [
    "k. aucune erreur d'hydratation, retour et rechargements compris",
    async ({ page }) => {
      for (const l of [ACCUEIL, LISTES[2], LISTES[4], LISTES[6]]) {
        await ouvrir(page, l);
        const avant = await allerRetour(page, l, 1);
        await page.reload({ waitUntil: "load" });
        await calme(page);
        await retour(page, l);
        await page.reload({ waitUntil: "load" });
        await calme(page);
        await memeEndroit(page, l, avant);
      }
    },
    { seul: true },
  ],
  [
    "j. page d'enseigne (liste entière du serveur) : position native",
    async ({ page }) => {
      const l = { ...ACCUEIL, adresse: "/enseigne/essai-retour" };
      await page.goto(SITE + l.adresse, { waitUntil: "load" });
      const cible = await viser(page, l, 15);
      const avant = { n: await nombre(page, l), ...cible };
      await cliquer(page, l, cible.href);
      await retour(page, l);
      return memeEndroit(page, l, avant);
    },
  ],
];

// --- exécution -------------------------------------------------------------------------------------------------------
const NAVIGATEURS = {
  "chromium-360": { moteur: pw.chromium, options: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  "chromium-1280": { moteur: pw.chromium, options: { viewport: { width: 1280, height: 800 } } },
  "webkit-mobile": { moteur: pw.webkit, options: { ...pw.devices["iPhone 13"] } },
};
const [voulus = Object.keys(NAVIGATEURS).join(","), filtre = ""] = process.argv.slice(2);

async function jouer(nom) {
  const { moteur, options } = NAVIGATEURS[nom];
  const navigateur = await moteur.launch();
  const lignes = [];
  const voulu = ESSAIS.filter(([n]) => n.startsWith(filtre));
  const ouvrier = async (file) => {
    for (let essai = file.shift(); essai; essai = file.shift()) {
      const [titre, f, o] = essai;
      const contexte = await navigateur.newContext(options);
      if (o?.connecte) await contexte.addCookies([{ name: "fid_session", value: "membre", url: SITE }]);
      // Photos servies ici, avec un délai : les cartes changent de hauteur après l'affichage, comme en vrai.
      await contexte.route("**/img/deals/**", async (r) => {
        await new Promise((ok) => setTimeout(ok, 40));
        await r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="${60 + (r.request().url().charCodeAt(r.request().url().length - 1) % 9) * 30}"/>`, headers: { "cache-control": "max-age=600" } }).catch(() => {});
      });
      const page = await contexte.newPage();
      page.setDefaultTimeout(15_000);
      page.setDefaultNavigationTimeout(20_000);
      const erreurs = [];
      // Défaut du site antérieur à ce lot, page lente : React démarre avant la fin de lecture du HTML et signale la fin manquante
      // (418, document encore « loading » ou lu depuis moins d'une demi-seconde). Compté à part ; les essais « k », joués seuls
      // sur une machine au calme, n'en tolèrent aucune.
      let enLecture = 0;
      await page.addInitScript(() =>
        addEventListener("error", (e) => {
          const lue = performance.getEntriesByType("navigation")[0]?.domInteractive ?? 0;
          if (/#418;/.test(e.message) && (document.readyState === "loading" || performance.now() - lue < 500)) console.debug("418 en lecture");
        })
      );
      const siens = [];
      page.on("pageerror", (e) => !/_rsc=.*access control checks/.test(e.message) && erreurs.push(e.message));
      page.on("console", (m) => {
        if (m.text() === "418 en lecture") enLecture++;
        if (/\[feed\]|\[evenement\]/.test(m.text())) siens.push(m.text());
        if (m.type() === "error" && !/Failed to load resource|Failed to fetch RSC payload|_rsc=.*access control checks|\[feed\]|\[evenement\]/.test(m.text())) erreurs.push(m.text());
      });
      try {
        const detail = (await f({ page, contexte, navigateur: nom })) ?? "";
        const autres = erreurs.filter((e) => !/#418;/.test(e) || o?.seul || enLecture-- <= 0);
        verifier(autres.length === 0, `erreur dans la console : ${autres[0]?.slice(0, 300)}`);
        lignes.push({ essai: titre, ok: true, detail });
      } catch (err) {
        lignes.push({ essai: titre, ok: false, detail: [err.message.split("\n")[0], ...siens].join(" | ").slice(0, 400) });
      }
      await contexte.close();
    }
  };
  const ensemble = voulu.filter(([, , o]) => !o?.seul);
  await Promise.all([ouvrier(ensemble), ouvrier(ensemble)]);
  return {
    nom,
    lignes,
    finir: async () => {
      await ouvrier(voulu.filter(([, , o]) => o?.seul));
      await navigateur.close();
      lignes.sort((a, b) => a.essai.localeCompare(b.essai));
    },
  };
}

let echecs = 0;
await semer();
const comptes = await fauxComptes();
const site = await demarrerSite(comptes.url);
const relais = await relayer();
try {
  for (const r of await Promise.all((voulus.split(",")).map(jouer))) {
    await r.finir();
    console.log(`\n${r.nom}`);
    for (const l of r.lignes) {
      if (!l.ok) echecs++;
      console.log(`${l.ok ? " ok -" : "FAIL -"} ${l.essai}${l.detail ? ` — ${l.detail}` : ""}`);
    }
    if (r.lignes.length === 0) throw new Error("aucun essai joué");
  }
} finally {
  relais.fermer();
  site.fermer();
  comptes.fermer();
  await closePool();
}
console.log(`\n${echecs === 0 ? "Tous les essais sont passés" : `${echecs} essai(s) en échec`}`);
process.exit(echecs === 0 ? 0 : 1);
