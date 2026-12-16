/**
 * Parcours complet en mode local contre un PostgreSQL jetable (DATABASE_URL), sans Supabase : migrations,
 * inscription, confirmation, connexion, session, mot de passe oublié, limitations, admin avec TOTP, suppression.
 * L'envoi Resend est intercepté (aucun e-mail réel) ; l'horloge est simulée (node:test, Date seulement).
 */
import assert from "node:assert/strict";
import { mock } from "node:test";
import { closePool, closePoolAuth, query, withTransaction } from "@fidwastafid/db";
import { appliquerMigrationsAuth } from "../../db/src/migrateAuth.js";
import { getMigrations } from "better-auth/db/migration";

process.env.AUTH_MODE = "local";
process.env.BETTER_AUTH_SECRET = "secret-de-test-".padEnd(44, "x");
process.env.RESEND_API_KEY = "cle-de-test";
process.env.NEXT_PUBLIC_SITE_URL = "https://site.test";
process.env.AUTH_EMAILS_AUTORISES = "@resend.dev,@exemple.test";

const envois: { from: string; to: string[]; subject: string; html: string; text: string }[] = [];
let resendEnPanne = false;
globalThis.fetch = (async (entree: string | URL | Request, init?: RequestInit) => {
  const url = String(entree instanceof Request ? entree.url : entree);
  if (url.startsWith("https://api.resend.com/")) {
    if (resendEnPanne) return new Response("panne", { status: 500 });
    envois.push(JSON.parse(String(init?.body)) as (typeof envois)[number]);
    return Response.json({ id: "x" });
  }
  assert.fail(`appel sortant inattendu : ${url}`);
}) as typeof fetch;

const { getCurrentUser, requireUser, requireAdmin, AuthError } = await import("../src/index.js");
const comptes = await import("../src/comptes.js");
const admin = await import("../src/local/admin.js");
const totp = await import("../src/local/totp.js");
const serveur = await import("../src/local/serveur.js");
const modeles = await import("../src/local/modeles.js");

const MINUTE = 60_000;
const HEURE = 60 * MINUTE;
const JOUR = 24 * HEURE;

const avecCookie = (jeton: string) => new Request("http://x.test", { headers: { cookie: `fid_session=${jeton}` } });
const avecBearer = (jeton: string) => new Request("http://x.test", { headers: { authorization: `Bearer ${jeton}` } });
const lienDuDernierEnvoi = () => new URL(/href="([^"]+)"/.exec(envois.at(-1)!.html)![1]!.replace(/&amp;/g, "&"));
const jetonDuDernierEnvoi = () => lienDuDernierEnvoi().searchParams.get("token_hash")!;
let ips = 0;
const autreIp = () => `198.51.100.${++ips}`;
const demande = { email: "Membre@exemple.test", password: "mot-de-passe-1", pseudo: "Testeur" };
const ouvrir = async (email: string, password: string) => {
  const r = await comptes.connecter(email, password, autreIp());
  assert.equal(r.etat, "ok", "connexion attendue");
  return r as { etat: "ok"; token: string; expiresIn: number };
};
const limitations = async () =>
  Number((await query<{ n: string }>("select count(*) as n from journal_audit where action = 'limitation'"))[0]!.n);

