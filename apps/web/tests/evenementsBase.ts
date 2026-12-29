/**
 * Offres rattachées à un événement (EV-MARQUAGE, amendement 63) — essais contre un Postgres jetable (CI, job
 * integration) : marquage en base, éditions à dates simulées, compatibilité de l'API dans les deux sens, lecture du site.
 * Usage : DATABASE_URL=… tsx tests/evenementsBase.ts   (migrations appliquées)
 */
import { randomBytes } from "node:crypto";
import { creerBudget, creerClientIngestion, creerEffetsApi, empreinteJeton, traiterDepot } from "@fidwastafid/ingestion";
import { ACCUEILS } from "@fidwastafid/ingestion/lib/evenements.mjs";
import { marquerEvenements } from "@fidwastafid/ingestion/lib/evenementsBase.mjs";
import { closePool, getPool } from "@fidwastafid/db";
import { fermerPoolIngestion } from "../src/app/api/v1/_lib/ingestion/config.js";
import { attendreFile } from "../src/app/api/v1/_lib/ingestion/depots.js";
import { depotSchema } from "../src/app/api/v1/_lib/ingestion/schemas.js";
import { evenementsDuSite, vitrineEvenement } from "../src/app/api/v1/_lib/evenements.js";
import { fetchDealsAnnonces, fetchListeEvenement, resumeAnnonces } from "../src/app/api/v1/_lib/hubs.js";
import { etatEvenement, evenementParSlug } from "../src/lib/hubs.js";
import { demarrerServeur } from "./ingestionServeur.js";

