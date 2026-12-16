/**
 * DATA-2b, mode local contre un PostgreSQL jetable : actions du web (Turnstile, adresse non confirmée, renvoi),
 * lien de réinitialisation (/auth/reset) et suppression du compte par DELETE /api/v1/me. Cookies, redirections et
 * Resend simulés. À lancer sur une base vide (job CI auth-locale).
 */
import assert from "node:assert/strict";
import { mock } from "node:test";

const pot = new Map<string, string>();
mock.module("next/headers", {
  namedExports: {
    cookies: async () => ({
      set: (nom: string, valeur: string) => pot.set(nom, valeur),
      delete: (nom: string) => pot.delete(nom),
      get: (nom: string) => (pot.has(nom) ? { value: pot.get(nom) } : undefined),
    }),
    headers: async () => new Headers({ "x-forwarded-for": "203.0.113.20" }),
  },
});
class Redirection extends Error {
  constructor(readonly vers: string) {
    super(vers);
  }
}
mock.module("next/navigation", {
  namedExports: {
    redirect: (vers: string) => {
      throw new Redirection(vers);
    },
  },
});

process.env.AUTH_MODE = "local";
process.env.BETTER_AUTH_SECRET = "secret-de-test-".padEnd(44, "x");
process.env.RESEND_API_KEY = "cle-de-test";
process.env.NEXT_PUBLIC_SITE_URL = "https://site.test";
process.env.AUTH_EMAILS_AUTORISES = "@resend.dev";
process.env.TURNSTILE_SECRET_KEY = "secret-turnstile-de-test";

const envois: { to: string[]; html: string }[] = [];
globalThis.fetch = (async (entree: string | URL | Request, init?: RequestInit) => {
  const url = String(entree instanceof Request ? entree.url : entree);
  if (url.startsWith("https://api.resend.com/")) {
    envois.push(JSON.parse(String(init?.body)) as (typeof envois)[number]);
    return Response.json({ id: "x" });
  }
  if (url.startsWith("https://challenges.cloudflare.com/")) {
    return Response.json({ success: (init?.body as URLSearchParams).get("response") === "bon" });
  }
  assert.fail(`appel sortant inattendu : ${url}`);
}) as typeof fetch;

const { closePool, closePoolAuth, query } = await import("@fidwastafid/db");
const { appliquerMigrationsAuth } = await import("../../../packages/db/src/migrateAuth.js");
const actions = await import("../src/lib/authActions.js");
const reset = await import("../src/app/auth/reset/route.js");
const me = await import("../src/app/api/v1/me/route.js");
const limites = await import("../src/app/api/v1/_lib/rateLimit.js");

async function redirection(action: Promise<unknown>): Promise<string> {
  try {
    await action;
  } catch (err) {
    if (err instanceof Redirection) return err.vers;
    throw err;
  }
  throw new Error("aucune redirection");
}
const formulaire = (champs: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(champs)) f.set(k, v);
  return f;
};
const jetonDuDernierEnvoi = () =>
  new URL(/href="([^"]+)"/.exec(envois.at(-1)!.html)![1]!.replace(/&amp;/g, "&")).searchParams.get("token_hash")!;

const email = "membre@resend.dev";
const base = { email, password: "mot-de-passe-1", pseudo: "Testeur", "cf-turnstile-response": "bon" };