async function preparer() {
  // tables publiques minimales (copies de 0001, 0002, 0003, 0006), la base Supabase n'étant pas rejouable ici
  await query(`create table users (id uuid primary key, public_id text not null unique, pseudo text not null unique, couleur_avatar text not null default 'olive', created_at timestamptz not null default now())`);
  await query(`create table admins (id uuid primary key references users(id), created_at timestamptz not null default now())`);
  await query(`create table rate_limits (cle text primary key, compte integer not null default 1, fenetre_debut timestamptz not null default now())`);
  await query(`create table journal_audit (id bigserial primary key, admin_id uuid not null references users(id), action text not null, cible_type text not null, cible_id text, details jsonb, created_at timestamptz not null default now())`);

  // garde : une base qui porte les marqueurs de Supabase est refusée, sans rien créer
  await query("create schema auth; create table auth.users (id int)");
  await assert.rejects(appliquerMigrationsAuth(), /marqueurs de Supabase/);
  assert.equal((await query("select 1 from pg_namespace where nspname = 'auth_app'")).length, 0);
  await query("drop schema auth cascade");
  await appliquerMigrationsAuth();
  await appliquerMigrationsAuth(); // rejouable
  const ecarts = await getMigrations(serveur.options());
  assert.deepEqual([ecarts.toBeCreated, ecarts.toBeAdded], [[], []], "le SQL couvre le schéma attendu par la bibliothèque");
}

async function inscriptionEtConnexion() {
  assert.equal(await comptes.inscrire(demande, autreIp()), "ok");
  assert.deepEqual(envois.at(-1)!.to, ["membre@exemple.test"]);
  const courriel = envois.at(-1)!;
  assert.equal(courriel.from, "Fidwastafid <noreply@fidwastafid.com>");
  assert.equal(courriel.subject, "Confirme ton adresse e-mail");
  assert.match(courriel.html, /<p>Bonjour Testeur,<\/p>/);
  assert.doesNotMatch(courriel.html, /<img/);
  assert.equal(
    courriel.text,
    [
      "Bonjour Testeur,",
      "Pour activer ton compte Fidwastafid, confirme ton adresse e-mail :",
      `Confirmer mon adresse : ${lienDuDernierEnvoi()}`,
      "Ce lien est valable 24 heures. Si tu n'as pas créé de compte, ignore ce message.",
      "Fidwastafid",
    ].join("\n\n")
  );

  // adresse non confirmée : dit seulement avec le bon mot de passe
  assert.deepEqual(await comptes.connecter(demande.email, demande.password, autreIp()), { etat: "non-confirme" });
  assert.deepEqual(await comptes.connecter(demande.email, "mauvais-mot-de-passe", autreIp()), { etat: "refus" });
  assert.deepEqual(await comptes.connecter("inconnu@exemple.test", "mauvais-mot-de-passe", autreIp()), { etat: "refus" });

  // renvoi : jeton signé, limité à 1 par minute
  const jeton = comptes.jetonRenvoi(demande.email);
  assert.equal(comptes.lireJetonRenvoi(jeton), "membre@exemple.test");
  assert.equal(comptes.lireJetonRenvoi(`${jeton}x`), null);
  assert.equal(await comptes.renvoyerConfirmation(demande.email), "limite", "moins d'une minute après l'inscription");
  mock.timers.tick(MINUTE + 1000);
  const avant = envois.length;
  assert.equal(await comptes.renvoyerConfirmation(demande.email), "ok");
  assert.equal(envois.length, avant + 1, "le lien est renvoyé");

  assert.equal(await comptes.confirmer("jeton-faux"), null);
  const session = await comptes.confirmer(jetonDuDernierEnvoi());
  assert.ok(session, "la confirmation ouvre une session");
  assert.equal((await getCurrentUser(avecCookie(session.token)))?.pseudo, "Testeur");
  const connexion = await ouvrir(demande.email, demande.password);
  assert.equal(connexion.expiresIn, 30 * 24 * 60 * 60);
}

async function sessionsGlissantes() {
  const active = await ouvrir(demande.email, demande.password);
  const oubliee = await ouvrir(demande.email, demande.password);
  const echeance = async (jeton: string) =>
    (await query<{ e: Date }>(`select "expiresAt" as e from auth_app."session" where token = $1`, [jeton.split(".")[0]]))[0]!.e.getTime();
  const initiale = await echeance(active.token);
  mock.timers.tick(HEURE + MINUTE);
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
}

