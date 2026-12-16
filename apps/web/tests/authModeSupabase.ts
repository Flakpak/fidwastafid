/**
 * DATA-2a : sans AUTH_MODE (production) ou avec « supabase », le web fait exactement les mêmes appels à Supabase
 * et pose le même cookie qu'avant. Aucun réseau : fetch, cookies et redirections sont simulés.
 */
import assert from "node:assert/strict";
import { mock } from "node:test";

const cookies: { nom: string; valeur?: string; options?: unknown }[] = [];
mock.module("next/headers", {
  namedExports: {
    cookies: async () => ({
      set: (nom: string, valeur: string, options: unknown) => cookies.push({ nom, valeur, options }),
      delete: (nom: string) => cookies.push({ nom }),
      get: () => ({ value: "jeton-en-cours" }),
    }),
    headers: async () => new Headers(),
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

process.env.SUPABASE_URL = "https://projet.supabase.test";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
delete process.env.DATABASE_URL; // toute tentative d'ouvrir une base locale échouerait ici
delete process.env.BETTER_AUTH_SECRET;

const appels: { methode: string; chemin: string; autorisation: string | null }[] = [];
globalThis.fetch = (async (entree: string | URL | Request, init?: RequestInit) => {
  const requete = new Request(entree, init);
  const url = new URL(requete.url);
  assert.equal(url.host, "projet.supabase.test", "seul Supabase est appelé");
  appels.push({ methode: requete.method, chemin: url.pathname + url.search, autorisation: requete.headers.get("authorization") });
  if (url.pathname === "/auth/v1/token") {
    return Response.json({ access_token: "jeton-supabase", token_type: "bearer", expires_in: 3600, refresh_token: "r", user: { id: "u" } });
  }
  if (url.pathname === "/auth/v1/user") return Response.json({ msg: "jeton refusé" }, { status: 401 });
  return Response.json({ user: { id: "u" } });
}) as typeof fetch;

const actions = await import("../src/lib/authActions.js");
const { middleware } = await import("../src/middleware.js");
const { NextRequest } = await import("next/server");
const cookieRenouvele = (chemin: string, methode = "GET") =>
  middleware(new NextRequest(`http://x.test${chemin}`, { method: methode, headers: { cookie: "fid_session=j" } })).cookies.get("fid_session");
const { getCurrentUser } = await import("@fidwastafid/auth");

async function redirection(action: Promise<void>): Promise<string> {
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

for (const mode of [undefined, "supabase"]) {
  if (mode) process.env.AUTH_MODE = mode;
  else delete process.env.AUTH_MODE;
  appels.length = 0;
  cookies.length = 0;
  assert.equal(cookieRenouvele("/concept"), undefined, "mode supabase : cookie jamais réécrit");

  const vers = await redirection(actions.connexionAction(formulaire({ email: "a@b.test", password: "x", next: "/compte" })));
  assert.equal(vers, "/compte");
  assert.deepEqual(appels.map((a) => `${a.methode} ${a.chemin}`), ["POST /auth/v1/token?grant_type=password"]);
  assert.deepEqual(cookies, [
    { nom: "fid_session", valeur: "jeton-supabase", options: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 3600 } },
  ]);

  appels.length = 0;
  await redirection(actions.inscriptionAction(formulaire({ email: "a@b.test", password: "xxxxxxxx", pseudo: "p" })));
  assert.match(appels[0]!.chemin, /^\/auth\/v1\/signup\?redirect_to=.*%2Fauth%2Fconfirm$/);

  appels.length = 0;
  cookies.length = 0;
  assert.equal(await redirection(actions.deconnexionAction()), "/");
  assert.equal(appels.length, 0, "déconnexion : cookie supprimé, aucun appel");
  assert.deepEqual(cookies, [{ nom: "fid_session" }]);

  const reponse = await getCurrentUser(new Request("http://x.test", { headers: { authorization: "Bearer jeton-a" } }));
  assert.equal(reponse, null);
  assert.deepEqual(appels, [{ methode: "GET", chemin: "/auth/v1/user", autorisation: "Bearer jeton-a" }]);
}

process.env.AUTH_MODE = "local";
assert.equal(cookieRenouvele("/concept")?.maxAge, 400 * 24 * 60 * 60);
assert.equal(cookieRenouvele("/auth/confirm"), undefined);
assert.equal(cookieRenouvele("/concept", "POST"), undefined);

process.env.AUTH_MODE = "autre";
await assert.rejects(redirection(actions.connexionAction(formulaire({ email: "a@b.test", password: "x" }))), /AUTH_MODE invalide/);

console.log("  ok  - mode supabase : mêmes appels, même cookie ; AUTH_MODE inconnu refusé");
