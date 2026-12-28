// ============================================================
// FIDWASTAFID — SCW-2 : quelques pages publiques de Marjane et de Duga, lues depuis Paris. JAMAIS FUSIONNÉ.
//
// GitHub garde les clés, applique robots.txt, signe chaque demande et lit le bucket. La tâche à Paris ne reçoit que des
// en-têtes signés (300 s) et une adresse de dépôt par fichier. 20 demandes au plus par site, 5 s au moins entre deux.
// Premier 401, 403, 429, défi, 5xx ou erreur réseau : plus rien, vers aucun site (SCW-4). Redirection : jamais suivie par la tâche.
// Usage (GitHub seulement) : tsx scripts/audit/scw-2/etude.mjs <etape>|nettoyer   (étapes : etapes/<etape>.json)
// ============================================================
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { arretCollecte } from "../../../apps/pipeline/robots.mjs";
import { analyserCrawlDelay, USER_AGENT } from "../../../packages/robot/client.mjs";
import { creerSignataire, DUREE_MAX_S } from "../../../packages/robot/webBotAuth.mjs";
import { creer, creerApi, horsHoraire, lancerTache, masquer, NEUTRES, releve, supprimer, taches } from "../scw-1/essai.mjs";
import { ouvrirBucket } from "./bucket.mjs";
import { ouvrirChiffre } from "./chiffre.mjs";

const robotsParser = createRequire(new URL("../../../packages/robot/package.json", import.meta.url))("robots-parser");
export const PROGRAMME = readFileSync(new URL("./programme.cjs", import.meta.url), "utf8");
export const ORIGINES = { fidwastafid: "https://fidwastafid.com", marjane: "https://www.marjane.ma", marjanemall: "https://www.marjanemall.ma", duga: "https://duga.ma" };
export const MAX_PAR_SITE = 20;
export const MAX_PROPRE = { marjanemall: 15 }; // MALL-1, toutes étapes comprises
export const DELAI_MIN_S = 5;
const PAR_LANCEMENT = 3; // 3 lectures de 25 s au plus et leurs pauses tiennent dans les 2 minutes de la tâche
const PREFIXE = "scw-2/";
const INTERDITES = /\/(?:cart|panier|checkout|commande|order|my-account|mon-compte|account|login|connexion|wp-admin|wp-login)(?:[/?.]|$)/i;
const ACCEPT = { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "fr-FR,fr;q=0.9" };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Affichage sans secret, signature, identifiant ni adresse signée. */
export const net = (t) => masquer(String(t ?? "").replace(/https?:\/\/\S*X-Amz-\S*/gi, "[adresse signée]").replace(/\bSCW[A-Z0-9]{17}\b/g, "[clé]"));

/** Pages déjà gardées par les étapes précédentes, dans l'ordre : elles comptent dans les 20 demandes. */
export function pagesGardees(dossier) {
  if (!existsSync(dossier)) return [];
  return readdirSync(dossier, { recursive: true }).map(String).filter((f) => /meta-[^/\\]+\.json$/.test(f)).sort()
    .map((f) => ({ ...JSON.parse(readFileSync(join(dossier, f), "utf8")), fichier: join(dossier, f) }));
}
/** Corps gardé en clair : un vrai robots.txt seulement. Toute autre page est chiffrée, donc null ici. */
const corpsDe = (p) => {
  const f = p.fichier.replace(/meta-([^/\\]+)\.json$/, "corps-$1.txt");
  return existsSync(f) ? readFileSync(f, "utf8") : null;
};
const vraiRobots = (fiche, corps) => fiche.statut === 200 && new URL(fiche.url).pathname === "/robots.txt" && !/<(?:html|head|body|script|!doctype)/i.test(corps) && /^[ \t\uFEFF]*user-agent[ \t]*:/im.test(corps);
const refusee = (p) => Boolean(p.erreur) || [401, 403, 429].includes(p.statut) || p.statut >= 500 || /challenge/i.test(p.entetes?.["cf-mitigated"] ?? "");

/** robots.txt : { permis(url), delaiS }. 404 et 410 : site ouvert, comme le client commun. */
export function reglesDe(origine, page, corps) {
  const texte = page.statut === 200 ? corps : [404, 410].includes(page.statut) ? "" : null;
  if (texte === null) return null;
  const r = robotsParser(`${origine}/robots.txt`, texte);
  return { permis: (u) => r.isAllowed(u, USER_AGENT) === true || r.isAllowed(u, USER_AGENT) === undefined, delaiS: Math.max(DELAI_MIN_S, analyserCrawlDelay(texte) ?? 0) };
}

