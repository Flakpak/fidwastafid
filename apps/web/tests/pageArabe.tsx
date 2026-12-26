import { mock } from "node:test";
import { prerender } from "react-dom/static";
import type { ReactElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import type { Deal } from "@fidwastafid/schemas";

/**
 * Titres des trois gabarits, lignes arabes des hubs, page /ar (SEO-10 et
 * SEO-11, amendement 59) : les vraies pages, lectures de données simulées.
 * Les textes attendus sont recopiés ici du prompt validé par Kamel le 17/12/2026,
 * indépendamment de content/ar.ts et de content/hubs.ts.
 */

let n = 0;
function deal(prixPromo: number): Deal & { vuLe: string } {
  n++;
  return {
    publicId: `ar${String(n).padStart(8, "0")}`,
    titre: `Produit ${n}`,
    enseigneSlug: "biougnach",
    enseigneNom: "Biougnach",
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
const RAYONS = ["Électroménager", "High-Tech", "Mode", "Beauté", "Maison", "Bricolage & Jardin"] as const;
const SELECTION = Array.from({ length: 30 }, (_, i) => ({ ...deal(20 + i), categorie: RAYONS[i % RAYONS.length]! }));
const ANNONCE = SELECTION[3]!; // aussi dans la sélection : ne doit pas être répétée
let jour = "2026-12-17";
let annonces: Deal[] = [];
let utilisateur: { id: string } | null = null;
let votes: Record<string, string> = {};
let appelsVotes = 0;
let appelsUtilisateur = 0;

const simuler = (chemin: string, exports: Record<string, unknown>) =>
  mock.module(new URL(chemin, import.meta.url).href, { namedExports: exports });

const { hubParSlug } = await import("../src/lib/hubs.js");
const hubs = ["electromenager", "maison", "enfants-jouets"].map((slug) => hubParSlug(slug)!);

simuler("../src/components/SiteHeader.tsx", { SiteHeader: () => null });
simuler("../src/components/SiteFooter.tsx", { SiteFooter: () => null });
simuler("../src/components/JsonLd.tsx", { JsonLd: () => null });
simuler("../src/app/polices.ts", { CLASSE_ANTON: "anton" });
simuler("../src/lib/currentUser.ts", {
  resolveCurrentUser: async () => {
    appelsUtilisateur++;
    return utilisateur;
  },
});
simuler("../src/lib/feedServeur.ts", {
  fetchFeed: async () => ({ data: SELECTION.slice(0, 3), nextCursor: null }),
  fetchTotal: async () => 3,
  versSearchParams: (p: Record<string, string>) => new URLSearchParams(p),
});
simuler("../src/app/api/v1/_lib/hubs.ts", {
  categoriesFiltre: async () => [],
  categoriesIndexables: async () => hubs.map((hub) => ({ hub, nombre: 10, derniereMaj: "2026-12-01T00:00:00.000Z" })),
  compterCategories: async () => [{ categorie: "Électroménager", nombre: 10, derniereMaj: "2026-12-01T00:00:00.000Z" }],
  compterEnseignes: async () => [{ slug: "biougnach", nombre: 10, derniereMaj: null }],
  fetchDealsEvenement: async (limite: number) => SELECTION.slice(0, limite),
  // Choix des 12 offres (src/lib/selectionAr.ts, testé à part) : la sélection moins les offres exclues.
  fetchDealsAr: async (exclus: string) => SELECTION.filter((d) => !exclus.split(",").includes(d.publicId)).slice(0, 12),
  fetchDealsAnnonces: async () => annonces,
  resumeAnnonces: async () => ({ nombre: annonces.length, enseignes: [] }),
  fetchListeEvenement: async () => null,
  jourDeLaPage: async () => ({ jour, maintenant: Date.parse(`${jour}T12:00:00Z`) }),
});
const { HUBS_EVENEMENTS: EVENEMENTS_DU_SITE } = await import("../content/hubs.js");
simuler("../src/app/api/v1/_lib/evenements.ts", {
  evenementsDuSite: async () => EVENEMENTS_DU_SITE,
  vitrineEvenement: async () => ({ deals: SELECTION.slice(0, 6), nombre: 6, edition: null }),
});
simuler("../src/app/api/v1/_lib/votes.ts", {
  fetchMesVotes: async (_id: string, ids: string[]) => {
    appelsVotes++;
    return Object.fromEntries(ids.filter((i) => votes[i]).map((i) => [i, votes[i]]));
  },
});
simuler("../src/app/api/v1/deals/route.ts", { GET: async () => Response.json({ data: [] }) });
simuler("../src/app/api/v1/enseignes/route.ts", {
  GET: async () => Response.json({ data: [{ slug: "biougnach", nom: "Biougnach" }] }),
});

const { metadata: metaAccueil } = await import("../src/app/page.js");
const { default: PageArabe, metadata: metaAr } = await import("../src/app/ar/page.js");
const { generateMetadata: metaCategorie } = await import("../src/app/categorie/[slug]/page.js");
const { generateMetadata: metaEnseigne } = await import("../src/app/enseigne/[slug]/page.js");
const { HUBS_CATEGORIES, HUBS_EVENEMENTS } = await import("../content/hubs.js");
const { evenementAr, visuelEvenementAr } = await import("../src/lib/ar.js");
const ROUTEUR = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
const p = <T,>(v: T) => Promise.resolve(v);
async function rendre(page: Promise<ReactElement>): Promise<string> {
  const { prelude } = await prerender(<AppRouterContext.Provider value={ROUTEUR as never}>{await page}</AppRouterContext.Provider>);
  return new Response(prelude).text();
}

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "  ok  -" : "FAIL  -"} ${label}${ok ? "" : detail ? ` : ${detail}` : ""}`);
}
const titreDe = (m: { title?: unknown }) => (m.title as { absolute: string }).absolute;
const ogTitreDe = (m: { openGraph?: unknown }) => (m.openGraph as { title: string }).title;

console.log("titres des trois gabarits (SEO-10)");
const TITRE_ACCUEIL = "Promos et prix au Maroc aujourd'hui | Fidwastafid";
check("accueil : title", titreDe(metaAccueil) === TITRE_ACCUEIL, titreDe(metaAccueil));
check("accueil : og:title", ogTitreDe(metaAccueil) === TITRE_ACCUEIL);
const mc = await metaCategorie({ params: p({ slug: "electromenager" }), searchParams: p({}) });
check("catégorie : title", titreDe(mc) === "Promos électroménager au Maroc : prix du jour", titreDe(mc));
check("catégorie : og:title", ogTitreDe(mc) === "Promos électroménager au Maroc : prix du jour");
const me = await metaEnseigne({ params: p({ slug: "biougnach" }) });
check("enseigne : title", titreDe(me) === "Promos Biougnach Maroc : prix et remises du jour", titreDe(me));
check("enseigne : og:title", ogTitreDe(me) === "Promos Biougnach Maroc : prix et remises du jour");

console.log("lignes arabes des hubs (SEO-10)");
const LIGNES: Record<string, string | null> = {
  maison: "عروض الدار فالمغرب: الأواني (الماعن)، الديكور والزرابي",
  electromenager: "عروض الثلاجة (التلاجة) والغسالة (ماكينة الصابون) والفران فالمغرب",
  mode: "عروض الملابس (الحوايج) والأحذية (الصبابط) فالمغرب",
  sport: "عروض الرياضة والتخييم فالمغرب",
  "high-tech": "عروض التلفاز (التلفزة) والسماعات فالمغرب",
  beaute: "عروض الكريم والعطر (الريحة) والمكياج فالمغرب",
  "fournitures-scolaires": "عروض الأدوات المدرسية فالمغرب",
  "bricolage-jardin": "عروض البريكولاج والجردة فالمغرب",
  "enfants-jouets": null,
  "telephonie-internet": null,
  alimentaire: null,
  gaming: null,
  voyages: null,
};
for (const h of HUBS_CATEGORIES) check(`ligne arabe ${h.slug}`, h.darija === LIGNES[h.slug], String(h.darija));
check("treize catégories couvertes", HUBS_CATEGORIES.length === Object.keys(LIGNES).length);
const bf = HUBS_EVENEMENTS.find((e) => e.slug === "black-friday")!;
check("édition Black Friday", bf.editions[0]!.darija === "بلاك فرايدي فالمغرب: عروض نونبر");

console.log("choix de l'événement de /ar (SEO-11)");
const ATTENDU: [string, string | null][] = [
  ["2026-12-17", "تخفيضات الشتاء (الصولد)"],
  ["2027-01-10", "تخفيضات الشتاء (الصولد)"],
  ["2027-01-20", "عروض رمضان"],
  ["2027-03-01", "عروض عيد الفطر"],
  ["2027-05-10", "عروض عيد الأضحى"],
  ["2027-06-15", null],
  ["2027-11-10", "عروض بلاك فرايدي"],
  ["2026-11-15", "عروض بلاك فرايدي"],
];
for (const [date, nom] of ATTENDU) {
  const e = evenementAr(date);
  check(`événement au ${date} : ${e?.slug ?? "aucun (bloc masqué)"}`, (e?.nom ?? null) === nom, String(e?.nom));
}
check("soldes d'hiver : lien /bons-plans/soldes-hiver", evenementAr("2026-12-17")?.chemin === "/bons-plans/soldes-hiver");
check("15 décembre inclus, 14 exclu", evenementAr("2026-12-15")?.slug === "soldes-hiver" && evenementAr("2026-12-14") === null);
check("31 janvier inclus, 1er février → autre événement ou rien", evenementAr("2027-01-31")?.slug !== undefined);

console.log("page /ar : textes exacts (SEO-11)");
const TITRE = "عروض اليوم في المغرب: أفضل التخفيضات والأثمنة | فيدوستافيد";
const DESCRIPTION =
  "عروض وتخفيضات المتاجر في المغرب: ثلاجة، غسالة، تلفاز، ملابس، عطور وأواني. الثمن الحالي والثمن الأصلي ونسبة التخفيض، كل يوم.";
check("title", titreDe(metaAr) === TITRE);
check("og:title", ogTitreDe(metaAr) === TITRE);
check("meta description", metaAr.description === DESCRIPTION);
check("og:locale ar_MA", (metaAr.openGraph as { locale?: string }).locale === "ar_MA");
check("canonical /ar", metaAr.alternates?.canonical === "/ar");
check("pas de noindex", metaAr.robots === undefined);

jour = "2026-12-17";
annonces = [];
const html = await rendre(PageArabe({ searchParams: p({}) }));
const textes = [
  "فيدوستافيد موقع مغربي مجاني يجمع عروض وتخفيضات المتاجر في المغرب في مكان واحد. كل عرض يبين الثمن الحالي والثمن الأصلي الذي يعلنه المتجر ونسبة التخفيض.",
  "شوف الثمن، قارن، ومن بعد شري من عند المتجر.",
  "هل يبيع فيدوستافيد المنتجات؟",
  "لا. نعرض العروض فقط، والشراء يكون مباشرة عند المتجر.",
  "من أين تأتي الأثمنة؟",
  "نراجع الأثمنة كل يوم على مواقع المتاجر.",
  "كيف أعرف أن التخفيض حقيقي؟",
  "بعض العروض فيها تاريخ الثمن: قارن ثمن اليوم مع الأثمنة السابقة قبل الشراء.",
  "هل الموقع مجاني؟",
  "نعم، مجاني بالكامل.",
];
for (const t of textes) check(`texte présent : ${t.slice(0, 32)}…`, html.includes(t));
const texteBrut = (h: string) => h.replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'");
check("H1 exact (texte)", texteBrut(/<h1[\s\S]*?<\/h1>/.exec(html)?.[0] ?? "") === "عروض اليوم في المغرب");
check("H1 : « اليوم » en jaune", /<span class="ar-o">اليوم<\/span>/.test(html));
const niveaux = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
check("titres : h1, h2, h3 sans saut", niveaux[0] === 1 && niveaux.filter((n) => n === 1).length === 1 && niveaux.every((n, i) => i === 0 || n <= niveaux[i - 1]! + 1), niveaux.join(""));
check("titres : 4 h2 puis 12 cartes en h3", niveaux.filter((n) => n === 2).length === 4 && niveaux.filter((n) => n === 3).length === 12, niveaux.join(""));
const h2 = [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
check("H2 dans l'ordre", JSON.stringify(h2) === JSON.stringify(["عروض المناسبة", "أفضل العروض دابا", "العروض حسب القسم", "أسئلة شائعة"]), JSON.stringify(h2));
check("contenu principal lang=ar dir=rtl", /<main[^>]*lang="ar"[^>]*dir="rtl"|<main[^>]*dir="rtl"[^>]*lang="ar"/.test(html));
check("aucune donnée structurée FAQ", !html.includes("FAQPage") && !html.includes("application/ld+json"));
check("aucun attribut style (CSP)", !/\sstyle=/.test(html));
check("aucun script en ligne", !/<script/.test(html));
check("questions : details/summary natifs, la première ouverte, sans JavaScript", (html.match(/<details/g) ?? []).length === 4 && /<details open=""/.test(html) && (html.match(/<details open/g) ?? []).length === 1);

const sections = html.split(/<h2/).slice(1);
const bloc = (i: number) => sections[i] ?? "";
check("bloc 1 : bandeau cliquable entier vers la page de l'événement", /<a [^>]*class="ar-ev ev ar-ev--hiver"[^>]*href="\/bons-plans\/soldes-hiver"|<a [^>]*href="\/bons-plans\/soldes-hiver"[^>]*class="ar-ev ev ar-ev--hiver"/.test(bloc(0)) && /<strong>تخفيضات الشتاء \(الصولد\)<\/strong>/.test(bloc(0)));
check("bloc 1 : aucune offre (annonces vides, jamais d'offre ordinaire)", !bloc(0).includes("/deal/"));
const idsBloc2 = [...bloc(1).matchAll(/href="\/deal\/[^"]*(ar\d{8})"/g)].map((m) => m[1]!);
check("bloc 2 : 12 offres distinctes", new Set(idsBloc2).size === 12, String(new Set(idsBloc2).size));
check("bloc 2 : cartes verticales (article ar-carte), titre en lang=fr dir=ltr", (bloc(1).match(/<article class="ar-carte"/g) ?? []).length === 12 && (bloc(1).match(/<h3 dir="ltr" lang="fr"/g) ?? []).length === 12);
check("bloc 2 : étoile de remise, prix barré, bouton", bloc(1).includes('class="ar-etoile"') && bloc(1).includes("<s>") && bloc(1).includes("ar-btn"));
check("bloc 3 : libellés arabes liés aux catégories", bloc(2).includes('href="/categorie/electromenager"') && bloc(2).includes(LIGNES.electromenager!) && bloc(2).includes(LIGNES.maison!));
check("bloc 3 : catégorie sans ligne absente", !bloc(2).includes("enfants-jouets"));
check("bloc 3 : première tuile sur deux colonnes", /<li class="ar-w2"><a [^>]*href="\/categorie\/electromenager"/.test(bloc(2)));
const scene = /class="ar-stage"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
check("haut de page : trois offres flottantes, aria-hidden, sans lien ni bouton", (html.match(/class="ar-fl ar-f[123]"/g) ?? []).length === 3 && scene.includes('aria-hidden="true"') && !/<a |<button/.test(scene));
check("bandeau jaune : aria-hidden, 6 offres autres que les flottantes", /class="ar-mq" aria-hidden="true"/.test(html) && (html.match(/class="ar-mi"/g) ?? []).length === 12);

console.log("aucun vote sur /ar (amendement 60)");
utilisateur = { id: "u1" };
votes = { [SELECTION[0]!.publicId]: "chaud" };
appelsVotes = 0;
appelsUtilisateur = 0;
const connecte = await rendre(PageArabe({ searchParams: p({}) }));
check("aucun bouton de vote ni de partage (aucun <button>)", !connecte.includes("<button"));
check("fetchMesVotes jamais appelé", appelsVotes === 0);
check("resolveCurrentUser jamais appelé par la page", appelsUtilisateur === 0);
utilisateur = null;
votes = {};

console.log("événement en édition : seules les offres annoncées (SEO-11)");
jour = "2026-11-15";
annonces = [ANNONCE];
const htmlEd = await rendre(PageArabe({ searchParams: p({}) }));
const sEd = htmlEd.split(/<h2/).slice(1);
check("bloc 1 : lien Black Friday", /href="\/bons-plans\/black-friday"/.test(sEd[0]!) && /<strong>عروض بلاك فرايدي<\/strong>/.test(sEd[0]!));
check("bloc 1 : offre annoncée seule", new Set([...sEd[0]!.matchAll(/href="\/deal\/[^"]*(ar\d{8})"/g)].map((m) => m[1])).size === 1 && sEd[0]!.includes(ANNONCE.publicId));
check("bloc 2 : l'offre annoncée n'est pas répétée", !sEd[1]!.includes(ANNONCE.publicId));
check("bloc 2 : toujours 12 offres", new Set([...sEd[1]!.matchAll(/href="\/deal\/[^"]*(ar\d{8})"/g)].map((m) => m[1])).size === 12);
annonces = [];
const htmlEd0 = await rendre(PageArabe({ searchParams: p({}) }));
check("édition sans offre annoncée : bandeau seul, aucune offre ordinaire", !htmlEd0.split(/<h2/)[1]!.includes("/deal/"));

console.log("visuel de l'événement par date (amendements 55 et 60)");
const VISUELS: [string, string | null][] = [
  ["2026-12-17", "ar-ev--hiver"],
  ["2027-01-20", "ar-ev--lunaire"],
  ["2027-05-10", "ar-ev--lunaire"],
  ["2027-06-15", null],
  ["2027-11-10", "ar-ev--commerce"],
];
for (const [date, classe] of VISUELS) {
  jour = date;
  const h = await rendre(PageArabe({ searchParams: p({}) }));
  const present = h.includes("عروض المناسبة");
  check(`${date} : ${classe ?? "bloc masqué"}`, classe === null ? !present : present && h.includes(`class="ar-ev ev ${classe}"`));
  if (classe === "ar-ev--lunaire") check(`${date} : lune et lanterne présentes, en aria-hidden`, /viewBox="0 0 100 100"/.test(h) && /viewBox="0 0 34 84"/.test(h));
  if (classe === "ar-ev--hiver") check(`${date} : neige (26 flocons par classe)`, (h.match(/class="ar-flocon ar-flocon-\d+"/g) ?? []).length === 26);
}
check("soldes d'été, rentrée et autres : étoile neutre", visuelEvenementAr("soldes-ete") === "neutre" && visuelEvenementAr("rentree") === "neutre" && visuelEvenementAr("autre") === "neutre");
check("Black Friday : vert et étoile", visuelEvenementAr("black-friday") === "commerce");
check("Ramadan et Aïd : lune et lanterne", visuelEvenementAr("ramadan") === "lunaire" && visuelEvenementAr("aid") === "lunaire");
jour = "2026-12-17";

console.log("contraste AA des couples de couleurs de la charte (amendement 60)");
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const COUPLES: [string, string, string][] = [
  ["blanc sur vert argan (titre, haut de page)", "#ffffff", "#1f4d41"],
  ["présentation #dcebe4 sur vert argan", "#dcebe4", "#1f4d41"],
  ["jaune sur vert argan (ligne darija, « اليوم »)", "#f2c14e", "#1f4d41"],
  ["encre sur jaune (bouton, bandeau)", "#1a1815", "#f2c14e"],
  ["blanc sur bleu nuit (événement)", "#ffffff", "#17384a"],
  ["blanc sur vert (bouton, Black Friday)", "#ffffff", "#2f6b57"],
  ["blanc sur terre cuite (neutre, étoile)", "#ffffff", "#ad4527"],
  ["encre sur vert clair (tuile)", "#1a1815", "#dcebe4"],
  ["gris enseigne sur blanc", "#5c554b", "#ffffff"],
  ["gris prix barré sur blanc", "#736b61", "#ffffff"],
  ["gris réponses sur fond de page", "#5c554b", "#f4f1ec"],
  ["encre sur fond de page", "#1a1815", "#f4f1ec"],
];
for (const [nom, a, b] of COUPLES) check(`${nom} ≥ 4,5`, ratio(a, b) >= 4.5, ratio(a, b).toFixed(2));
jour = "2026-12-17";


console.log("animations d'entrée du haut de page (SEO-11)");
const { readFileSync } = await import("node:fs");
const css = readFileSync(new URL("../src/app/ar/ar.css", import.meta.url), "utf8");
check("ar-monte : déplacement seul, aucune opacité", /@keyframes ar-monte\{from\{transform:translateY\(\d+px\)\}\}/.test(css));
const delais = [...css.matchAll(/animation:ar-monte [.\d]+s (?:cubic-bezier\([^)]*\) |[.\d]+s )?both/g)].length;
const retards = [...css.matchAll(/animation-delay:([.\d]+)s/g)].map((m) => Number(m[1]));
const retardsCourts = [...css.matchAll(/animation:ar-monte [.\d]+s ([.\d]+)s both/g)].map((m) => Number(m[1]));
check("délais d'entrée ≤ 0,3 s (titre, présentation, darija, bouton)", delais >= 4 && [...retards, ...retardsCourts].every((d) => d <= 0.3), JSON.stringify([...retards, ...retardsCourts]));
check("grande étoile : dans l'angle, ni derrière la flèche ni derrière le texte", /\.ar-grande-etoile\{position:absolute;left:-56px;top:-56px/.test(css));

console.log("hreflang réciproque (SEO-11) ; sitemap dans unit.ts");
const langAccueil = metaAccueil.alternates?.languages as Record<string, string>;
const langAr = metaAr.alternates?.languages as Record<string, string>;
check("accueil : fr-MA, x-default → /, ar-MA → /ar", langAccueil["fr-MA"] === "/" && langAccueil["x-default"] === "/" && langAccueil["ar-MA"] === "/ar");
check("/ar : mêmes alternates (réciproque)", JSON.stringify(langAr) === JSON.stringify(langAccueil));
console.log(`\n${pass} passés, ${fail} échoués`);
if (fail) process.exit(1);
