/**
 * TEXTES-1 — essais dans un vrai navigateur : bande défilante et bloc d'accueil (CONTRAT-V1, amendement 79).
 * Hors de `pnpm test` et de GitHub (navigateur, base et site compilé). Sur le poste :
 * 1. un PostgreSQL jetable avec les migrations (supabase/postgres), DATABASE_URL sur localhost ;
 * 2. pnpm --filter @fidwastafid/web build
 * 3. pnpm --filter @fidwastafid/web test:navigateur:accueil [début du nom d'un essai]
 * Playwright vient de apps/pipeline. Rien n'est écrit dans la base. Les essais attendent de vraies périodes de 12 secondes : ils
 * tournent ensemble, chacun dans son propre contexte, en une demi-minute environ.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const requis = createRequire(path.join(WEB, "package.json"));
const pw = createRequire(path.join(WEB, "../pipeline/package.json"))("playwright");
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) throw new Error("Base de test locale exigée (DATABASE_URL sur localhost)");
const PORT = Number(process.env.PORT_ESSAI ?? 3931);
// Jour sans événement en vue : la carte d'événement ne remplace pas le bloc.
const ADRESSE = `http://localhost:${PORT}/?date_test=2026-12-03`;
const PERIODE = 12_000;
const TOLERANCE = 1000;
const VITESSE = 1791.5 / 22; // px/s, mesurée avant TEXTES-1

const verifier = (ok, message) => {
  if (!ok) throw new Error(message);
};

async function demarrerSite() {
  const p = spawn(process.execPath, [requis.resolve("next/dist/bin/next"), "start", "-H", "localhost", "-p", String(PORT)], {
    cwd: WEB,
    env: { ...process.env, NODE_ENV: "production", APP_ENV: "preview", SUPABASE_URL: "http://127.0.0.1:9", SUPABASE_PUBLISHABLE_KEY: "essai", SUPABASE_SECRET_KEY: "essai" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let journal = "";
  p.stdout.on("data", (d) => (journal += d));
  p.stderr.on("data", (d) => (journal += d));
  for (let i = 0; i < 120 && p.exitCode === null; i++) {
    if (await fetch(`http://localhost:${PORT}/robots.txt`).then((r) => r.ok, () => false)) return p;
    await new Promise((r) => setTimeout(r, 250));
  }
  p.kill();
  throw new Error(`site non démarré :\n${journal}`);
}

/** Dans la page : note chaque changement de face, et la hauteur du bloc à chaque image affichée. */
function suivre() {
  const w = window;
  w.violations = [];
  document.addEventListener("securitypolicyviolation", (e) => w.violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  document.addEventListener("DOMContentLoaded", () => {
    const [fr] = document.querySelectorAll(".hero-face");
    const bloc = fr.parentElement.parentElement;
    w.faces = [];
    w.hauteurs = new Set();
    new MutationObserver(() => w.faces.push({ t: performance.now(), langue: fr.inert ? "ar" : "fr" })).observe(fr, { attributeFilter: ["inert"] });
    const image = () => {
      w.hauteurs.add(bloc.getBoundingClientRect().height);
      requestAnimationFrame(image);
    };
    image();
  });
}

const bouton = (p) => p.locator("div:has(> .hero-face) + div > button");
const langue = (p) => p.evaluate(() => (document.querySelector(".hero-face").inert ? "ar" : "fr"));
const changements = (p) => p.evaluate(() => window.faces);
const maintenant = (p) => p.evaluate(() => performance.now());
const pret = (p) => p.waitForFunction(() => document.querySelector("div:has(> .hero-face) + div > button")?.disabled === false);

/** La cause de pause tient plus d'une période sans changement ; une fois levée, la face change après une période entière. */
async function pausePuisReprise(p, poser, lever) {
  await poser();
  await p.waitForTimeout(PERIODE + TOLERANCE);
  verifier((await changements(p)).length === 0, "la face a changé pendant la pause");
  const t = await maintenant(p);
  await lever();
  await p.waitForFunction(() => window.faces.length === 1, null, { timeout: PERIODE + 3 * TOLERANCE });
  const apres = (await changements(p))[0].t - t;
  verifier(Math.abs(apres - PERIODE) < TOLERANCE, `reprise après ${Math.round(apres)} ms`);
  return `pause tenue ${(PERIODE + TOLERANCE) / 1000} s, reprise après ${(apres / 1000).toFixed(1)} s`;
}

/** Débordement, texte ou bouton coupé, motif derrière un texte : mesuré sur la face affichée. */
const mesurerFace = (p) =>
  p.evaluate(() => {
    const face = [...document.querySelectorAll(".hero-face")].find((f) => !f.inert);
    const bloc = face.parentElement.parentElement;
    const cadre = bloc.getBoundingClientRect();
    const defauts = [];
    if (document.documentElement.scrollWidth > window.innerWidth) defauts.push("page plus large que l'écran");
    const motif = face.querySelector("svg").getBoundingClientRect();
    const marcheur = document.createTreeWalker(bloc, NodeFilter.SHOW_TEXT);
    while (marcheur.nextNode()) {
      const n = marcheur.currentNode;
      if (!n.textContent.trim() || n.parentElement.closest("[inert]")) continue;
      const plage = document.createRange();
      plage.selectNodeContents(n);
      for (const r of plage.getClientRects()) {
        if (r.width === 0) continue;
        if (r.left < cadre.left || r.right > cadre.right || r.top < cadre.top || r.bottom > cadre.bottom) defauts.push(`coupé : ${n.textContent}`);
        if (motif.width > 0 && r.left < motif.right && r.right > motif.left && r.top < motif.bottom && r.bottom > motif.top) defauts.push(`motif derrière : ${n.textContent}`);
      }
    }
    for (const b of bloc.querySelectorAll("button, a")) {
      const r = b.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.left < cadre.left || r.right > cadre.right || r.bottom > cadre.bottom || b.scrollWidth > b.clientWidth) defauts.push(`bouton coupé : ${b.textContent}`);
    }
    const h = bloc.querySelector("button").getBoundingClientRect().height;
    if (h < 44) defauts.push(`bouton de ${h} px`);
    const cartes = [...face.querySelectorAll(".hero-steps-anim > div")].map((c) => c.getBoundingClientRect());
    return { defauts, sens: cartes[0].left - cartes[1].left, hauteur: cadre.height };
  });