try {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await query(`create table users (id uuid primary key, public_id text not null unique, pseudo text not null unique, couleur_avatar text not null default 'olive', created_at timestamptz not null default now())`);
  await query(`create table admins (id uuid primary key references users(id))`);
  await query(`create table rate_limits (cle text primary key, compte integer not null default 1, fenetre_debut timestamptz not null default now())`);
  await query(`create table journal_audit (id bigserial primary key, admin_id uuid not null references users(id), action text not null, cible_type text not null, cible_id text, details jsonb, created_at timestamptz not null default now())`);
  await query(`create table deals (id bigserial primary key, submitter_id uuid references users(id), titre text not null)`);
  await query(`create table commentaires (id bigserial primary key, auteur_id uuid references users(id), contenu text not null)`);
  await query(`create table votes (user_id uuid not null references users(id), deal_id bigint not null references deals(id))`);
  await appliquerMigrationsAuth();

  // Turnstile à l'inscription : sans jeton valide, rien n'est créé
  assert.equal(
    await redirection(actions.inscriptionAction(formulaire({ ...base, "cf-turnstile-response": "faux" }))),
    "/inscription?erreur=turnstile&next=%2F"
  );
  assert.equal((await query("select 1 from users")).length, 0);
  assert.equal(await redirection(actions.inscriptionAction(formulaire(base))), "/inscription?etape=verification");

  // adresse non confirmée : cookie signé, puis renvoi (limité la première minute)
  assert.equal(
    await redirection(actions.connexionAction(formulaire({ email, password: base.password }))),
    "/connexion?erreur=non-confirme&next=%2F"
  );
  assert.ok(pot.has("fid_renvoi"));
  assert.ok(!pot.has("fid_session"));
  assert.equal(await redirection(actions.renvoyerConfirmationAction()), "/connexion?erreur=limite");
  mock.timers.tick(61_000);
  const avant = envois.length;
  assert.equal(await redirection(actions.renvoyerConfirmationAction()), "/inscription?etape=verification");
  assert.equal(envois.length, avant + 1);
  await query(`update auth_app."user" set "emailVerified" = true`);
  assert.equal(await redirection(actions.connexionAction(formulaire({ email, password: base.password }))), "/");
  const session = pot.get("fid_session")!;

  // mot de passe oublié, lien, nouveau mot de passe
  mock.timers.tick(61_000);
  assert.equal(
    await redirection(actions.motDePasseOublieAction(formulaire({ email, "cf-turnstile-response": "bon" }))),
    "/mot-de-passe-oublie?etape=envoye"
  );
  const jeton = jetonDuDernierEnvoi();
  pot.clear();
  const suivi = await reset.GET(new Request(`https://site.test/auth/reset?token_hash=${jeton}&type=recovery`));
  assert.equal(new URL(suivi.headers.get("location")!).pathname + new URL(suivi.headers.get("location")!).search, "/reinitialiser-mot-de-passe");
  assert.equal(pot.get("fid_reinit"), jeton);
  assert.ok(!pot.has("fid_session"), "le lien n'ouvre aucune session");
  const nouveau = { password: "mot-de-passe-2", passwordConfirmation: "mot-de-passe-2" };
  assert.equal(
    await redirection(actions.reinitialiserMotDePasseAction(formulaire({ ...nouveau, passwordConfirmation: "autre-chose" }))),
    "/reinitialiser-mot-de-passe?erreur=confirmation"
  );
  pot.set("fid_session", session);
  assert.equal(await redirection(actions.reinitialiserMotDePasseAction(formulaire(nouveau))), "/?motdepasse=reinitialise");
  assert.equal(pot.size, 0, "cookies supprimés");
  assert.equal((await query(`select 1 from auth_app."session"`)).length, 0, "sessions fermées");
  const reutilise = await reset.GET(new Request(`https://site.test/auth/reset?token_hash=${jeton}&type=recovery`));
  assert.match(reutilise.headers.get("location")!, /erreur=invalide$/);

  // suppression : commentaire et deal conservés sans auteur, compte et sessions effacés
  assert.equal(await redirection(actions.connexionAction(formulaire({ email, password: nouveau.password }))), "/");
  const jetonSession = pot.get("fid_session")!;
  const [u] = await query<{ id: string }>("select id from users");
  await query("insert into deals (submitter_id, titre) values ($1, 'deal')", [u!.id]);
  await query("insert into commentaires (auteur_id, contenu) values ($1, 'commentaire')", [u!.id]);
  const requete = () => new Request("https://site.test/api/v1/me", { method: "DELETE", headers: { authorization: `Bearer ${jetonSession}` } });
  assert.equal((await me.DELETE(requete(), undefined as never)).status, 200);
  assert.deepEqual(await query("select auteur_id, contenu from commentaires"), [{ auteur_id: null, contenu: "commentaire" }]);
  assert.deepEqual(await query("select submitter_id, titre from deals"), [{ submitter_id: null, titre: "deal" }]);
  for (const table of ["users", `auth_app."user"`, `auth_app."session"`, `auth_app."account"`, "auth_app.verification"]) {
    assert.equal((await query(`select 1 from ${table}`)).length, 0, table);
  }
  assert.equal((await me.DELETE(requete(), undefined as never)).status, 401);

  // limites de l'API (communes aux deux modes) : en rafale, exactement la limite passe, par utilisateur et par IP
  const depuis = (ip: string) => new Request("https://site.test/", { headers: { "x-forwarded-for": ip } });
  for (const [action, { limit }] of Object.entries(limites.RATE_LIMITS) as [keyof typeof limites.RATE_LIMITS, { limit: number }][]) {
    const rafale = async (f: (i: number) => Promise<boolean>) =>
      (await Promise.all(Array.from({ length: limit + 20 }, (_, i) => f(i)))).filter((bloque) => !bloque).length;
    await query("delete from rate_limits");
    assert.equal(await rafale((i) => limites.isRateLimited(action, depuis(`192.0.2.${i}`), "meme-membre")), limit, `${action} par membre`);
    assert.equal(await rafale((i) => limites.isRateLimited(action, depuis("192.0.2.250"), `membre-${i}`)), limit, `${action} par IP`);
    await query("delete from rate_limits");
    assert.equal(await rafale((i) => limites.isRateLimitedByEmail(action, depuis(`192.0.2.${i}`), "a@resend.dev")), limit, `${action} par adresse`);
  }
  console.log("  ok  - mode local : actions du web, lien de réinitialisation, suppression du compte, rafales");
} finally {
  mock.timers.reset();
  await closePoolAuth();
  await closePool();
}