let ok = 0;
let ko = 0;
function check(libelle: string, condition: boolean, detail?: unknown) {
  if (condition) ok++;
  else ko++;
  console.log(`${condition ? "  ok  -" : "FAIL  -"} ${libelle}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
}

if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) throw new Error("Base de test locale exigée (DATABASE_URL sur localhost)");
const CLE = randomBytes(32).toString("hex");
const JETON = randomBytes(32).toString("base64url");
process.env.INGESTION_ACTIVE = "on";
process.env.INGESTION_DATABASE_URL = process.env.DATABASE_URL;
process.env.INGESTION_CLE_SIGNATURE = CLE;

const pool = getPool();
const client = await pool.connect();
const un = async (sql: string, p: unknown[] = []) => (await client.query(sql, p)).rows[0];
const HIVER = "soldes-hiver";
const SLUGS = ["evt-a", "evt-b"];

async function vider() {
  await client.query("delete from evenement_editions where evenement = $1", [HIVER]);
  await client.query("delete from deals where enseigne_id in (select id from enseignes where slug = any($1) or slug = 'evt-guzelhome')", [SLUGS]);
  await client.query("delete from produits where enseigne_id in (select id from enseignes where slug = any($1) or slug = 'evt-guzelhome')", [SLUGS]);
}
await vider();
const enseignes = new Map<string, string>();
for (const s of SLUGS) enseignes.set(s, (await un("insert into enseignes (slug, nom) values ($1, $2) on conflict (slug) do update set nom = excluded.nom returning id::text", [s, `Enseigne ${s.slice(-1).toUpperCase()}`])).id);
await client.query("insert into enseignes (slug, nom) values ('evt-guzelhome', 'Evt Guzelhome') on conflict (slug) do nothing");

const lien = (s: string, i: number) => `https://${s}.test/products/p${i}`;
/** Produits suivis (prix de référence 100 le 21/12), offres publiées, puis prix du jour. */
async function semer(s: string, { produits = 40, offres = 12 } = {}) {
  const id = enseignes.get(s)!;
  await client.query(
    `with p as (insert into produits (enseigne_id, lien_canonique, titre) select $1, $2 || i, 'Produit ' || i from generate_series(0, $3::int - 1) i returning id)
     insert into releves_prix (produit_id, jour, prix, source_releve) select id, '2026-12-21', 100, 'scraping' from p`,
    [id, lien(s, 0).slice(0, -1), produits]
  );
  await client.query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, vu_le)
     select $4 || translate(lpad(i::text, 5, '0'), '0123456789', 'abcdefghij'), 'Offre numéro ' || i, $1, 'Maison', 'en_ligne', 50, 100, $2 || i, 'publie', now() from generate_series(0, $3::int - 1) i`,
    [id, lien(s, 0).slice(0, -1), offres, `${s.replace("-", "")}x`]
  );
}
const prixDuJour = (s: string, jour: string, baisses: number, n = 40) =>
  client.query(
    `insert into releves_prix (produit_id, jour, prix, source_releve)
     select id, $2::date, case when split_part(lien_canonique, '/p', 3)::int < $3 then 70 else 100 end, 'scraping'
       from produits where enseigne_id = $1 and split_part(lien_canonique, '/p', 3)::int < $4
     on conflict (produit_id, jour) do update set prix = excluded.prix`,
    [enseignes.get(s), jour, baisses, n]
  );
const champ = (s: string, { titre = "SOLDES", n = 40, lecture = "complete" } = {}) => ({
  version: 1, lecture,
  pages: n ? [{ titre, url: `https://${s}.test/collections/soldes`, publieLe: null, produits: Array.from({ length: n }, (_, i) => `${lien(s, i)}?variant=1`) }] : [],
  etiquettes: [],
});
let notes: Record<string, string> = {};
/** Un dépôt : la source technique « mobilia » (pages seules), l'enseigne d'essai. */
const marquer = async (s: string, jour: string, evenements: unknown) => {
  notes = {};
  await client.query("begin");
  try {
    const r = await marquerEvenements(client, { source: "mobilia", enseigneId: enseignes.get(s)!, evenements, jour, noter: (l: Record<string, string>) => Object.assign(notes, l) });
    await client.query("commit");
    return r;
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
};
const edition = () => un("select etat, debut::text, fin::text, motif_fermeture as motif, fin_fenetre::text from evenement_editions where evenement = $1 and edition = '2027'", [HIVER]);
const constat = (s: string, jour: string) => un("select * from evenement_constats where enseigne_id = $1 and jour = $2::date", [enseignes.get(s), jour]);
const rattaches = async () => Number((await un("select count(*) as n from deal_evenements where evenement = $1", [HIVER])).n);

try {
  console.log("\nmigration 0054 — RLS et droits");
  const tables = (await client.query("select relname, relrowsecurity as rls, has_table_privilege('anon', oid, 'select') or has_table_privilege('authenticated', oid, 'select') as public from pg_class where relname in ('deal_evenements', 'evenement_editions', 'evenement_constats')")).rows;
  check("trois tables, RLS activée, rien pour anon ni authenticated", tables.length === 3 && tables.every((t) => t.rls && !t.public), tables);

  console.log("\nmarquage — baisse des prix, référence, relevé suspect");
  await semer("evt-a");
  await semer("evt-b");
  check("avant le 26/12 : champ ignoré, aucune édition", (await marquer("evt-a", "2026-12-24", champ("evt-a", { titre: "Soldes 2027" }))).length === 0 && (await edition()) === undefined);
  await prixDuJour("evt-a", "2027-01-02", 0);
  await marquer("evt-a", "2027-01-02", champ("evt-a"));
  let c = await constat("evt-a", "2027-01-02");
  check("page permanente sans baisse : constatée, pas en soldes, rien de rattaché", !c.en_soldes && c.compares === 40 && c.offres === 0 && (await rattaches()) === 0, c);
  await prixDuJour("evt-a", "2027-01-03", 12);
  await marquer("evt-a", "2027-01-03", champ("evt-a"));
  c = await constat("evt-a", "2027-01-03");
  check("30 % (12 sur 40) : en soldes, cas 2 ; liens avec ?variant rapprochés du lien canonique", c.en_soldes && c.cas === 2 && c.en_baisse === 12, c);
  check("une seule enseigne en cas 2 : l'édition n'ouvre pas", (await edition()).etat === "surveillee" && !Object.keys(notes).some((k) => k.startsWith("edition-")));

  // Référence : le relevé du 22/12 est suspect (écarté, retour au 21/12), un relevé du 23/12 n'est jamais une référence.
  const pid = (i: number) => un("select id from produits where lien_canonique = $1", [lien("evt-b", i)]).then((r) => r.id);
  await client.query("insert into releves_prix (produit_id, jour, prix, source_releve, suspect) select id, '2026-12-22', 10, 'scraping', true from produits where enseigne_id = $1", [enseignes.get("evt-b")]);
  await client.query("insert into releves_prix (produit_id, jour, prix, source_releve) select id, '2026-12-23', 60, 'scraping' from produits where enseigne_id = $1", [enseignes.get("evt-b")]);
  await prixDuJour("evt-b", "2027-01-04", 12);
  await client.query("update releves_prix set suspect = true where produit_id = $1 and jour = '2027-01-04'", [await pid(39)]);
  await client.query("delete from releves_prix where produit_id = $1 and jour < '2026-12-23'", [await pid(38)]);
  await prixDuJour("evt-a", "2027-01-04", 12);
  await marquer("evt-a", "2027-01-04", champ("evt-a"));
  await marquer("evt-b", "2027-01-04", champ("evt-b"));
  c = await constat("evt-b", "2027-01-04");
  check("relevé suspect écarté (référence et jour), produit sans référence exclu : 38 comparés, 12 en baisse", c.compares === 38 && c.en_baisse === 12 && c.en_soldes, c);

  console.log("\nouverture — dates simulées");
  let e = await edition();
  check("deux enseignes en cas 2 : ouverte, début = première constatation (03/01)", e.etat === "ouverte" && e.debut === "2027-01-03" && e.fin === null, e);
  const message = notes[`edition-${HIVER}-2027`] ?? "";
  check("message Discord : enseignes, cas, nombres", ["OUVERTE", "Enseigne A", "Enseigne B", "cas 2", "12 offres", "12 prix en baisse sur 38 comparés"].every((t) => message.includes(t)), message);
  check("24 offres rattachées, avec preuve et dates", (await rattaches()) === 24 && (await un("select bool_and(signal = 'S1' and libelle = 'SOLDES' and page_source like 'https://evt-%' and premiere_constatation is not null) as ok from deal_evenements")).ok);
  await marquer("evt-b", "2027-01-04", champ("evt-b"));
  check("même dépôt rejoué : aucune ligne de plus, aucun second message", (await rattaches()) === 24 && !notes[`edition-${HIVER}-2027`]);
  await marquer("evt-b", "2027-01-04", champ("evt-b", { n: 0, lecture: "echec" }));
  check("lecture en échec après une lecture complète : le constat du jour est gardé", (await constat("evt-b", "2027-01-04")).en_soldes);

  console.log("\nlecture du site");
  const evenements = await evenementsDuSite();
  const etat = etatEvenement(evenementParSlug(HIVER, evenements)!, "2027-01-05");
  check("l'édition ouverte est vue par le site", etat.edition?.automatique?.annee === 2027 && etat.edition.fin === null, etat);
  const resume = await resumeAnnonces(HIVER, etat.edition);
  check("enseignes calculées", resume.nombre === 24 && resume.enseignes.map((x) => x.slug).sort().join() === SLUGS.join(), resume);
  const liste = (await fetchListeEvenement(HIVER, etat.edition, null))!;
  const bloc1 = new Set((await fetchDealsAnnonces(HIVER, etat.edition, 100)).map((d) => d.publicId));
  check("bloc 1 : rattachées seulement ; bloc 2 : jamais une rattachée", liste.data.length > 0 && liste.data.every((d) => bloc1.has(d.publicId)) && liste.complement.every((d) => !bloc1.has(d.publicId)) && bloc1.size === 24);
  check("vitrine (accueil, calendrier) : rattachées seulement", (await vitrineEvenement(HIVER, "2027-01-05", evenements)).nombre === 24);
  check("sans édition : aucune offre annoncée", (await fetchListeEvenement(HIVER, null, null))!.data.length === 0 && (await fetchDealsAnnonces(HIVER, null, 10)).length === 0);
  await client.query("update deals set statut = 'expire' where public_id = 'evtaxaaaaa'");
  await client.query("update deals set prix_promo = 99 where public_id = 'evtaxaaaab'");
  await client.query("update deals set vu_le = now() - interval '3 days' where public_id = 'evtaxaaaac'");
  check("un rattachement ne dispense de rien : expirée, remise insuffisante, non revue → absentes", (await resumeAnnonces(HIVER, etat.edition)).nombre === 21);
  await client.query("update deal_evenements set premiere_constatation = now() - interval '5 days', derniere_constatation = now() - interval '3 days'");
  check("rattachements non reconstatés depuis 48 h : l'édition n'est plus montrée", evenementParSlug(HIVER, await evenementsDuSite())!.editions.every((x) => !x.automatique));
  await client.query("delete from deals where public_id = 'evtaxaaaad'");
  check("deal supprimé : rattachement supprimé avec lui", (await rattaches()) === 23);

  console.log("\nfermeture — collecte manquée comprise");
  const jourN = (n: number) => new Date(Date.UTC(2027, 0, 4 + n)).toISOString().slice(0, 10);
  const vide = (s: string) => champ(s, { n: 0 });
  for (let n = 1; n <= 8; n++) {
    await marquer("evt-a", jourN(n), vide("evt-a"));
    if (n === 3) continue; // source B non collectée ce jour
    await marquer("evt-b", jourN(n), n === 5 ? champ("evt-b", { n: 0, lecture: "echec" }) : vide("evt-b"));
  }
  check("8 jours dont une collecte manquée et une lecture en échec : 6 jours comptés, toujours ouverte", (await edition()).etat === "ouverte", await edition());
  await marquer("evt-a", jourN(9), vide("evt-a"));
  check("avant le passage de la seconde enseigne : toujours ouverte", (await edition()).etat === "ouverte");
  await marquer("evt-b", jourN(9), vide("evt-b"));
  e = await edition();
  check("7e jour sans signal : fermée, date et motif", e.etat === "fermee" && e.motif === "sans_signal" && e.fin === jourN(9), e);
  check("message de fermeture", (notes[`edition-${HIVER}-2027`] ?? "").includes("FERMÉE"), notes);

  console.log("\nune seule enseigne en cas 1, puis fin de fenêtre");
  await vider();
  await semer("evt-a");
  await marquer("evt-a", "2027-02-20", champ("evt-a", { titre: "Soldes d'hiver 2027" }));
  e = await edition();
  check("cas 1 : une seule enseigne ouvre l'édition", e.etat === "ouverte" && e.debut === "2027-02-20", e);
  await marquer("evt-a", "2027-02-28", undefined);
  check("28/02 : encore ouverte", (await edition()).etat === "ouverte");
  await marquer("evt-a", "2027-03-01", undefined); // même sans champ (marquage coupé)
  e = await edition();
  check("01/03 : fermée à la fin de la fenêtre, même sans signal reçu", e.etat === "fermee" && e.fin === "2027-02-28" && e.motif === "fin_fenetre", e);

  console.log("\naccueil des enseignes (amendement 75) — suivi, marquage, alertes");
  const accueilDe = (libelles: { libelle: string; url?: string | null; n?: number }[], lecture = "complete") => ({
    version: 1, lecture: "complete", pages: [], etiquettes: [],
    accueil: { lecture, libelles: libelles.map((l) => ({ libelle: l.libelle, url: l.url ?? null, page: "https://gobebe.ma/", produits: Array.from({ length: l.n ?? 40 }, (_, i) => lien("evt-a", i)) })) },
  });
  const deposerAccueil = async (jour: string, evenements: unknown, source = "gobebe") => {
    notes = {};
    await client.query("begin");
    await marquerEvenements(client, { source, enseigneId: enseignes.get("evt-a")!, evenements, jour, noter: (l: Record<string, string>) => Object.assign(notes, l) });
    await client.query("commit");
    return notes[`edition-accueil-${source}`] ?? "";
  };
  const HIVERNAL = [{ libelle: "SOLDE D'HIVER" }];
  await vider();
  await semer("evt-a");
  let refuse = false;
  await marquerEvenements(client, { source: "gobebe", enseigneId: enseignes.get("evt-a")!, evenements: { version: 1, lecture: "complete", pages: [], etiquettes: [] }, jour: "2027-01-02", noter: () => {} }).catch(() => (refuse = true));
  check("source hors des cinq, sans accueil : toujours refusée", refuse);
  let alerte = await deposerAccueil("2027-01-02", accueilDe(HIVERNAL));
  check("premier jour : alerte mot pour mot, « à confirmer », rien de marqué", alerte === "🏷️ Soldes repérées : Enseigne A, « SOLDE D'HIVER ». Marquées sur la page des soldes : à confirmer. https://gobebe.ma/" && (await rattaches()) === 0 && (await edition()).etat === "surveillee", alerte);
  check("pas de ligne quotidienne au résumé", !("evenement-gobebe" in notes), notes);
  const suivi = async (jour: string) => (await constat("evt-a", jour)).detail.find((x: { signal: string }) => x.signal === "accueil");
  check("gardé : libellé, lien, nature, première et dernière date", (({ libelle, url, nature, premier, dernier }) => JSON.stringify([libelle, url, nature, premier, dernier]))((await suivi("2027-01-02")).libelles[0]) === JSON.stringify(["SOLDE D'HIVER", null, "saison", "2027-01-02", "2027-01-02"]));
  check("lendemain, prix inchangés : ni alerte, ni marquage", (await deposerAccueil("2027-01-03", accueilDe(HIVERNAL))) === "" && (await rattaches()) === 0);
  await prixDuJour("evt-a", "2027-01-04", 12);
  await deposerAccueil("2027-01-04", accueilDe(HIVERNAL));
  c = await constat("evt-a", "2027-01-04");
  check("30 % de baisse : en soldes, cas 2 (une seule enseigne n'ouvre pas)", c.en_soldes && c.cas === 2 && (await edition()).etat === "surveillee", c);
  // Le même jour, les autres sources, jamais lues, sont citées « non lu » : seules les lignes de soldes comptent ici.
  alerte = await deposerAccueil("2027-01-05", accueilDe([], "echec"));
  c = await constat("evt-a", "2027-01-05");
  check("accueil en échec : ni fin annoncée, ni lecture complète", !alerte.includes("🏷️ Soldes") && !alerte.includes("Enseigne A") && !c.lecture_complete, [alerte, c]);
  check("disparition : « Soldes terminées », une fois", (await deposerAccueil("2027-01-06", accueilDe([]))) === "🏷️ Soldes terminées : Enseigne A." && (await deposerAccueil("2027-01-07", accueilDe([]))) === "");

  await vider();
  await semer("evt-a");
  await deposerAccueil("2027-01-02", accueilDe([]));
  alerte = await deposerAccueil("2027-01-03", accueilDe([{ libelle: "Soldes d'hiver", url: "https://gobebe.ma/soldes/" }]));
  e = await edition();
  check("libellé apparu pendant la fenêtre : 12 offres, cas 1, édition ouverte, alerte « oui » avec son lien", (await rattaches()) === 12 && e.etat === "ouverte" && alerte === "🏷️ Soldes repérées : Enseigne A, « Soldes d'hiver ». Marquées sur la page des soldes : oui. https://gobebe.ma/soldes/", [alerte, e]);
  check("rejoué le même jour : ni alerte ni ligne de plus", (await deposerAccueil("2027-01-03", accueilDe([{ libelle: "Soldes d'hiver" }]))) === "" && (await rattaches()) === 12);
  await vider();
  await semer("evt-a");
  await deposerAccueil("2027-01-02", accueilDe([]));
  alerte = await deposerAccueil("2027-01-03", accueilDe([{ libelle: "Super soldes" }]));
  check("générique apparu, sans baisse : « non », rien de marqué", alerte.includes("Marquées sur la page des soldes : non.") && (await rattaches()) === 0, alerte);

  // Sources jamais déposées, ou dont la collecte ne passe plus : citées une fois, au passage d'une autre.
  const muettes: string[] = [];
  for (const j of ["04", "05", "06", "07", "08"]) {
    const t = await deposerAccueil(`2027-01-${j}`, accueilDe([]));
    muettes.push(...t.split("\n").filter((l) => l.startsWith("🏷️ Accueil non lu")).map((l) => `${j} ${l}`));
  }
  const connues = Number((await un("select count(*) as n from enseignes where slug = any($1)", [Object.entries(ACCUEILS).filter(([s, a]) => a.url && s !== "gobebe").map(([s]) => s)])).n);
  check("accueil non lu 3 jours de suite : chaque source citée une seule fois, le lendemain du 3e jour", muettes.length === connues && new Set(muettes).size === connues && muettes.every((l) => l.startsWith("05 ")), [connues, muettes.length, muettes[0]]);
  await vider();
  await semer("evt-a");
  await marquer("evt-a", "2027-01-02", champ("evt-a"));
  const sansAccueil = await constat("evt-a", "2027-01-02");
  await vider();
  await semer("evt-a");
  await marquer("evt-a", "2027-01-02", { ...champ("evt-a"), accueil: { lecture: "echec", motif: "HTTP 403", libelles: [] } });
  const enEchec = await constat("evt-a", "2027-01-02");
  check("une des cinq sources, accueil refusé : même constat qu'avant ce lot", ["en_soldes", "cas", "offres", "compares", "en_baisse", "lecture_complete"].every((k) => sansAccueil[k] === enEchec[k]), [sansAccueil, enEchec]);

  console.log("\ntraitement complet d'un dépôt : publication inchangée, échec du marquage sans effet");
  await vider();
  const archive = Array.from({ length: 12 }, (_, i) => ({ titre: `Canapé d'essai numéro ${i}`, prix_promo: 500 + i, prix_normal: 1000 + i, categorie: "Maison", photo_url: null, lien: `https://guzelhome.ma/products/evt-${i}`, enseigne: "Evt Guzelhome", date_fin: null, disponible: true }));
  const trace = { lus: 12, plafondAtteint: false, interrompu: false, enseigne: "Evt Guzelhome", releves: archive.map((d) => ({ titre: d.titre, prix: d.prix_promo, prixNormal: d.prix_normal, lien: d.lien, principal: true, disponible: true })) };
  const signaux = { version: 1, lecture: "complete", pages: [{ titre: "Soldes 2027", url: "https://guzelhome.ma/collections/s", publieLe: null, produits: archive.map((d) => d.lien) }], etiquettes: [] };
  const deposer = async (evenements: unknown) => {
    const lignes: Record<string, string> = {};
    await client.query("begin");
    const r = await traiterDepot(client, {
      source: "guzelhome", runId: 920_000_001, archive, trace: { ...trace, ...(evenements === undefined ? {} : { evenements }) },
      budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, compteurs: null }), effets: creerEffetsApi({ imagesActives: false }),
      purgerEcartes: false, uneSeuleLigneParRunEtSource: true, erreursBloquantes: true, jourEvenements: "2027-01-05",
      noter: (l) => Object.assign(lignes, l), journal: () => {},
    });
    const deals = (await client.query("select titre, statut, prix_promo, lien from deals where lien like 'https://guzelhome.ma/products/evt-%' order by titre")).rows;
    const marques = await rattaches();
    const ouverte = (await edition())?.etat;
    await client.query("rollback");
    return { bilan: r.bilan, deals, lignes, marques, ouverte };
  };
  const sans = await deposer(undefined);
  const avec = await deposer(signaux);
  const casse = await deposer({ version: 1, lecture: "complete", pages: "x", etiquettes: [] });
  check("avec signaux : 12 offres rattachées, édition ouverte", avec.marques === 12 && avec.ouverte === "ouverte", avec.lignes);
  check("deals et bilan identiques avec et sans marquage (statuts compris)", sans.deals.length === 12 && JSON.stringify([sans.deals, sans.bilan]) === JSON.stringify([avec.deals, avec.bilan]));
  check("champ invalide : dépôt traité à l'identique, avertissement au résumé, rien de marqué", JSON.stringify([sans.deals, sans.bilan]) === JSON.stringify([casse.deals, casse.bilan]) && (casse.lignes["evenement-guzelhome"] ?? "").startsWith("⚠️") && casse.marques === 0, casse.lignes);

  console.log("\nAPI — compatibilité dans les deux sens");
  await client.query("delete from ingestion_nonces; delete from ingestion_depots where run between 920000000 and 920000010; delete from ingestion_jetons where nom = 'essai-evt'");
  await client.query("insert into ingestion_jetons (nom, empreinte) values ('essai-evt', $1)", [empreinteJeton(JETON)]);
  const { serveur, base } = await demarrerServeur();
  const http = creerClientIngestion({ base: new URL(base).origin, jeton: JETON, cle: CLE });
  const envoyer = async (run: number, evenements?: unknown) => {
    const chemin = new URL(base).pathname;
    const r = await http.appeler("POST", `${chemin}/runs/${run}/depots`, { source: "guzelhome", archive, trace: { ...trace, ...(evenements === undefined ? {} : { evenements }) }, images_actives: false });
    await attendreFile();
    return { status: r.status, depot: (await http.appeler("GET", `${chemin}/depots/${r.json?.id}`)).json };
  };
  const ancien = await envoyer(920_000_002);
  check("ancien pipeline (sans champ) et nouveau site : accepté, traité", ancien.status === 202 && ancien.depot?.etat === "termine" && ancien.depot?.bilan?.inseres === 12, ancien);
  const nouveau = await envoyer(920_000_003, signaux);
  check("nouveau pipeline et nouveau site : accepté, traité", nouveau.status === 202 && nouveau.depot?.etat === "termine", nouveau);
  const faux = await envoyer(920_000_004, "n'importe quoi");
  check("champ illisible : jamais un refus du dépôt", faux.status === 202 && faux.depot?.etat === "termine", faux);
  await new Promise((r) => serveur.close(r));
  // Site d'avant ce lot : même schéma sans le champ. Un champ de plus y est retiré, jamais refusé.
  const ancienSchema = depotSchema.extend({ trace: depotSchema.shape.trace.omit({ evenements: true }) });
  const lu = ancienSchema.safeParse({ source: "guzelhome", archive, trace: { ...trace, evenements: signaux }, images_actives: false });
  check("nouveau pipeline et ancien site : champ ignoré, dépôt accepté", lu.success && !("evenements" in lu.data.trace));
} finally {
  await client.query("rollback").catch(() => {});
  await vider();
  await client.query("delete from pipeline_runs where run_id between 920000000 and 920000010");
  await client.query("delete from ingestion_nonces; delete from ingestion_depots where run between 920000000 and 920000010; delete from ingestion_jetons where nom = 'essai-evt'");
  client.release();
  await fermerPoolIngestion();
  await closePool();
}

console.log(`\n${ok} passés, ${ko} échoués`);
if (ko) process.exit(1);