async function motDePasseOublie() {
  const ancienneSession = await ouvrir(demande.email, demande.password);
  const autreSession = await ouvrir(demande.email, demande.password);

  // réponse identique, adresse connue ou non ; aucun envoi pour une inconnue
  mock.timers.tick(MINUTE + 1000);
  const avant = envois.length;
  assert.equal(await comptes.demanderReinitialisation("inconnu@exemple.test", autreIp()), "ok");
  assert.equal(envois.length, avant);
  assert.equal(await comptes.demanderReinitialisation(demande.email, autreIp()), "ok");
  assert.equal(envois.length, avant + 1);
  assert.equal(envois.at(-1)!.subject, "Réinitialise ton mot de passe");
  assert.match(envois.at(-1)!.text, /Ce lien est valable 1 heure\./);
  const lien = lienDuDernierEnvoi();
  assert.equal(lien.origin + lien.pathname, "https://site.test/auth/reset");
  assert.equal(lien.searchParams.get("type"), "recovery");
  const premier = jetonDuDernierEnvoi();

  // envoi en panne : même réponse (aucune révélation), journalisé
  mock.timers.tick(MINUTE + 1000);
  resendEnPanne = true;
  assert.equal(await comptes.demanderReinitialisation(demande.email, autreIp()), "ok");
  resendEnPanne = false;

  // lien expiré après 1 h
  mock.timers.tick(HEURE);
  assert.equal(await comptes.lienReinitialisationValide(premier), false);
  assert.equal(await comptes.reinitialiser(premier, "mot-de-passe-2"), false, "lien expiré refusé");

  assert.equal(await comptes.demanderReinitialisation(demande.email, autreIp()), "ok");
  const concurrent = jetonDuDernierEnvoi();
  mock.timers.tick(MINUTE + 1000);
  assert.equal(await comptes.demanderReinitialisation(demande.email, autreIp()), "ok");
  const jeton = jetonDuDernierEnvoi();
  assert.equal(await comptes.lienReinitialisationValide(jeton), true);
  assert.equal(await comptes.reinitialiser(jeton, "mot-de-passe-2"), true);
  assert.equal(await comptes.reinitialiser(jeton, "mot-de-passe-3"), false, "lien réutilisé refusé");
  assert.equal(await comptes.lienReinitialisationValide(concurrent), false, "les autres liens sont annulés");
  assert.equal(await getCurrentUser(avecCookie(ancienneSession.token)), null, "session fermée");
  assert.equal(await getCurrentUser(avecCookie(autreSession.token)), null, "toutes les sessions fermées");
  assert.equal((await comptes.connecter(demande.email, demande.password, autreIp())).etat, "refus");
  await ouvrir(demande.email, "mot-de-passe-2");
  demande.password = "mot-de-passe-2";
}