export async function etude({
  etape, api, bucket, projet, cleRobot, dossier, avant, origines = ORIGINES, arret = arretCollecte, maintenant = () => Date.now(), dormir = pause,
  horaire = horsHoraire, prefixe = `${PREFIXE}${Date.now()}/`, reglages = {}, signataire = creerSignataire(cleRobot, { duree: DUREE_MAX_S, maintenant }),
  clePublique = readFileSync(new URL("./cle-publique.pem", import.meta.url), "utf8"),
}) {
  mkdirSync(dossier, { recursive: true });
  const chiffre = ouvrirChiffre(clePublique);
  writeFileSync(join(dossier, "cle-du-run.txt"), chiffre.enveloppe);
  const bilan = { sites: {}, lancements: [], refus: null, arret: null, tacheSupprimee: null, bucketVide: null };
  const connues = pagesGardees(avant);
  let n = 0;

  /** Un lancement : quelques demandes d'un même site. Rend les fiches déposées, gardées sur disque. */
  const lancer = async (tache, nom, urls, delaiS) => {
    const expire = Math.floor(maintenant() / 1000) + DUREE_MAX_S;
    const cles = urls.map(() => `${prefixe}${String(++n).padStart(3, "0")}.json`);
    const demandes = urls.map((url, i) => ({ url, entetes: { "User-Agent": USER_AGENT, ...ACCEPT, ...signataire.entetes(url) }, depot: bucket.depot(cles[i], DUREE_MAX_S) }));
    const variables = { DEMANDES: JSON.stringify(demandes), EXPIRE: String(expire), DELAI_MS: String(delaiS * 1000), ...reglages };
    const { run, lance, bloquee } = await lancerTache({ api, tache, variables, maintenant, dormir, maxMs: (DUREE_MAX_S + 130) * 1000 });
    const pages = [];
    for (const cle of cles) {
      const brut = await bucket.lire(cle);
      if (brut === null) continue;
      await bucket.effacer(cle);
      const { corps, ...fiche } = JSON.parse(brut);
      const id = `${maintenant()}-${cle.slice(-8, -5)}-${nom}`;
      const page = { site: nom, ...fiche, fichier: join(dossier, `meta-${id}.json`) };
      writeFileSync(page.fichier, JSON.stringify({ site: nom, ...fiche }, null, 1));
      const clair = Buffer.from(corps ?? "", "base64");
      if (vraiRobots(fiche, clair.toString("utf8"))) writeFileSync(join(dossier, `corps-${id}.txt`), clair);
      else writeFileSync(join(dossier, `corps-${id}.enc`), chiffre.chiffrer(clair));
      pages.push(page);
      console.log(JSON.stringify({ site: nom, url: page.url, statut: page.statut ?? null, erreur: page.erreur, octets: page.octets, coupe: page.coupe || undefined, vers: page.entetes?.location }));
    }
    const r = { site: nom, demandees: urls.length, lues: pages.length, ...releve(run, lance) };
    // L'API n'écrit pas exit_code quand il vaut 0 : l'état « succeeded » fait foi (constaté au run 51864843917).
    const code = run.exit_code ?? (run.state === "succeeded" ? 0 : null);
    r.code = code;
    bilan.lancements.push(r);
    console.log(JSON.stringify(r));
    if (bloquee || ![0, 40, 60].includes(code)) throw new Error(`lancement en échec : ${bloquee ?? ""} état ${r.etat}, raison ${r.raison}, message ${r.message}, code ${r.code}`);
    if (code === 0 && pages.length !== urls.length) throw new Error("fichier attendu absent du bucket");
    return pages;
  };

  try {
    const motif = arret();
    if (motif) throw new Error(motif);
    await bucket.controler(`${prefixe}controle.txt`);
    console.log("bucket : écriture, lecture et suppression réussies ; lecture publique refusée");
    if ((await taches(api, projet)).length) throw new Error("une tâche du même nom existe déjà");
    const tache = await creer(api, projet, { ...NEUTRES[0], startup_command: ["node"], args: ["-e", PROGRAMME] });
    for (const [nom, chemins] of Object.entries(etape.sites)) {
      if (bilan.refus) break; // SCW-4 : premier refus, plus rien vers aucun site
      const origine = origines[nom];
      if (!origine) throw new Error(`site non prévu : ${nom}`);
      const s = (bilan.sites[nom] = { faites: 0, avant: connues.filter((p) => p.site === nom).length, ecartees: [], arret: null });
      if (connues.some((p) => p.site === nom && refusee(p))) {
        s.arret = "site déjà arrêté à une étape précédente";
        continue;
      }
      const max = MAX_PROPRE[nom] ?? MAX_PAR_SITE;
      const reste = () => max - s.avant - s.faites;
      const faire = async (urls, delaiS) => {
        if (horaire(new Date(maintenant()))) throw new Error("hors des heures permises");
        if (s.faites) await dormir(delaiS * 1000);
        const pages = await lancer(tache, nom, urls, delaiS);
        s.faites += pages.length;
        const refus = pages.find(refusee);
        if (refus) s.arret = bilan.refus = `${refus.statut ?? refus.erreur} sur ${refus.url}`;
        return pages;
      };
      const urlRobots = `${origine}/robots.txt`;
      let robots = connues.findLast((p) => p.site === nom && p.url === urlRobots);
      if (!robots) [robots] = await faire([urlRobots], DELAI_MIN_S);
      const regles = robots && !s.arret ? reglesDe(origine, robots, corpsDe(robots)) : null;
      if (!regles) {
        s.arret ??= `robots.txt non lisible (${robots?.statut ?? robots?.erreur})`;
        continue;
      }
      s.delaiS = regles.delaiS;
      const vues = new Set(connues.filter((p) => p.site === nom).map((p) => p.url));
      const file = chemins.map((c) => new URL(c, origine).href);
      const suivies = new Map();
      const taille = Math.max(1, Math.min(PAR_LANCEMENT, Math.floor(100 / (regles.delaiS + 25))));
      while (file.length && !s.arret) {
        const lot = [];
        while (file.length && lot.length < Math.min(taille, reste())) {
          const url = file.shift();
          if (vues.has(url)) continue;
          vues.add(url);
          const motifEcart = new URL(url).origin !== origine ? "autre hôte" : INTERDITES.test(url) ? "page privée" : regles.permis(url) ? null : "interdite par robots.txt";
          if (motifEcart) s.ecartees.push({ url, motif: motifEcart });
          else lot.push(url);
        }
        if (!lot.length) {
          if (file.length) s.arret = `${max} demandes atteintes`;
          break;
        }
        for (const p of await faire(lot, regles.delaiS)) {
          if (![301, 302, 303, 307, 308].includes(p.statut) || !p.entetes.location) continue;
          const rang = (suivies.get(p.url) ?? 0) + 1;
          const vers = new URL(p.entetes.location, p.url).href;
          if (rang > 2) continue;
          if (nom === "marjane" && !/\.xml$/.test(new URL(vers).pathname)) {
            s.ecartees.push({ url: vers, motif: "SCW-4 : ni accueil ni rayon" });
            continue;
          }
          suivies.set(vers, rang);
          file.unshift(vers); // contrôlée comme les autres : même hôte, robots.txt, budget
        }
      }
    }
  } catch (err) {
    bilan.arret = net(err.message);
  } finally {
    bilan.tacheSupprimee = await supprimer({ api, projet, dormir });
    bilan.bucketVide = await bucket.vider(prefixe).catch((e) => (console.error(net(e.message)), false));
  }
  writeFileSync(join(dossier, "bilan.json"), JSON.stringify(bilan, null, 1));
  return bilan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SCW_ACCESS_KEY: acces, SCW_SECRET_KEY: secret, SCW_DEFAULT_PROJECT_ID: projet, WEB_BOT_AUTH_PRIVATE_KEY: cleRobot, ETUDE_DOSSIER: dossier, ETUDE_AVANT: avant } = process.env;
  if (!acces || !secret || !projet) throw new Error("secrets Scaleway absents");
  const api = creerApi({ cle: secret });
  const bucket = ouvrirBucket({ acces, secret });
  if (process.argv[2] === "nettoyer") {
    const tache = await supprimer({ api, projet, dormir: pause });
    const vide = await bucket.vider(PREFIXE).catch((e) => (console.error(net(e.message)), false));
    console.log(`tâche supprimée : ${tache ? "oui" : "NON"} ; fichiers du bucket supprimés : ${vide ? "oui" : "NON"}`);
    process.exit(tache && vide ? 0 : 1);
  }
  if (!/^[\w-]+$/.test(process.argv[2] ?? "")) throw new Error("étape attendue");
  const etape = JSON.parse(readFileSync(new URL(`./etapes/${process.argv[2]}.json`, import.meta.url), "utf8"));
  const b = await etude({ etape, api, bucket, projet, cleRobot, dossier, avant });
  console.log(JSON.stringify({ sites: b.sites, refus: b.refus, arret: b.arret, tacheSupprimee: b.tacheSupprimee, bucketVide: b.bucketVide }, null, 1));
  process.exit(b.arret || !b.tacheSupprimee || !b.bucketVide ? 1 : 0);
}
