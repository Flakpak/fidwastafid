/**
 * CLICS-1 — essais dans de vrais navigateurs : clics vers les enseignes et affichages (amendement 70).
 * Mêmes préparatifs que retourFil.mjs (base jetable, site compilé). Les offres de la base d'essai sont EFFACÉES.
 *   pnpm --filter @fidwastafid/web test:navigateur:clics [chromium-360,chromium-1280,webkit-mobile] [début du nom d'un essai]
 */
import { readFileSync } from "node:fs";
import { closePool, query } from "@fidwastafid/db";
import { ADMIN, demarrerSite, fauxComptes, MEMBRE, pw, relayer, SITE } from "./commun.mjs";

const BOUTIQUE = "https://essai-clics.test";
const offre = (i) => `cnav${String(i).padStart(6, "0").replace(/\d/g, (c) => "abcdefghkm"[c])}`;

async function semer() {
  const [t] = await query("select to_regclass('public.clics')::text as t");
  if (!t.t) await query(`begin; ${readFileSync(new URL("../../../../packages/db/migrations-serveur/0005_clics_enseignes.sql", import.meta.url), "utf8")}; commit;`);
  await query("delete from clics");
  await query("delete from clics_jour");
  await query("delete from deals");
  await query("delete from evenement_editions where evenement = 'soldes-hiver'");
  const [e] = await query("insert into enseignes (slug, nom) values ('essai-clics-nav', 'Enseigne Essai') on conflict (slug) do update set nom = excluded.nom returning id::text");
  await query(
    `insert into deals (public_id, titre, enseigne_id, ville, categorie, type, prix_promo, prix_normal, description, lien, image_key, statut, score, created_at, vu_le)
     select v.id, 'Air fryer essai ' || v.i || ' ' || (3 + v.i % 6) || 'L', $1, 'Rabat', 'Électroménager', 'les_deux', 500 + v.i, 1500, 'Description', $2 || '/p' || v.i,
            'deals/' || v.id || '.webp', 'publie', v.i % 40, now() - v.i * interval '1 minute', now()
       from unnest($3::text[]) with ordinality as v(id, i)`,
    [e.id, BOUTIQUE, Array.from({ length: 120 }, (_, i) => offre(i + 1))]
  );
  await query("insert into evenement_editions (evenement, edition, etat, debut, fin_fenetre, ouverte_le) values ('soldes-hiver', '2027', 'ouverte', public.jour_maroc() - 1, public.jour_maroc() + 60, now())");
  await query("insert into deal_evenements (deal_id, evenement, edition, signal, libelle) select id, 'soldes-hiver', '2027', 'S2', 'SOLDES' from deals");
  await query("insert into users (id, public_id, pseudo) values ($1, 'membreessa', 'Membre essai'), ($2, 'adminessai', 'Admin essai') on conflict (id) do nothing", [MEMBRE, ADMIN]);
  await query("insert into admins (id) values ($1) on conflict do nothing", [ADMIN]);
}

const verifier = (vrai, detail) => {
  if (!vrai) throw new Error(detail);
};
const lignes = (pays) => query("select * from clics where pays = $1 order by id", [pays]);
/** Attend `n` lignes, puis vérifie qu'aucune de plus n'arrive. */
async function attendreLignes(pays, n) {
  for (let i = 0; i < 100 && (await lignes(pays)).length < n; i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 500));
  const l = await lignes(pays);
  verifier(l.length === n, `${l.length} ligne(s) au lieu de ${n}`);
  return l;
}
async function ouvrir(page, adresse, options) {
  await page.goto(SITE + adresse, { waitUntil: "load", ...options });
  await page.waitForTimeout(700);
}
/** Agit sur un lien et vérifie que l'enseigne s'ouvre. */
async function versEnseigne(page, action) {
  const [onglet] = await Promise.all([page.context().waitForEvent("page"), action()]);
  await onglet.waitForURL(`${BOUTIQUE}/**`);
  await onglet.close();
}
const lien = (page, bouton, n = 0) => page.locator(`a[data-clic="${bouton}"]:visible`).nth(n);
const attendu = (l, champs) => {
  const e = Object.entries(champs).filter(([k, v]) => l[k] !== v);
  verifier(e.length === 0, e.map(([k, v]) => `${k} : ${l[k]} au lieu de ${v}`).join(", "));
};