const ESSAIS = [
  ...[320, 360, 375, 390, 412, 768, 820, 1024, 1440].map((largeur) => [
    `${largeur} px : alternance à 12 s, hauteur fixe, rien de coupé dans les deux langues`,
    { viewport: { width: largeur, height: 900 } },
    async (p) => {
      await pret(p);
      verifier((await langue(p)) === "fr", "le français n'est pas affiché d'abord");
      await p.waitForTimeout(700); // fin de l'animation d'arrivée
      const fr = await mesurerFace(p);
      await p.waitForFunction(() => window.faces.length === 1, null, { timeout: PERIODE + 3 * TOLERANCE });
      await p.waitForTimeout(700);
      const ar = await mesurerFace(p);
      await p.waitForFunction(() => window.faces.length === 2, null, { timeout: PERIODE + 3 * TOLERANCE });
      const [a, b] = await changements(p);
      verifier(a.langue === "ar" && b.langue === "fr", "ordre des langues");
      verifier(Math.abs(b.t - a.t - PERIODE) < TOLERANCE && a.t < PERIODE + 3 * TOLERANCE, `changements à ${a.t} et ${b.t} ms`);
      verifier(fr.defauts.length + ar.defauts.length === 0, [...fr.defauts, ...ar.defauts].join(" ; "));
      if (largeur >= 768) verifier(fr.sens < 0 && ar.sens > 0, "cartes : 1 à gauche en français, 1 à droite en arabe");
      const h = await p.evaluate(() => [...window.hauteurs]);
      verifier(h.length === 1, `hauteurs vues : ${h.join(", ")}`);
      return `hauteur ${h[0]} px, écart 0 ; ${((b.t - a.t) / 1000).toFixed(2)} s entre deux faces`;
    },
  ]),
  ["pause au survol", {}, (p) => pausePuisReprise(p, () => p.locator(".hero-face").first().hover(), () => p.mouse.move(2, 2))],
  [
    "pause au toucher",
    { viewport: { width: 390, height: 1400 }, hasTouch: true, isMobile: true },
    (p) => pausePuisReprise(p, () => p.locator("h1").tap(), () => p.locator(".ticker-track").evaluate(() => {}).then(() => p.touchscreen.tap(5, 5))),
  ],
  ["pause au clavier", {}, (p) => pausePuisReprise(p, async () => {
    // Tabulation réelle jusqu'au bouton du bloc.
    for (let i = 0; i < 80 && !(await bouton(p).evaluate((b) => b === document.activeElement)); i++) await p.keyboard.press("Tab");
    verifier(await bouton(p).evaluate((b) => b === document.activeElement), "bouton jamais atteint au clavier");
  }, () => p.keyboard.press("Tab"))],
  ["pause quand l'onglet est caché (état simulé)", {}, (p) => {
    const onglet = (cache) => p.evaluate((c) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => c });
      document.dispatchEvent(new Event("visibilitychange"));
    }, cache);
    return pausePuisReprise(p, () => onglet(true), () => onglet(false));
  }],
  ["pause hors de l'écran", { viewport: { width: 1280, height: 420 } }, (p) =>
    pausePuisReprise(p, () => p.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" })).then(async () => {
      verifier(await p.evaluate(() => document.querySelector("h1").closest(".rounded-2xl").getBoundingClientRect().bottom < 0), "bloc encore visible");
    }), () => p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })))],
  ["bouton : change de langue, garde le focus, arrête l'alternance, n'enregistre rien", {}, async (p, contexte) => {
    const etat = () => bouton(p).evaluate((b) => `${b.textContent}|${b.lang}|${b === document.activeElement}`);
    await p.keyboard.press("Tab");
    await bouton(p).focus();
    await p.keyboard.press("Enter");
    verifier((await langue(p)) === "ar" && (await etat()) === "Français|fr|true", await etat());
    await bouton(p).evaluate((b) => b.blur());
    await p.waitForTimeout(PERIODE + TOLERANCE);
    verifier((await changements(p)).length === 1, "l'alternance a continué");
    await bouton(p).click();
    verifier((await langue(p)) === "fr" && (await etat()) === "العربية|ar-MA|true", await etat());
    await p.mouse.move(2, 2);
    const garde = await p.evaluate(() => [localStorage.length, Object.keys(sessionStorage).filter((c) => /langue|hero|face/i.test(c)).length].join());
    verifier(garde === "0,0" && (await contexte.cookies()).length === 0, `gardé dans le navigateur : ${garde}`);
  }],
  ["mouvement réduit : aucune alternance, bande arrêtée, le bouton suffit", { reducedMotion: "reduce" }, async (p) => {
    await p.waitForTimeout(PERIODE + TOLERANCE);
    verifier((await changements(p)).length === 0, "la face a changé");
    verifier((await p.locator(".ticker-track").evaluate((t) => getComputedStyle(t).animationName)) === "none", "la bande défile");
    await bouton(p).click();
    verifier((await langue(p)) === "ar", "le bouton ne change pas la langue");
  }],
  ["sans JavaScript : face française seule, un h1", { javaScriptEnabled: false }, async (p) => {
    verifier(await p.locator("h1").isVisible(), "h1 invisible");
    verifier((await p.locator("h1").count()) === 1, "plusieurs h1");
    verifier(!(await p.locator(".hero-face-cachee").isVisible()), "face arabe visible");
  }],
  ["bande : vitesse d'avant, boucle exacte, pause au survol", { viewport: { width: 1440, height: 900 } }, async (p) => {
    const x = () => p.evaluate(() => [performance.now(), document.querySelector(".ticker-track").getBoundingClientRect().left]);
    await p.waitForTimeout(500);
    const [t1, x1] = await x();
    await p.waitForTimeout(4000);
    const [t2, x2] = await x();
    const vitesse = ((x1 - x2) / (t2 - t1)) * 1000;
    verifier(Math.abs(vitesse - VITESSE) < 1, `${vitesse.toFixed(1)} px/s au lieu de ${VITESSE.toFixed(1)}`);
    const [a, b] = await p.locator(".ticker-track > div").evaluateAll((d) => d.map((e) => e.getBoundingClientRect().width));
    verifier(a === b && a >= 1440, `copies de ${a} et ${b} px`);
    await p.locator(".ticker-track").hover({ force: true, position: { x: 1500, y: 5 } }).catch(() => p.mouse.move(700, 100));
    const y = await p.locator(".ticker-track").evaluate((e) => e.getBoundingClientRect().top + 5);
    await p.mouse.move(700, y);
    await p.waitForTimeout(300);
    const [, x3] = await x();
    await p.waitForTimeout(500);
    verifier((await x())[1] === x3, "la bande défile au survol");
    return `${vitesse.toFixed(1)} px/s (avant : ${VITESSE.toFixed(1)})`;
  }],
];