async function limites() {
  mock.timers.tick(JOUR + MINUTE);
  const traces = await limitations();
  // connexion : 5 échecs par 15 min, par IP et par adresse
  const ip = "203.0.113.7";
  for (let i = 0; i < 4; i++) assert.equal((await comptes.connecter(demande.email, "mauvais-mot-de-passe", ip)).etat, "refus");
  assert.equal((await comptes.connecter(demande.email, "mauvais-mot-de-passe", ip)).etat, "limite", "5e échec");
  assert.equal((await comptes.connecter(demande.email, demande.password, autreIp())).etat, "limite", "bloquée par adresse");
  assert.equal((await comptes.connecter("autre@exemple.test", "x-mot-de-passe", ip)).etat, "limite", "bloquée par IP");
  assert.ok((await limitations()) > traces, "limitation journalisée");
  mock.timers.tick(15 * MINUTE + 1000);
  await ouvrir(demande.email, demande.password);

  // inscription : 3 par heure et par IP
  const robot = "203.0.113.8";
  for (const n of [1, 2, 3]) {
    assert.equal(await comptes.inscrire({ email: `r${n}@resend.dev`, password: "mot-de-passe-1", pseudo: `R${n}` }, robot), "ok");
  }
  assert.equal(await comptes.inscrire({ email: "r4@resend.dev", password: "mot-de-passe-1", pseudo: "R4" }, robot), "limite");

  // e-mails : 1 par minute et 5 par jour par adresse, compte existant ou non
  mock.timers.tick(JOUR + MINUTE);
  const cible = "r1@resend.dev";
  assert.equal(await comptes.demanderReinitialisation(cible, autreIp()), "ok");
  assert.equal(await comptes.demanderReinitialisation(cible, autreIp()), "limite", "1 par minute");
  for (let i = 0; i < 4; i++) {
    mock.timers.tick(MINUTE + 1000);
    assert.equal(await comptes.demanderReinitialisation(cible, autreIp()), "ok");
  }
  mock.timers.tick(MINUTE + 1000);
  assert.equal(await comptes.demanderReinitialisation(cible, autreIp()), "limite", "5 par jour");
  const cles = await query<{ cle: string }>("select cle from rate_limits where cle like 'local:%'");
  assert.ok(cles.length > 0 && cles.every((c) => !c.cle.includes("@")), "aucune adresse en clair");
}

async function administration() {
  mock.timers.tick(JOUR + MINUTE);
  const s = await ouvrir(demande.email, demande.password);
  const membre = await requireUser(avecBearer(s.token));
  assert.equal(await admin.etatAdmin(s.token), "refus");
  await assert.rejects(requireAdmin(avecCookie(s.token)), AuthError);
  await query("insert into admins (id) values ($1)", [membre.id]);
  assert.equal((await getCurrentUser(avecCookie(s.token)))?.isAdmin, true);
  await assert.rejects(requireAdmin(avecCookie(s.token)), AuthError, "admin sans TOTP refusé");
  assert.equal(await admin.etatAdmin(s.token), "enrolement");

  const e = await admin.preparerEnrolement(s.token);
  assert.ok(e);
  assert.match(e.uri, /^otpauth:\/\/totp\/Fidwastafid:membre%40exemple\.test\?secret=[A-Z2-7]{32}&issuer=Fidwastafid$/);
  assert.equal((await admin.preparerEnrolement(s.token))!.cle, e.cle, "même secret tant qu'il n'est pas confirmé");
  const secret = totp.dechiffrer(
    (await query<{ secret: string }>("select secret from auth_app.admin_totp"))[0]!.secret,
    process.env.BETTER_AUTH_SECRET!
  );
  assert.equal(totp.base32(secret), e.cle, "secret chiffré en base");
  const code = () => totp.codeTotp(secret, totp.pasCourant());

  assert.equal(await admin.confirmerEnrolement(s.token, "000000"), "refus");
  const active = await admin.confirmerEnrolement(s.token, code());
  assert.ok(typeof active !== "string");
  assert.equal(active.codes.length, 10);
  assert.equal(new Set(active.codes).size, 10);
  const enBase = await query<{ empreinte: string }>("select empreinte from auth_app.admin_code_secours");
  assert.ok(enBase.every((l) => !active.codes.includes(l.empreinte)), "codes de secours hachés");
  assert.equal(await admin.preparerEnrolement(s.token), null, "secret jamais réaffiché");
  assert.equal(await admin.confirmerEnrolement(s.token, code()), "refus");
  assert.equal((await requireAdmin(avecCookie(s.token))).isAdmin, true);
  assert.equal(await admin.etatAdmin(s.token), "ouvert");

  // 8 h exactement, sans renouvellement par l'usage
  mock.timers.tick(8 * HEURE - MINUTE);
  await requireAdmin(avecCookie(s.token));
  mock.timers.tick(2 * MINUTE);
  await assert.rejects(requireAdmin(avecCookie(s.token)), AuthError, "session admin expirée à 8 h");
  assert.ok(await getCurrentUser(avecCookie(s.token)), "la session de membre reste");
  assert.equal(await admin.etatAdmin(s.token), "code");

  const juste = code();
  assert.equal(await admin.validerCode(s.token, juste), "ok");
  const autre = await ouvrir(demande.email, demande.password);
  await assert.rejects(requireAdmin(avecCookie(autre.token)), AuthError, "chaque connexion redemande le code");
  assert.equal(await admin.validerCode(autre.token, juste), "refus", "code TOTP rejoué refusé");
  assert.equal(await admin.validerCode(autre.token, active.codes[0]!.toUpperCase()), "ok", "code de secours");
  assert.equal(await admin.validerCode(autre.token, active.codes[0]!), "refus", "code de secours à usage unique");

  for (let i = 0; i < 3; i++) assert.equal(await admin.validerCode(autre.token, "000000"), "refus");
  assert.equal(await admin.validerCode(autre.token, "000000"), "limite", "5e échec");
  assert.equal(await admin.validerCode(autre.token, active.codes[1]!), "limite");

  // rafale simultanée : au plus 5 essais sont réellement vérifiés (un déclencheur compte les vérifications)
  mock.timers.tick(15 * MINUTE + 1000);
  await query(`create table verifications (n int);
    create function noter_verification() returns trigger language plpgsql as $f$ begin insert into verifications values (1); return null; end $f$;
    create trigger noter after update on auth_app.admin_code_secours for each statement execute function noter_verification()`);
  const rafale = await Promise.all(Array.from({ length: 20 }, () => admin.validerCode(autre.token, "aaaaa-aaaaa")));
  assert.equal((await query("select 1 from verifications")).length, 5, "5 codes vérifiés au plus, même en rafale");
  assert.equal(rafale.filter((r) => r === "refus").length, 4);
  assert.equal(rafale.filter((r) => r === "limite").length, 16);
  assert.equal(await admin.validerCode(autre.token, active.codes[2]!), "limite", "code juste refusé une fois bloqué");
  await query("drop trigger noter on auth_app.admin_code_secours; drop function noter_verification(); drop table verifications");
  await comptes.deconnecter(autre.token);
  assert.equal((await query("select 1 from auth_app.admin_session")).length, 1, "session admin supprimée avec la session");
}

