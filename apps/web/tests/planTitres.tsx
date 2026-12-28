import { mock } from "node:test";
import { prerender } from "react-dom/static";
import type { ReactElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import type { Deal } from "@fidwastafid/schemas";

/**
 * Plan des titres par gabarit (lot SEO-H) : les vraies pages, lectures de
 * données simulées. Un seul H1, aucun saut de niveau, cartes en h3 sous un
 * titre de section h2 ; sans titre de section, elles restent en h2.
 */

let n = 0;
function deal(prixPromo: number): Deal & { vuLe: string } {
  n++;
  return {
    publicId: `seoh${String(n).padStart(6, "0")}`,
    titre: `Produit ${n}`,
    enseigneSlug: "marjane",
    enseigneNom: "Marjane",
    categorie: "Maison",
    type: "en_ligne",
    prixPromo,
    prixNormal: 100,
    statut: "publie",
    score: 0,
    submitterPublicId: null,
    submitterPseudo: null,
    submitterCouleurAvatar: null,
    commentairesCount: 0,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    vuLe: "2026-12-01T10:00:00.000Z",
  };
}
const DEALS = [deal(40), deal(45), deal(50), deal(55), deal(60)];
const FICHE = deal(30);
const ANNONCE = deal(35);
let jour = "2026-12-16";
let annonces: Deal[] = [];
let enseignes: { slug: string; nom: string }[] = [];
let constatees: { evenement: string; annee: number; debut: string; finFenetre: string; fermee: boolean }[] = [];

const simuler = (chemin: string, exports: Record<string, unknown>) =>
  mock.module(new URL(chemin, import.meta.url).href, { namedExports: exports });

simuler("../src/components/SiteHeader.tsx", { SiteHeader: () => null });
simuler("../src/components/SiteFooter.tsx", { SiteFooter: () => null });
simuler("../src/components/JsonLd.tsx", { JsonLd: () => null });
simuler("../src/app/polices.ts", { CLASSE_ANTON: "anton" });
simuler("../src/lib/currentUser.ts", { resolveCurrentUser: async () => null });
simuler("../src/lib/feedServeur.ts", {
  fetchFeed: async () => ({ data: DEALS, nextCursor: null }),
  fetchTotal: async () => DEALS.length,
  versSearchParams: (p: Record<string, string>) => new URLSearchParams(p),
});
simuler("../src/app/api/v1/_lib/hubs.ts", {
  categoriesFiltre: async () => [],
  categoriesIndexables: async () => [],
  compterCategories: async () => [],
  compterEnseignes: async () => [],
  fetchDealsEvenement: async () => DEALS,
  fetchDealsAnnonces: async () => annonces,
  resumeAnnonces: async () => ({ nombre: annonces.length, enseignes }),
  fetchListeEvenement: async () => ({ data: annonces, nextCursor: null, complement: DEALS, total: 6, categories: [], petitPrix: false }),
  jourDeLaPage: async () => ({ jour, maintenant: Date.parse(`${jour}T12:00:00Z`) }),
});
const { avecEditionsConstatees } = await import("../src/lib/hubs.js");
simuler("../src/app/api/v1/_lib/evenements.ts", {
  evenementsDuSite: async () => avecEditionsConstatees(constatees),
  vitrineEvenement: async () => ({ deals: DEALS, nombre: DEALS.length, edition: null }),
});
simuler("../src/app/api/v1/_lib/votes.ts", { fetchMesVotes: async () => ({}) });
simuler("../src/app/api/v1/_lib/deals.ts", {
  estActifSeo: () => true,
  fetchCibleDoublon: async () => null,
  fetchCibleFusion: async () => null,
  fetchProtege: async () => true,
});
simuler("../src/app/api/v1/_lib/dealsLies.ts", { fetchDealsLies: async () => DEALS.slice(0, 2), fetchPromosMemeCategorie: async () => [] });
simuler("../src/app/api/v1/_lib/historiquePrix.ts", { fetchRelevesDeal: async () => [] });
simuler("../src/app/api/v1/deals/route.ts", { GET: async () => Response.json({ data: DEALS }) });
simuler("../src/app/api/v1/enseignes/route.ts", { GET: async () => Response.json({ data: [{ slug: "marjane", nom: "Marjane" }] }) });
simuler("../src/app/api/v1/deals/[publicId]/route.ts", { GET: async () => Response.json(FICHE) });
simuler("../src/app/api/v1/deals/[publicId]/commentaires/route.ts", { GET: async () => Response.json({ data: [] }) });
simuler("../src/lib/dealImageStorage.ts", { fetchDealImageBytes: async () => null });

const { default: Accueil } = await import("../src/app/page.js");
const { default: Categorie } = await import("../src/app/categorie/[slug]/page.js");
const { default: Enseigne } = await import("../src/app/enseigne/[slug]/page.js");
const { default: Evenement } = await import("../src/app/bons-plans/[evenement]/page.js");
const { default: Fiche } = await import("../src/app/deal/[slugAndId]/page.js");
const { default: Calendrier } = await import("../src/app/bons-plans/page.js");

const ROUTEUR = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
const p = <T,>(v: T) => Promise.resolve(v);

/** Niveaux des titres de la page, panneaux modaux fermés exclus. */
async function plan(page: Promise<ReactElement>): Promise<string> {
  const { prelude } = await prerender(<AppRouterContext.Provider value={ROUTEUR as never}>{await page}</AppRouterContext.Provider>);
  const html = await new Response(prelude).text();
  return [...html.replace(/<dialog[\s\S]*?<\/dialog>/g, "").matchAll(/<(h[1-6])[\s>]/g)].map((m) => m[1]).join(" ");
}

let pass = 0;
let fail = 0;
async function check(label: string, page: () => Promise<ReactElement>, attendu: string) {
  const obtenu = await plan(page());
  const niveaux = obtenu.split(" ").map((h) => Number(h[1]));
  const sain =
    niveaux[0] === 1 && niveaux.filter((x) => x === 1).length === 1 && niveaux.every((x, i) => i === 0 || x <= niveaux[i - 1]! + 1);
  if (sain && obtenu === attendu) {
    pass++;
    console.log(`  ok  - ${label} : ${obtenu}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label} : obtenu « ${obtenu} », attendu « ${attendu} »`);
  }
}

const cartes = (niveau: string, combien: number) => Array(combien).fill(niveau).join(" ");
const evenement = (slug: string) => () => Evenement({ params: p({ evenement: slug }), searchParams: p({}) });

console.log("plan des titres par gabarit (SEO-H)");
// Listes sans titre de section : les cartes suivent le H1, en h2.
await check("accueil", () => Accueil({ searchParams: p({}) }), `h1 ${cartes("h2", 5)}`);
await check("recherche (accueil avec ?q=)", () => Accueil({ searchParams: p({ q: "produit" }) }), `h1 ${cartes("h2", 5)}`);
await check("catégorie", () => Categorie({ params: p({ slug: "maison" }), searchParams: p({}) }), `h1 ${cartes("h2", 5)}`);
await check("enseigne", () => Enseigne({ params: p({ slug: "marjane" }) }), `h1 ${cartes("h2", 5)}`);
// Page événement : « Les meilleures promos » (ligne de 5 cartes, sa copie et la grille statique de 4), liste, questions.
await check(
  "soldes d'hiver, sans offre rattachée",
  evenement("soldes-hiver"),
  `h1 h2 ${cartes("h3", 14)} h2 ${cartes("h3", 5)} h2 ${cartes("h3", 4)}`
);
jour = "2027-02-15";
annonces = [ANNONCE];
await check("Ramadan, avec offre rattachée", evenement("ramadan"), `h1 h2 ${cartes("h3", 14)} h2 h3 h2 ${cartes("h3", 5)}`);
// Édition constatée des soldes d'hiver (amendement 63) : l'offre rattachée entre aussi dans la ligne
// (6 cartes, leur copie, 4 fixes) ; le bloc des enseignes s'ajoute à partir de deux.
jour = "2027-01-05";
constatees = [{ evenement: "soldes-hiver", annee: 2027, debut: "2027-01-02", finFenetre: "2027-02-28", fermee: false }];
enseignes = [{ slug: "marjane", nom: "Marjane" }];
await check("soldes d'hiver en édition, une enseigne", evenement("soldes-hiver"), `h1 h2 ${cartes("h3", 16)} h2 h3 h2 ${cartes("h3", 5)} h2 ${cartes("h3", 4)}`);
enseignes = [...enseignes, { slug: "kiabi", nom: "Kiabi" }];
await check("soldes d'hiver en édition, deux enseignes", evenement("soldes-hiver"), `h1 h2 ${cartes("h3", 16)} h2 h2 h3 h2 ${cartes("h3", 5)} h2 ${cartes("h3", 4)}`);
constatees = [];
enseignes = [];
jour = "2026-12-16";
annonces = [];
await check("fiche deal", () => Fiche({ params: p({ slugAndId: `produit-${FICHE.titre.split(" ")[1]}-${FICHE.publicId}` }) }), "h1 h2 h3 h3 h2");
await check("calendrier", () => Calendrier({ searchParams: p({}) }), "h1 h2 h2 h2");

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail) process.exit(1);