const PAGES = [
  ["accueil", "/", "carte"],
  ["categorie", "/categorie/electromenager", "carte"],
  ["enseigne", "/enseigne/essai-clics-nav", "carte"],
  ["bons_plans", "/bons-plans/soldes-hiver", "carte"],
  ["prix", "/prix/air-fryer", "prix"],
  ["arabe", "/ar", "arabe"],
];

const ESSAIS = [
  ...PAGES.map(([type, adresse, bouton]) => [
    `a. bouton ${bouton}, page ${type}`,
    async ({ page, pays, mobile }) => {
      await ouvrir(page, adresse);
      await versEnseigne(page, () => lien(page, bouton, 2).click());
      const [l] = await attendreLignes(pays, 1);
      attendu(l, { page: type, bouton, rang: 3, langue: type === "arabe" ? "ar" : "fr", appareil: mobile ? "mobile" : "ordinateur", enseigne: "essai-clics-nav", provenance: null });
      if (type === "categorie") attendu(l, { filtre_categorie: "Électroménager" });
    },
  ]),
  ...["fiche_principal", "fiche_details"].map((bouton, i) => [
    `a. bouton ${bouton}`,
    async ({ page, pays }) => {
      await ouvrir(page, `/deal/${offre(50 + i)}`);
      await versEnseigne(page, () => lien(page, bouton).click());
      attendu((await attendreLignes(pays, 1))[0], { page: "fiche", bouton, rang: null, offre: offre(50 + i) });
    },
  ]),
  [
    "b. clavier, puis bouton du milieu, puis clic droit (non compté)",
    async ({ page, contexte, pays, mobile }) => {
      await ouvrir(page, "/");
      await versEnseigne(page, async () => {
        await lien(page, "carte", 0).focus();
        await page.keyboard.press("Enter");
      });
      await attendreLignes(pays, 1);
      if (mobile) return "clavier seulement sur mobile";
      // Onglet d'arrière-plan : Playwright annonce son ouverture mais ne suit pas son chargement.
      await Promise.all([contexte.waitForEvent("page"), lien(page, "carte", 1).click({ button: "middle" })]);
      await attendreLignes(pays, 2);
      await lien(page, "carte", 2).click({ button: "right" });
      await attendreLignes(pays, 2);
    },
  ],
  [
    "c. double clic : une ligne",
    async ({ page, pays }) => {
      await ouvrir(page, `/deal/${offre(53)}`);
      await lien(page, "fiche_principal").dblclick();
      await attendreLignes(pays, 1);
    },
  ],
  [
    "d. robot déclaré : enseigne ouverte, aucune ligne",
    async ({ page, pays }) => {
      await ouvrir(page, `/deal/${offre(54)}`);
      await versEnseigne(page, () => lien(page, "fiche_principal").click());
      await attendreLignes(pays, 0);
    },
    { agent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
  ],
  [
    "d. administrateur : aucune ligne ; membre : une ligne, sans son compte",
    async ({ page, contexte, pays }) => {
      await contexte.addCookies([{ name: "fid_session", value: "admin", url: SITE }]);
      await ouvrir(page, `/deal/${offre(55)}`);
      await versEnseigne(page, () => lien(page, "fiche_principal").click());
      await attendreLignes(pays, 0);
      await contexte.addCookies([{ name: "fid_session", value: "membre", url: SITE }]);
      await ouvrir(page, `/deal/${offre(56)}`);
      await versEnseigne(page, () => lien(page, "fiche_principal").click());
      const l = JSON.stringify(await attendreLignes(pays, 1));
      verifier(!l.includes(MEMBRE) && !l.includes("membreessa"), "compte présent");
    },
  ],
  [
    "e. offre expirée puis supprimée pendant la visite",
    async ({ page, pays, rang }) => {
      const [expiree, supprimee] = [offre(60 + rang), offre(70 + rang)];
      await ouvrir(page, `/deal/${expiree}`);
      await query("update deals set statut = 'expire' where public_id = $1", [expiree]);
      await versEnseigne(page, () => lien(page, "fiche_principal").click());
      await attendreLignes(pays, 1);
      await ouvrir(page, `/deal/${supprimee}`);
      await query("delete from deals where public_id = $1", [supprimee]);
      await versEnseigne(page, () => lien(page, "fiche_principal").click());
      await attendreLignes(pays, 1);
    },
  ],
  ...[
    ["Google", { referer: "https://www.google.com/" }, "", "google.com"],
    ["WhatsApp", { referer: "https://l.whatsapp.com/" }, "", "l.whatsapp.com"],
    ["directe", {}, "", null],
    ["campagne", { referer: "https://l.facebook.com/" }, "?utm_source=facebook&utm_medium=post&utm_campaign=soldes", "l.facebook.com"],
  ].map(([nom, options, codes, provenance]) => [
    `f. provenance ${nom}, gardée d'une page à l'autre`,
    async ({ page, pays }) => {
      await ouvrir(page, `/${codes}`, options);
      await page.locator('main a[href^="/deal/"]:visible').first().click();
      await page.waitForURL("**/deal/**");
      await versEnseigne(page, () => lien(page, "fiche_principal").click());
      const [l] = await attendreLignes(pays, 1);
      attendu(l, { page: "fiche", provenance, utm_source: codes ? "facebook" : null, utm_medium: codes ? "post" : null, utm_campaign: codes ? "soldes" : null });
    },
  ]),
  [
    "g. filtres, tri et recherche",
    async ({ page, pays }) => {
      await ouvrir(page, "/?ville=Rabat&tri=recent&q=air%20fryer");
      await versEnseigne(page, () => lien(page, "carte").click());
      attendu((await attendreLignes(pays, 1))[0], { filtre_ville: "Rabat", tri: "recent", recherche: "air fryer", rang: 1 });
    },
  ],
  [
    "h. affichages : cartes vues une seconde, une fois par visite, fiche comptée, rien de gardé dans le navigateur",
    async ({ page, contexte, relais, adresse }) => {
      let vues = [];
      const vider = async () => {
        // Onglet masqué puis repris ; pas de faux « pagehide » : Next abandonnerait ses navigations suivantes.
        await page.evaluate(() => {
          Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
          document.dispatchEvent(new Event("visibilitychange"));
          delete document.visibilityState;
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await page.waitForTimeout(400);
        vues = relais.affichages.filter((a) => a.adresse === adresse).flatMap((a) => a.vues);
      };
      const stockage = () => page.evaluate(() => JSON.stringify([Object.keys(localStorage), document.cookie]));
      await ouvrir(page, "/");
      await page.evaluate(() => (window.memeVisite = true));
      const avant = await stockage();
      await page.locator("[data-offre]").first().evaluate((c) => c.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(1500);
      await vider();
      const visibles = await page.locator("[data-offre]").evaluateAll((cs) =>
        cs.filter((c) => {
          const r = c.getBoundingClientRect();
          return (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height >= 0.52;
        }).map((c) => c.dataset.offre)
      );
      const accueil = vues.filter((v) => v.page === "accueil").map((v) => v.offre);
      verifier(visibles.length > 0 && visibles.every((v) => accueil.includes(v)) && accueil.length <= visibles.length + 8, `${accueil.length} vues, ${visibles.length} visibles`);
      await page.evaluate(() => scrollBy(0, 900));
      await page.waitForTimeout(1600);
      await page.locator('main [data-offre] a[href^="/deal/"]:visible').nth(3).click();
      await page.waitForURL("**/deal/**");
      await page.waitForTimeout(800);
      await vider();
      verifier(vues.filter((v) => v.page === "fiche" && page.url().includes(v.offre)).length === 1, "fiche non comptée");
      await page.goBack();
      await page.waitForTimeout(2000);
      await vider();
      verifier(await page.evaluate(() => window.memeVisite), "page rechargée : ce n'est plus la même visite");
      const cles = vues.map((v) => `${v.page}|${v.offre}`);
      verifier(new Set(cles).size === cles.length, "une carte comptée deux fois dans la visite");
      verifier((await stockage()) === avant && (await contexte.cookies()).length === 0, "quelque chose est gardé dans le navigateur");
      return `${cles.length} affichages`;
    },
  ],
  [
    "z. site arrêté pendant le clic : l'enseigne s'ouvre, aucune erreur",
    async ({ page, pays, relais }) => {
      await ouvrir(page, `/deal/${offre(57)}`);
      relais.panne = true;
      try {
        const debut = Date.now();
        await versEnseigne(page, () => lien(page, "fiche_principal").click());
        verifier(Date.now() - debut < 3000, "ouverture retardée");
      } finally {
        relais.panne = false;
      }
      await attendreLignes(pays, 0);
    },
    { seul: true },
  ],
];

const BUREAU = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const TELEPHONE = "Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const NAVIGATEURS = {
  "chromium-360": { moteur: pw.chromium, options: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, userAgent: TELEPHONE }, mobile: true },
  "chromium-1280": { moteur: pw.chromium, options: { viewport: { width: 1280, height: 800 }, userAgent: BUREAU }, mobile: false },
  "webkit-mobile": { moteur: pw.webkit, options: { ...pw.devices["iPhone 13"] }, mobile: true },
};
const [voulus = Object.keys(NAVIGATEURS).join(","), filtre = ""] = process.argv.slice(2);

async function jouer(nom, relais) {
  const { moteur, options, mobile } = NAVIGATEURS[nom];
  const rang = Object.keys(NAVIGATEURS).indexOf(nom);
  const navigateur = await moteur.launch();
  const resultats = [];
  const essais = ESSAIS.map((e, i) => [...e.slice(0, 2), e[2] ?? {}, i]).filter(([n]) => n.startsWith(filtre));
  const ouvrier = async (file) => {
    for (let essai = file.shift(); essai; essai = file.shift()) {
      const [titre, f, o, i] = essai;
      // Un pays et une adresse par essai : ils séparent les lignes, et prouvent que l'en-tête de Cloudflare est lu.
      const pays = "ABC"[rang] + String.fromCharCode(65 + i);
      const adresse = `198.51.100.${rang * 50 + i + 1}`;
      const contexte = await navigateur.newContext({
        ...options,
        ...(o.agent ? { userAgent: o.agent } : {}),
        extraHTTPHeaders: { "cf-ipcountry": pays, "x-forwarded-for": adresse },
      });
      await contexte.route(`${BOUTIQUE}/**`, (r) => r.fulfill({ contentType: "text/html", body: "<title>Enseigne</title>" }));
      await contexte.route("**/img/deals/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }));
      const page = await contexte.newPage();
      page.setDefaultTimeout(15_000);
      const erreurs = [];
      page.on("pageerror", (e) => !/_rsc=|#418;/.test(e.message) && erreurs.push(e.message));
      try {
        const detail = (await f({ page, contexte, pays, mobile, rang, relais, adresse })) ?? "";
        verifier(erreurs.length === 0, `erreur dans la page : ${erreurs[0]}`);
        resultats.push({ titre, ok: true, detail });
      } catch (err) {
        resultats.push({ titre, ok: false, detail: err.message.split("\n").slice(0, 3).join(" ").slice(0, 400) });
      }
      await contexte.close();
    }
  };
  const ensemble = essais.filter(([, , o]) => !o.seul);
  await Promise.all([ouvrier(ensemble), ouvrier(ensemble)]);
  return {
    nom,
    resultats,
    finir: async () => {
      await ouvrier(essais.filter(([, , o]) => o.seul));
      await navigateur.close();
      resultats.sort((a, b) => a.titre.localeCompare(b.titre));
    },
  };
}

let echecs = 0;
await semer();
const comptes = await fauxComptes();
const site = await demarrerSite(comptes.url);
const relais = await relayer();
try {
  for (const r of await Promise.all(voulus.split(",").map((n) => jouer(n, relais)))) {
    await r.finir();
    console.log(`\n${r.nom}`);
    if (r.resultats.length === 0) throw new Error("aucun essai joué");
    for (const l of r.resultats) {
      if (!l.ok) echecs++;
      console.log(`${l.ok ? " ok -" : "FAIL -"} ${l.titre}${l.detail ? ` — ${l.detail}` : ""}`);
    }
  }
  const base = JSON.stringify([await query("select * from clics"), await query("select * from clics_jour")]);
  const propre = ![base, site.journal()].some((t) => t.includes("198.51.100.") || t.includes(MEMBRE) || t.includes("[mesures]"));
  if (!propre) echecs++;
  console.log(`\n${propre ? " ok -" : "FAIL -"} ni adresse IP, ni compte, ni erreur de mesure en base et dans le journal du site`);
} finally {
  relais.fermer();
  site.fermer();
  comptes.fermer();
  await closePool();
}
console.log(`\n${echecs === 0 ? "Tous les essais sont passés" : `${echecs} essai(s) en échec`}`);
process.exit(echecs === 0 ? 0 : 1);
