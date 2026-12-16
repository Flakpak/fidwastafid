/**
 * Parcours complet en mode local contre un PostgreSQL jetable (DATABASE_URL), sans Supabase :
 * migrations, inscription, refus avant confirmation, confirmation, connexion, session (cookie et Bearer),
 * déconnexion, envoi refusé hors liste. L'envoi Resend est intercepté (aucun e-mail réel).
 */
import assert from "node:assert/strict";
import { mock } from "node:test";
import { closePool, closePoolAuth, query } from "@fidwastafid/db";
import { appliquerMigrationsAuth } from "../../db/src/migrateAuth.js";
import { getMigrations } from "better-auth/db/migration";

process.env.AUTH_MODE = "local";
process.env.BETTER_AUTH_SECRET = "secret-de-test-".padEnd(44, "x");
process.env.RESEND_API_KEY = "cle-de-test";
process.env.NEXT_PUBLIC_SITE_URL = "https://site.test";
process.env.AUTH_EMAILS_AUTORISES = "@resend.dev,membre@exemple.test";

const envois: { from: string; to: string[]; subject: string; html: string; text: string }[] = [];
let resendEnPanne = false;
const fetchReel = globalThis.fetch;
globalThis.fetch = (async (entree: string | URL | Request, init?: RequestInit) => {
  const url = String(entree instanceof Request ? entree.url : entree);
  if (url.startsWith("https://api.resend.com/")) {
    if (resendEnPanne) return new Response("panne", { status: 500 });
    envois.push(JSON.parse(String(init?.body)) as (typeof envois)[number]);
    return Response.json({ id: "x" });
  }
  assert.fail(`appel sortant inattendu : ${url}`);
  return fetchReel(entree, init);
}) as typeof fetch;

const { getCurrentUser, requireUser, requireAdmin, AuthError } = await import("../src/index.js");
const comptes = await import("../src/comptes.js");
const serveur = await import("../src/local/serveur.js");
const modeles = await import("../src/local/modeles.js");

const avecCookie = (jeton: string) => new Request("http://x.test", { headers: { cookie: `fid_session=${jeton}` } });
const avecBearer = (jeton: string) => new Request("http://x.test", { headers: { authorization: `Bearer ${jeton}` } });
const jetonDuDernierEnvoi = () => new URL(/href="([^"]+)"/.exec(envois.at(-1)!.html)![1]!).searchParams.get("token_hash")!;
const demande = { email: "Membre@exemple.test", password: "mot-de-passe-1", pseudo: "Testeur" };