/** RFC 6238, annexe B (SHA-1) : vecteurs à 8 chiffres ; un code à 6 chiffres en est les 6 derniers (RFC 4226 §5.3). */
function vecteursRfc6238() {
  const secret = Buffer.from("12345678901234567890");
  const vecteurs: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  for (const [instant, attendu] of vecteurs) {
    assert.equal(totp.codeTotp(secret, Math.floor(instant / totp.PERIODE)), attendu.slice(-6), `RFC 6238, T=${instant}`);
  }
}

/** Tolérance d'horloge : un pas de part et d'autre, jamais deux ; rien à partir du dernier pas utilisé. */
function fenetreEtRejeu() {
  const secret = Buffer.from("12345678901234567890");
  const p = totp.pasCourant();
  for (const d of [-1, 0, 1]) assert.equal(totp.verifierTotp(secret, totp.codeTotp(secret, p + d), null), p + d);
  for (const d of [-2, 2]) assert.equal(totp.verifierTotp(secret, totp.codeTotp(secret, p + d), null), null);
  assert.equal(totp.verifierTotp(secret, totp.codeTotp(secret, p), p), null, "pas déjà utilisé");
  assert.equal(totp.verifierTotp(secret, totp.codeTotp(secret, p - 1), p), null, "pas antérieur au dernier utilisé");
  for (const mauvais of ["", "12345", "1234567", "abcdef"]) assert.equal(totp.verifierTotp(secret, mauvais, null), null);
}

