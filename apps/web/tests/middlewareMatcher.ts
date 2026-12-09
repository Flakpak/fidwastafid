// Matcher du middleware (lot CPU-1) : le middleware (nonce CSP, canonicalisation)
// ne s'exécute que sur les navigations vers des pages HTML. Chaque cas est
// vérifié dans les deux sens : ce qui doit passer par le middleware, et ce qui
// ne doit plus y passer. Aucun réseau.
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "../src/middleware.js";

let echecs = 0;
function check(nom: string, condition: boolean) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const passe = (url: string, headers: Record<string, string> = {}) =>
  unstable_doesMiddlewareMatch({ config, url, headers });

console.log("Middleware — pages HTML (le middleware s'exécute)");
for (const url of [
  "/",
  "/deal/bougie-fruits-rouges-dv6u9fc8f3",
  "/deal/dv6u9fc8f3",
  "/enseigne/marjane",
  "/categorie/high-tech",
  "/bons-plans",
  "/bons-plans/black-friday",
  "/robot",
  "/concept",
  "/charte",
  "/contact",
  "/confidentialite",
  "/connexion",
  "/inscription",
  "/mot-de-passe-oublie",
  "/reinitialiser-mot-de-passe",
  "/soumettre",
  "/compte",
  "/admin",
  "/auth/confirm",
  "/auth/reset",
  "/?tri=recents&categorie=Mode",
  "/page-inconnue",
  // Variantes non canoniques : la redirection 308 doit toujours avoir lieu.
  "/Deal/Bougie-Fruits-Rouges-DV6U9FC8F3",
  "/enseigne/marjane/",
  "/ROBOT",
  "/Icon",
  "/icons",
  "/api",
  "/imgs",
  "/page.inconnue",
]) {
  check(`${url} → middleware`, passe(url));
}

console.log("Middleware — hors pages HTML (le middleware ne s'exécute plus)");
for (const url of [
  "/img/deals/dv6u9fc8f3",
  "/img/deals/dv6u9fc8f3/1765000000000/og.jpg",
  "/api/v1/deals",
  "/api/v1/deals/dv6u9fc8f3/votes",
  "/api/v1/admin/deals",
  "/api/revalidate",
  "/_next/static/chunks/main.js",
  "/_next/image?url=%2Fbrand%2Flogo.png&w=64&q=75",
  "/_next/data/build/index.json",
  "/sitemap.xml",
  "/sitemap-hubs.xml",
  "/sitemap-deals.xml",
  "/robots.txt",
  "/favicon.ico",
  "/icon",
  "/icon-512",
  "/apple-icon",
  "/opengraph-image",
  "/twitter-image",
  "/manifest.webmanifest",
  "/openapi.json",
  "/brand/logo.svg",
  "/brand/wordmark.png",
  "/.well-known/http-message-signatures-directory",
  "/.well-known/security.txt",
]) {
  check(`${url} → hors middleware`, !passe(url));
}

console.log("Middleware — requêtes RSC (navigation client, préchargement)");
check("/deal/x avec RSC: 1 → hors middleware", !passe("/deal/bougie-fruits-rouges-dv6u9fc8f3", { rsc: "1" }));
check("/ avec next-router-prefetch → hors middleware", !passe("/", { rsc: "1", "next-router-prefetch": "1" }));
check("/ avec purpose: prefetch → hors middleware", !passe("/", { purpose: "prefetch" }));
check("/ avec purpose: autre → middleware", passe("/", { purpose: "navigate" }));
check("/ avec Accept text/html → middleware", passe("/", { accept: "text/html" }));

if (echecs > 0) {
  console.error(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log("\nMatcher du middleware : tous les cas passent.");
