import { mock } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

/** Liens du pied de page (lot EV-CONTENU-a : soldes d'hiver), sans base. */
mock.module("../src/app/api/v1/_lib/hubs.js", { namedExports: { categoriesIndexables: async () => [] } });

const { SiteFooter } = await import("../src/components/SiteFooter.js");
const html = renderToStaticMarkup(await SiteFooter());
const liens = [...html.matchAll(/<a[^>]*href="(\/bons-plans[^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => `${m[1]} ${m[2]}`);
const attendu = [
  "/bons-plans/black-friday Black Friday",
  "/bons-plans/soldes-hiver Soldes d&#x27;hiver",
  "/bons-plans Calendrier des promos",
];
const ok = JSON.stringify(liens) === JSON.stringify(attendu);
const htmlAr = renderToStaticMarkup(await SiteFooter({ langue: "ar" }));
const lienAr = /<a[^>]*href="\/ar"[^>]*lang="ar"[^>]*>العربية<\/a>/.test(html) || /<a[^>]*lang="ar"[^>]*href="\/ar"[^>]*>العربية<\/a>/.test(html);
const retourFr = /<a[^>]*href="\/"[^>]*>Français<\/a>/.test(htmlAr) && !htmlAr.includes("العربية</a>");
console.log(`${lienAr ? "  ok  -" : "FAIL  -"} pied de page : lien « العربية » vers /ar, lang="ar"`);
console.log(`${retourFr ? "  ok  -" : "FAIL  -"} pied de page de /ar : « Français » vers /, plus de lien « العربية »`);
console.log(`${ok ? "  ok  -" : "FAIL  -"} pied de page : « Soldes d'hiver » entre « Black Friday » et « Calendrier des promos »`);
const tout = ok && lienAr && retourFr;
console.log(`\n${tout ? "tous passés" : "échec"}`);
if (!tout) process.exit(1);