function modelesEchappes() {
  const c = modeles.composer(modeles.CONFIRMATION, `https://site.test/x?a=1&b="2"`, `<img src=x onerror=alert(1)>'&`);
  assert.doesNotMatch(c.html, /<img/);
  assert.match(c.html, /Bonjour &lt;img src=x onerror=alert\(1\)&gt;&#39;&amp;,/);
  assert.match(c.html, /href="https:\/\/site\.test\/x\?a=1&amp;b=&quot;2&quot;"/);
}

async function pseudoHtmlDeBoutEnBout() {
  mock.timers.tick(JOUR + MINUTE);
  assert.equal(
    await comptes.inscrire({ email: "html@resend.dev", password: "mot-de-passe-1", pseudo: "<b>gras</b>" }, autreIp()),
    "ok"
  );
  assert.match(envois.at(-1)!.html, /Bonjour &lt;b&gt;gras&lt;\/b&gt;,/);
}

async function suppression() {
  const s = await ouvrir(demande.email, demande.password);
  const membre = await requireUser(avecBearer(s.token));
  await withTransaction(async (client) => {
    await client.query("delete from admins where id = $1", [membre.id]);
    await client.query("delete from users where id = $1", [membre.id]);
    await comptes.supprimerCompte(client, membre.id);
  });
  for (const table of [`"user" where id`, `"session" where "userId"`, `"account" where "userId"`, "admin_totp where user_id"]) {
    assert.equal((await query(`select 1 from auth_app.${table} = $1`, [membre.id])).length, 0, table);
  }
  assert.equal((await query("select 1 from auth_app.admin_code_secours")).length, 0);
  assert.equal(await getCurrentUser(avecCookie(s.token)), null);
  assert.equal((await comptes.connecter(demande.email, demande.password, autreIp())).etat, "refus");
}

async function refusDivers() {
  mock.timers.tick(JOUR + MINUTE);
  const avant = envois.length;
  const essai = (email: string, pseudo: string) => comptes.inscrire({ email, password: "mot-de-passe-1", pseudo }, autreIp());
  assert.equal(await essai("autre@ailleurs.test", "Autre"), "refus", "hors liste : refusé");
  assert.equal(envois.length, avant);
  resendEnPanne = true;
  assert.equal(await essai("panne@resend.dev", "Panne"), "refus", "échec d'envoi remonté");
  resendEnPanne = false;
  assert.equal(await essai("x@resend.dev", "R1"), "refus", "pseudo déjà pris");
  assert.equal(await essai("x@resend.dev", "X"), "ok", "le pseudo refusé n'a pas consommé l'envoi de la minute");
}

/** Vingt requêtes simultanées par limitation : jamais plus que la limite n'est acceptée (TOTP : voir plus haut). */
async function rafales() {
  mock.timers.tick(JOUR + MINUTE);
  const vingt = <T>(f: (i: number) => Promise<T>) => Promise.all(Array.from({ length: 20 }, (_, i) => f(i)));
  const nombre = <T>(liste: T[], valeur: T) => liste.filter((x) => x === valeur).length;
  const inscription = (email: string, pseudo: string, ip: string) =>
    comptes.inscrire({ email, password: "mot-de-passe-1", pseudo }, ip);

  // inscription : 3 par heure et par IP
  const ip = autreIp();
  const parIp = await vingt((i) => inscription(`rafale${i}@resend.dev`, `Rafale${i}`, ip));
  assert.equal(nombre(parIp, "ok"), 3, "inscriptions par IP");
  assert.equal(nombre(parIp, "limite"), 17);

  // envoi d'inscription : 1 par minute et par adresse, quelle que soit l'IP
  const avantInscription = envois.length;
  const parAdresse = await vingt((i) => inscription("salve@resend.dev", `Salve${i}`, autreIp()));
  assert.equal(nombre(parAdresse, "limite"), 19, "envois d'inscription par adresse");
  assert.ok(envois.length <= avantInscription + 1);

  // renvoi de la confirmation : 1 par minute, puis 5 par jour
  mock.timers.tick(JOUR + MINUTE);
  const nonConfirme = "rafale0@resend.dev";
  const avant = envois.length;
  assert.equal(nombre(await vingt(() => comptes.renvoyerConfirmation(nonConfirme)), "ok"), 1, "renvoi par minute");
  assert.equal(envois.length, avant + 1);
  for (let i = 0; i < 3; i++) {
    mock.timers.tick(61_000);
    assert.equal(await comptes.renvoyerConfirmation(nonConfirme), "ok");
  }
  mock.timers.tick(61_000);
  assert.equal(nombre(await vingt(() => comptes.renvoyerConfirmation(nonConfirme)), "ok"), 1, "5e envoi du jour");
  mock.timers.tick(61_000);
  assert.equal(nombre(await vingt(() => comptes.renvoyerConfirmation(nonConfirme)), "ok"), 0, "quota du jour atteint");

  // mot de passe oublié : par adresse, puis par IP
  mock.timers.tick(JOUR + MINUTE);
  const oubliAdresse = await vingt(() => comptes.demanderReinitialisation("oubli@resend.dev", autreIp()));
  assert.equal(nombre(oubliAdresse, "ok"), 1, "réinitialisation par adresse");
  const ipOubli = autreIp();
  const oubliIp = await vingt((i) => comptes.demanderReinitialisation(`oubli${i}@resend.dev`, ipOubli));
  assert.equal(nombre(oubliIp, "ok"), 3, "réinitialisation par IP");

  // connexion : 5 mots de passe vérifiés au plus, par adresse comme par IP
  mock.timers.tick(JOUR + MINUTE);
  const compte = "connexion@resend.dev";
  assert.equal(await inscription(compte, "Connexion", autreIp()), "ok");
  assert.ok(await comptes.confirmer(jetonDuDernierEnvoi()));
  const verification = mock.method(serveur.serveurAuth().api, "signInEmail");
  const essai = async (email: string, motDePasse: string, depuis: string) =>
    (await comptes.connecter(email, motDePasse, depuis)).etat;
  for (let i = 0; i < 8; i++) assert.equal(await essai(compte, "mot-de-passe-1", "198.51.100.200"), "ok", "un succès ne compte pas");
  verification.mock.resetCalls();
  const memeAdresse = await vingt(() => essai(compte, "faux-mot-de-passe", autreIp()));
  assert.equal(verification.mock.callCount(), 5, "5 mots de passe vérifiés au plus par adresse, même en rafale");
  assert.equal(nombre(memeAdresse, "refus"), 4);
  assert.equal(nombre(memeAdresse, "limite"), 16);
  const temoin = autreIp();
  for (let i = 0; i < 6; i++) assert.equal(await essai(compte, "mot-de-passe-1", temoin), "limite", "adresse bloquée");
  assert.equal(await essai("rien@resend.dev", "x", temoin), "refus", "les essais bloqués n'ont pas consommé le quota de l'IP");
  verification.mock.resetCalls();
  const ipConnexion = autreIp();
  const memeIp = await vingt((i) => essai(`personne${i}@resend.dev`, "faux-mot-de-passe", ipConnexion));
  assert.equal(verification.mock.callCount(), 5, "5 mots de passe vérifiés au plus par IP");
  assert.equal(nombre(memeIp, "limite"), 16);
  verification.mock.restore();
}

try {
  // horloge simulée pour tout le parcours : seule Date est remplacée
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await preparer();
  vecteursRfc6238();
  fenetreEtRejeu();
  modelesEchappes();
  await inscriptionEtConnexion();
  await sessionsGlissantes();
  await motDePasseOublie();
  await limites();
  await administration();
  await pseudoHtmlDeBoutEnBout();
  await suppression();
  await refusDivers();
  await rafales();
  console.log("  ok  - parcours complet en mode local");
} finally {
  mock.timers.reset();
  await closePoolAuth();
  await closePool();
}