const site = await demarrerSite();
let echecs = 0;
try {
  const nav = await pw.chromium.launch();
  // Pages ouvertes l'une après l'autre (treize ouvertures au même instant bloquent Chromium) ; les attentes, elles, se recouvrent.
  let ouverture = Promise.resolve();
  const ouvrir = (p) => (ouverture = ouverture.then(() => p.goto(ADRESSE, { waitUntil: "load" })));
  await Promise.all(
    ESSAIS.filter(([nom]) => nom.startsWith(process.argv[2] ?? "")).map(async ([nom, options, essai]) => {
      const contexte = await nav.newContext({ viewport: { width: 1280, height: 900 }, ...options });
      const p = await contexte.newPage();
      const erreurs = [];
      p.on("pageerror", (e) => erreurs.push(e.message));
      p.on("console", (m) => /Content Security Policy|hydrat/i.test(m.text()) && erreurs.push(m.text()));
      try {
        if (options.javaScriptEnabled !== false) await p.addInitScript(suivre);
        await ouvrir(p);
        if (options.javaScriptEnabled !== false) await pret(p);
        const vu = await essai(p, contexte);
        if (options.javaScriptEnabled !== false) erreurs.push(...(await p.evaluate(() => window.violations)));
        verifier(erreurs.length === 0, `erreurs du navigateur : ${erreurs.join(" ; ")}`);
        console.log(`✓ ${nom}${vu ? ` — ${vu}` : ""}`);
      } catch (e) {
        echecs++;
        console.log(`✗ ${nom} — ${e.message}`);
      } finally {
        await contexte.close();
      }
    })
  );
  await nav.close();
} finally {
  site.kill();
}
console.log(echecs === 0 ? "Tout est vert." : `${echecs} échec(s)`);
process.exit(echecs === 0 ? 0 : 1);
