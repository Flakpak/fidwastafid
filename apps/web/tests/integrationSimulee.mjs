/**
 * SEC-AUTO-2 : joue tests/integration.ts EN ENTIER sans aucun secret, contre une authentification simulée sur 127.0.0.1.
 *
 * Pour les PR de Dependabot, qui n'ont pas accès aux secrets : l'essai y était sauté, et un essai sauté n'est pas un essai réussi.
 * Tout le reste est réel (PostgreSQL, routes, droits, votes, export…). Seules les réponses de Supabase Auth sont fabriquées ici. Une
 * adresse que la simulation ne connaît pas répond 501 et fait échouer l'essai : jamais de repli vers le vrai service.
 * Cet essai ne remplace pas le vrai : verdict.mjs le note « simulé » et main rejoue l'essai complet avant toute publication.
 */
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const utilisateur = { id: randomUUID(), aud: "authenticated", role: "authenticated", email: "essai@example.test", user_metadata: {}, app_metadata: {}, created_at: new Date().toISOString() };
const motDePasse = randomBytes(16).toString("hex");
const publique = `publique-${randomBytes(8).toString("hex")}`;
const secrete = `secrete-${randomBytes(8).toString("hex")}`;
// forme d'un JWT, sans aucune valeur : seul ce serveur le reconnaît
const jeton = [{ alg: "HS256", typ: "JWT" }, { sub: utilisateur.id, exp: Math.floor(Date.now() / 1000) + 3600 }].map((o) => Buffer.from(JSON.stringify(o)).toString("base64url")).join(".") + `.${randomBytes(16).toString("base64url")}`;
const inconnus = [];

const serveur = createServer(async (req, res) => {
  let corps = "";
  for await (const m of req) corps += m;
  const repondre = (statut, objet) => { res.writeHead(statut, { "Content-Type": "application/json" }); res.end(JSON.stringify(objet)); };
  const chemin = new URL(req.url, "http://127.0.0.1");
  const porteur = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
  if (req.method === "POST" && chemin.pathname === "/auth/v1/token" && chemin.searchParams.get("grant_type") === "password") {
    if (req.headers.apikey !== publique) return repondre(401, { message: "Invalid API key" });
    const { email, password } = JSON.parse(corps || "{}");
    if (email !== utilisateur.email || password !== motDePasse) return repondre(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
    return repondre(200, { access_token: jeton, token_type: "bearer", expires_in: 3600, refresh_token: "aucun", user: utilisateur });
  }
  if (req.method === "GET" && chemin.pathname === "/auth/v1/user") {
    if (req.headers.apikey !== publique || porteur !== jeton) return repondre(403, { code: 403, error_code: "bad_jwt", msg: "invalid JWT" });
    return repondre(200, utilisateur);
  }
  const admin = /^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(chemin.pathname);
  if (admin && ["GET", "DELETE"].includes(req.method)) {
    if (req.headers.apikey !== secrete) return repondre(401, { message: "Invalid API key" });
    if (admin[1] !== utilisateur.id) return repondre(404, { code: 404, error_code: "user_not_found", msg: "User not found" });
    return repondre(200, req.method === "GET" ? utilisateur : {});
  }
  inconnus.push(`${req.method} ${chemin.pathname}`);
  return repondre(501, { message: "authentification simulée : adresse inconnue" });
});
await new Promise((r) => serveur.listen(0, "127.0.0.1", r));

const enfant = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("./integration.ts", import.meta.url))], {
  stdio: "inherit",
  env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${serveur.address().port}`, SUPABASE_PUBLISHABLE_KEY: publique, SUPABASE_SECRET_KEY: secrete, TEST_USER_EMAIL: utilisateur.email, TEST_USER_PASSWORD: motDePasse },
});
const code = await new Promise((r) => enfant.on("exit", (c, signal) => r(signal ? 1 : c)));
serveur.close();
if (inconnus.length) console.error(`FAIL  - authentification simulée : adresses inconnues : ${[...new Set(inconnus)].join(", ")}`);
console.log(`intégration avec authentification SIMULÉE : ${code === 0 && !inconnus.length ? "réussie" : "en échec"}`);
process.exitCode = code || (inconnus.length ? 1 : 0);
