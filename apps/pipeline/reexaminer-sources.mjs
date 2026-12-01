// Réexamen hebdomadaire des sources retirées (sources-retirees-reexamen.yml) :
// une requête par source, par le client unique (robots.txt, User-Agent
// déclaré). Écrit `<source>_code` et `<source>_joignable` dans GITHUB_OUTPUT.

import { appendFileSync } from "node:fs";
import { requeter } from "./robots.mjs";

const SOURCES = {
  // Même requête minimale que scraper-bestmark.mjs (pageSize 1).
  bestmark: {
    url: "https://www.bestmark.ma/graphql",
    options: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: '{ products(filter: {price: {from: "1"}}, pageSize: 1, currentPage: 1) { total_count } }' }),
    },
    valide: (t) => t.includes("total_count"),
  },
  // Un 200 sur la page de challenge Cloudflare ne prouve rien.
  decathlon: {
    url: "https://www.decathlon.ma/5080-promotions",
    options: {},
    valide: (t) => !t.includes("Just a moment"),
  },
};

for (const [nom, { url, options, valide }] of Object.entries(SOURCES)) {
  let code = "000";
  let joignable = "non";
  try {
    const res = await requeter(url, { ...options, signal: AbortSignal.timeout(15_000) });
    code = String(res.status);
    if (res.status === 200 && valide(await res.text())) joignable = "oui";
  } catch (err) {
    console.error(`${nom} : ${err.message}`);
  }
  console.log(`${nom} -> HTTP ${code}, joignable : ${joignable}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${nom}_code=${code}\n${nom}_joignable=${joignable}\n`);
}
