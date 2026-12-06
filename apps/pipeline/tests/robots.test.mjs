// robots.txt et client HTTP unique (lot SRC-1). Aucun réseau.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerClient, lireIncidents, messageIncidents, RefusRobots, USER_AGENT } from "../robots.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (err) {
    return err;
  }
};

/** Faux réseau : `pages` = { url: [statut, corps, en-têtes] }, 200 par défaut. */
function reseau(pages, dossier = null) {
  const envois = [];
  const client = creerClient({
    delaiMinMs: 0, // délai par hôte éprouvé à part (web-bot-auth.test.mjs)
    dossier,
    envoyer: async (url, options) => {
      envois.push({ url, ua: new Headers(options.headers).get("user-agent"), redirect: options.redirect });
      const p = pages[url];
      if (p instanceof Error) throw p;
      const [status, corps = "", headers = {}] = p ?? [200, "corps"];
      return new Response(corps, { status, headers });
    },
  });
  return { ...client, envois };
}
const H = "https://exemple.ma";
const regles = (...lignes) => ({ [`${H}/robots.txt`]: [200, lignes.join("\n")] });

console.log("robots — autorise()");
{
  const { autorise, envois } = reseau(regles("User-agent: *", "Disallow: /prive", "Allow: /prive/public", "Disallow: *?page=", "Disallow: /*.pdf$"));
  check("autorisé", await autorise(`${H}/a`));
  check("interdit", !(await autorise(`${H}/prive/x`)));
  check("règle la plus spécifique gagne", await autorise(`${H}/prive/public/x`));
  check("joker en tête", !(await autorise(`${H}/rayon?page=2`)));
  check("joker et fin $", !(await autorise(`${H}/a/b.pdf`)) && (await autorise(`${H}/a/b.pdf?x=1`)));
  check("robots.txt lu une seule fois", envois.length === 1);
}
{
  const { autorise } = reseau(regles("User-agent: *", "Allow: /", "", "User-agent: FidwastafidBot", "Disallow: /"));
  check("groupe nommant notre robot prioritaire sur *", !(await autorise(`${H}/a`)));
}
{
  const { autorise } = reseau(regles("User-agent: *", "Disallow: *?sorting", "Disallow: *?limit", "Disallow: *?store-details", "Disallow: *?page="));
  const B = `${H}/fr_MA/store/s/rayon`;
  check("Bringo : ?limit, ?page=, ?sorting interdits", !(await autorise(`${B}?limit=100`)) && !(await autorise(`${B}?page=2`)) && !(await autorise(`${B}?sorting=x`)));
  check("Bringo : sans paramètre autorisé", await autorise(B));
}
for (const code of [404, 400, 410]) {
  check(`robots.txt ${code} → autorisé`, await reseau({ [`${H}/robots.txt`]: [code] }).autorise(`${H}/a`));
}
for (const code of [500, 503, 403, 429]) {
  const c = reseau({ [`${H}/robots.txt`]: [code] });
  check(`robots.txt ${code} → rien d'autorisé, signalé une fois`, !(await c.autorise(`${H}/a`)) && !(await c.autorise(`${H}/b`)) && c.incidents.length === 1 && c.incidents[0].type === "injoignable");
}
{
  const c = reseau({ [`${H}/robots.txt`]: Object.assign(new Error("x"), { name: "TimeoutError" }) });
  check("délai dépassé → rien d'autorisé, les autres domaines continuent", !(await c.autorise(`${H}/a`)) && (await c.autorise("https://autre.ma/a")));
}

console.log("robots — client unique");
{
  const c = reseau(regles("User-agent: *", "Disallow: /prive"));
  const res = await c.requeter(`${H}/a`, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
  check("requête permise", res.status === 200 && (await res.text()) === "corps");
  check("User-Agent déclaré (45e amendement)", USER_AGENT === "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)");
  check("User-Agent imposé partout, même fourni par l'appelant", c.envois.length === 2 && c.envois.every((e) => e.ua === USER_AGENT));
  const err = await leve(() => c.requeter(`${H}/prive`));
  check("refus : erreur explicite, rien n'est envoyé", err instanceof RefusRobots && err.message.includes("/prive") && c.envois.length === 2);
  check("refus compté", c.incidents.filter((i) => i.type === "refus").length === 1);
}
{
  const c = reseau({ ...regles("User-agent: *", "Disallow: /prive"), [`${H}/a`]: [302, "", { location: "/prive" }], [`${H}/b`]: [307, "", { location: "/c" }] });
  check("redirection vers une URL interdite → refus", (await leve(() => c.requeter(`${H}/a`))) instanceof RefusRobots && !c.envois.some((e) => e.url.endsWith("/prive")));
  check("redirection permise suivie", (await c.requeter(`${H}/b`)).status === 200 && c.envois.at(-1).url === `${H}/c`);
  check("redirection d'un POST refusée", (await leve(() => c.requeter(`${H}/b`, { method: "POST" }))) !== null);
}
{
  const c = reseau({ [`${H}/x`]: [403] });
  for (let i = 0; i < 3; i++) await c.requeter(`${H}/x`);
  const n = c.envois.length;
  check("3 réponses 403 → domaine suspendu, aucune autre requête", (await leve(() => c.requeter(`${H}/a`))) instanceof RefusRobots && c.envois.length === n && c.incidents.some((i) => i.type === "blocage"));
}
{
  const c = reseau({ [`${H}/x`]: [403] });
  for (const u of ["x", "x", "a", "x", "x"]) await c.requeter(`${H}/${u}`);
  check("403 non consécutifs → pas de suspension", c.incidents.length === 0);
}

console.log("robots — partage entre processus et alerte");
{
  const dossier = mkdtempSync(join(tmpdir(), "robots-"));
  const p = regles("User-agent: *", "Disallow: /prive");
  const a = reseau(p, dossier);
  await leve(() => a.requeter(`${H}/prive`));
  const b = reseau(p, dossier);
  await leve(() => b.requeter(`${H}/prive`));
  check("robots.txt non relu par le processus suivant", a.envois.length === 1 && b.envois.length === 0);
  const incidents = lireIncidents(dossier);
  check("incidents des deux processus réunis", incidents.length === 2);
  const m = messageIncidents(incidents, "https://run");
  check("message : nombre de refus, URL et run", m.includes("2 requête(s) refusée(s)") && m.includes(`${H}/prive`) && m.includes("https://run"));
  check("aucun incident → aucun message", messageIncidents([]) === null);
  rmSync(dossier, { recursive: true });
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
