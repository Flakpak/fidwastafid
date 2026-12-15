// MESURE-1 : CSP (deux ajouts, rien d'autre) et balise Cloudflare Web Analytics. Aucun réseau.
import { construireCsp } from "../src/lib/csp.js";
import { baliseMesure, SCRIPT_MESURE } from "../src/lib/mesureAudience.js";

let echecs = 0;
function check(nom: string, condition: boolean) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const AVANT = (n: string) =>
  `default-src 'self'; script-src 'self' 'nonce-${n}' 'strict-dynamic'; style-src 'self' 'nonce-${n}'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://challenges.cloudflare.com; frame-src 'self' https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests;`;

console.log("CSP");
const csp = construireCsp("N0nce");
const attendu = AVANT("N0nce")
  .replace("'strict-dynamic';", "'strict-dynamic' https://static.cloudflareinsights.com;")
  .replace("https://challenges.cloudflare.com; frame-src", "https://challenges.cloudflare.com https://cloudflareinsights.com; frame-src");
check("identique à l'ancienne CSP plus les deux ajouts exacts", csp === attendu);
check("script-src contient static.cloudflareinsights.com", /script-src[^;]*https:\/\/static\.cloudflareinsights\.com/.test(csp));
check("connect-src contient cloudflareinsights.com", /connect-src[^;]*https:\/\/cloudflareinsights\.com/.test(csp));
check("aucun 'unsafe-inline'", !csp.includes("unsafe-inline"));
check("nonce conservé", csp.includes("'nonce-N0nce'"));

console.log("Balise de mesure");
check("jeton vide : aucune balise", baliseMesure("", "n") === null && baliseMesure(undefined, "n") === null && baliseMesure("   ", "n") === null);
const b = baliseMesure("abc123", "n0");
check("balise : script officiel, nonce et data-cf-beacon", b?.src === SCRIPT_MESURE && b?.nonce === "n0" && b?.["data-cf-beacon"] === '{"token":"abc123"}');
check("script servi par static.cloudflareinsights.com", SCRIPT_MESURE === "https://static.cloudflareinsights.com/beacon.min.js");

if (echecs > 0) {
  console.log(`\n${echecs} échoué(s)`);
  process.exit(1);
}
console.log("\nTous les tests passent");