async function main() {
  // tables publiques minimales (copie de 0001_init.sql), la base Supabase n'étant pas rejouable ici
  await query(`create table if not exists users (id uuid primary key, public_id text not null unique, pseudo text not null unique, created_at timestamptz not null default now())`);
  await query(`create table if not exists admins (id uuid primary key references users(id), created_at timestamptz not null default now())`);

  // garde : une base qui porte les marqueurs de Supabase est refusée, sans rien créer
  await query("create schema auth; create table auth.users (id int)");
  await assert.rejects(appliquerMigrationsAuth(), /marqueurs de Supabase/);
  assert.equal((await query("select 1 from pg_namespace where nspname = 'auth_app'")).length, 0);
  await query("drop schema auth cascade");
  await appliquerMigrationsAuth();
  await appliquerMigrationsAuth(); // rejouable
  const ecarts = await getMigrations(serveur.options());
  assert.deepEqual([ecarts.toBeCreated, ecarts.toBeAdded], [[], []], "le SQL couvre le schéma attendu par la bibliothèque");

  assert.equal(await comptes.inscrire(demande), true);
  assert.deepEqual(envois.at(-1)!.to, ["membre@exemple.test"]);
  assert.equal((await query("select pseudo from users")).length, 1);
  const courriel = envois.at(-1)!;
  assert.equal(courriel.from, "Fidwastafid <noreply@fidwastafid.com>");
  assert.equal(courriel.subject, "Confirme ton adresse e-mail");
  assert.match(courriel.html, /<p>Bonjour Testeur,<\/p>/);
  assert.match(courriel.html, />Confirmer mon adresse<\/a>/);
  assert.doesNotMatch(courriel.html, /<img/);
  const lien = /href="([^"]+)"/.exec(courriel.html)![1]!.replace(/&amp;/g, "&");
  assert.equal(
    courriel.text,
    [
      "Bonjour Testeur,",
      "Pour activer ton compte Fidwastafid, confirme ton adresse e-mail :",
      `Confirmer mon adresse : ${lien}`,
      "Ce lien est valable 24 heures. Si tu n'as pas créé de compte, ignore ce message.",
      "Fidwastafid",
    ].join("\n\n")
  );
  const charge = JSON.parse(Buffer.from(new URL(lien).searchParams.get("token_hash")!.split(".")[1]!, "base64url").toString()) as { iat: number; exp: number };
  assert.equal(charge.exp - charge.iat, 24 * 60 * 60, "lien de confirmation valable 24 h");
  assert.equal(serveur.options().emailAndPassword.resetPasswordTokenExpiresIn, 60 * 60);
  const reinitialisation = modeles.composer(modeles.REINITIALISATION, "https://site.test/x");
  assert.equal(reinitialisation.objet, "Réinitialise ton mot de passe");
  assert.match(reinitialisation.texte, /Choisir un nouveau mot de passe : https:\/\/site\.test\/x\n\nCe lien est valable 1 heure\./);
  assert.match(modeles.composer(modeles.CONFIRMATION, "https://site.test/x", "<b>&").html, /Bonjour &lt;b&gt;&amp;,/);
  assert.equal(await comptes.connecter(demande.email, demande.password), null, "refus avant confirmation");

  const nombre = envois.length;
  assert.equal(await comptes.inscrire(demande), true, "réinscription d'un compte non confirmé");
  assert.equal(envois.length, nombre + 1, "le lien est renvoyé");

  assert.equal(await comptes.confirmer("jeton-faux"), null);
  const session = await comptes.confirmer(jetonDuDernierEnvoi());
  assert.ok(session, "la confirmation ouvre une session");
  assert.equal((await getCurrentUser(avecCookie(session.token)))?.pseudo, "Testeur");
  assert.equal(await comptes.connecter(demande.email, "mauvais-mot-de-passe"), null);
  const connexion = await comptes.connecter(demande.email, demande.password);
  assert.ok(connexion);
  assert.equal(connexion.expiresIn, 30 * 24 * 60 * 60);

  // horloge simulée : 30 jours glissants, renouvellement à la visite, au plus une fois par jour
  const HEURE = 60 * 60 * 1000;
  const JOUR = 24 * HEURE;
  const active = await comptes.connecter(demande.email, demande.password);
  const oubliee = await comptes.connecter(demande.email, demande.password);
  assert.ok(active && oubliee);
  const echeance = async (jeton: string) =>
    (await query<{ e: Date }>(`select "expiresAt" as e from auth_app."session" where token = $1`, [jeton]))[0]!.e.getTime();
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    const initiale = await echeance(active.token);
    mock.timers.tick(HEURE + 60_000);
    assert.ok(await getCurrentUser(avecCookie(active.token)), "connecté après 1 h");
    assert.equal(await echeance(active.token), initiale, "moins d'un jour : aucune écriture");
    mock.timers.tick(10 * JOUR);
    assert.ok(await getCurrentUser(avecCookie(active.token)), "visite au jour 10");
    const repoussee = await echeance(active.token);
    assert.ok(repoussee >= initiale + 10 * JOUR, "session repoussée à la visite");
    mock.timers.tick(HEURE);
    await getCurrentUser(avecCookie(active.token));
    assert.equal(await echeance(active.token), repoussee, "au plus un renouvellement par jour");
    mock.timers.tick(29 * JOUR - HEURE);
    assert.ok(await getCurrentUser(avecCookie(active.token)), "active à J+29 après une visite");
    assert.equal(await getCurrentUser(avecCookie(oubliee.token)), null, "expirée après plus de 31 jours sans visite");
  } finally {
    mock.timers.reset();
  }
  const seule = await comptes.connecter(demande.email, demande.password);
  assert.ok(seule);
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    mock.timers.tick(31 * JOUR);
    assert.equal(await getCurrentUser(avecCookie(seule.token)), null, "expirée à J+31 sans visite");
  } finally {
    mock.timers.reset();
  }

  const membre = await requireUser(avecBearer(connexion.token));
  assert.equal(membre.pseudo, "Testeur");
  assert.equal(membre.isAdmin, false);
  assert.equal(await comptes.lireEmail(membre.id), "membre@exemple.test");
  await assert.rejects(requireAdmin(avecCookie(connexion.token)), AuthError);
  await query("insert into admins (id) values ($1)", [membre.id]);
  assert.equal((await requireAdmin(avecCookie(connexion.token))).isAdmin, true);
  assert.equal(await getCurrentUser(avecBearer("jeton-inconnu")), null);

  await comptes.deconnecter(connexion.token);
  assert.equal(await getCurrentUser(avecCookie(connexion.token)), null, "session révoquée");

  const avant = envois.length;
  assert.equal(await comptes.inscrire({ email: "autre@exemple.test", password: demande.password, pseudo: "Autre" }), false, "hors liste : refusé");
  assert.equal(envois.length, avant);
  resendEnPanne = true;
  assert.equal(await comptes.inscrire({ email: "panne@resend.dev", password: demande.password, pseudo: "Panne" }), false, "échec d'envoi remonté");
  resendEnPanne = false;
  assert.equal(await comptes.inscrire({ email: "x@resend.dev", password: demande.password, pseudo: "Testeur" }), false, "pseudo déjà pris");

  console.log("  ok  - parcours complet en mode local");
}

try {
  await main();
} finally {
  await closePoolAuth();
  await closePool();
}
