/** Commun aux essais dans de vrais navigateurs (retourFil.mjs, clics.mjs) : site compilé, relais, faux comptes. */
import { spawn } from "node:child_process";
import { createServer, request } from "node:http";
import { createRequire } from "node:module";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const pw = createRequire(path.join(WEB, "../pipeline/package.json"))("playwright");

if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) throw new Error("Base de test locale exigée (DATABASE_URL sur localhost)");
const PORT = Number(process.env.PORT_ESSAI ?? 3911);
export const SITE = `http://localhost:${PORT}`;
export const MEMBRE = "11111111-1111-4111-8111-111111111111";
export const ADMIN = "22222222-2222-4222-8222-222222222222";

/** Tient lieu de Supabase Auth : le jeton « membre » est un membre, « admin » un administrateur, tout autre jeton est refusé. */
export function fauxComptes() {
  const s = createServer((req, res) => {
    const membre = { "Bearer membre": MEMBRE, "Bearer admin": ADMIN }[req.headers.authorization];
    res.writeHead(membre ? 200 : 401, { "content-type": "application/json" });
    res.end(JSON.stringify(membre ? { id: membre, aud: "authenticated", user_metadata: {}, app_metadata: {}, created_at: "2026-01-01T00:00:00Z" } : { msg: "refusé" }));
  });
  return new Promise((ok) =>
    s.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${s.address().port}`, fermer: () => s.close() }))
  );
}

/**
 * Relais devant le site : retire « upgrade-insecure-requests », que WebKit applique aussi à http://localhost (aucun script ne se
 * chargerait). Le reste de la politique de sécurité est transmis tel quel.
 * « panne » à vrai : le site ne répond plus à rien. « affichages » : envois groupés reçus (WebKit ne les montre pas à Playwright).
 */
export function relayer() {
  const relais = { panne: false, affichages: [] };
  const s = createServer((req, res) => {
    if (relais.panne) return req.socket.destroy();
    const vers = request({ host: "localhost", port: PORT + 1, path: req.url, method: req.method, headers: req.headers }, (r) => {
      const csp = r.headers["content-security-policy"];
      if (csp) r.headers["content-security-policy"] = String(csp).replace(/upgrade-insecure-requests;?/, "");
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    vers.on("error", () => res.destroy());
    if (req.url.endsWith("/mesures/affichages")) {
      const morceaux = [];
      req.on("data", (d) => morceaux.push(d));
      req.on("end", () => relais.affichages.push({ adresse: req.headers["x-forwarded-for"], ...JSON.parse(Buffer.concat(morceaux)) }));
    }
    req.pipe(vers);
  });
  return new Promise((ok) => s.listen(PORT, () => ok(Object.assign(relais, { fermer: () => s.close() }))));
}

export async function demarrerSite(comptes) {
  // Le cache de données survit aux redémarrages : il servirait la première page d'un semis précédent.
  await rm(path.join(WEB, ".next/cache/fetch-cache"), { recursive: true, force: true });
  const next = createRequire(path.join(WEB, "package.json")).resolve("next/dist/bin/next");
  const p = spawn(process.execPath, [next, "start", "-H", "localhost", "-p", String(PORT + 1)], {
    cwd: WEB,
    env: { ...process.env, NODE_ENV: "production", SUPABASE_URL: comptes, SUPABASE_PUBLISHABLE_KEY: "essai", SUPABASE_SECRET_KEY: "essai" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let journal = "";
  p.stdout.on("data", (d) => (journal += d));
  p.stderr.on("data", (d) => (journal += d));
  for (let i = 0; i < 120; i++) {
    if (p.exitCode !== null) throw new Error(`site arrêté :\n${journal}`);
    if (await fetch(`http://localhost:${PORT + 1}/robots.txt`).then((r) => r.ok, () => false)) return { fermer: () => p.kill(), journal: () => journal };
    await new Promise((r) => setTimeout(r, 250));
  }
  p.kill();
  throw new Error(`site non démarré :\n${journal}`);
}
