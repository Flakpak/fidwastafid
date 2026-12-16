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
console.log(`${ok ? "  ok  -" : "FAIL  -"} pied de page : « Soldes d'hiver » entre « Black Friday » et « Calendrier des promos »`);
console.log(`\n${ok ? 1 : 0} passés, ${ok ? 0 : 1} échoués`);
if (!ok) process.exit(1);
