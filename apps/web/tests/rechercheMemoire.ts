/**
 * RECH-1b — recherche en mémoire : même résultat que le SQL de RECH-1,
 * fraîcheur du corpus, relecture unique, retrait immédiat, limite.
 */
import { closePool, query } from "@fidwastafid/db";
import { CATEGORIES, generatePublicId } from "@fidwastafid/schemas";
import { GET as getListe } from "../src/app/api/v1/deals/route.js";
import { GET as getCompte } from "../src/app/api/v1/deals/compte/route.js";
import { ANNEXE_EQUIVALENTS } from "../src/lib/recherche/equivalents.js";
import { indexParDefaut, lireEquivalents } from "../src/lib/recherche/equivalentsIndex.js";
import {
  corpusCourant,
  etatCorpus,
  oublierCorpus,
  perimerCorpus,
  reglerDureeCorpus,
  reglerLimiteCorpus,
  reglerLotCorpus,
} from "../src/lib/recherche/corpus.js";
import { resoudreRecherche } from "../src/lib/recherche/resolution.js";
import { conditionRecherche, JOINTURE_RECHERCHE } from "../src/lib/recherche/sql.js";
import type { Niveau } from "../src/lib/recherche/plan.js";

let fail = 0;
let ok = 0;
function check(label: string, condition: boolean): void {
  if (condition) ok++;
  else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

const PUBLIC_IDS: string[] = [];
const ENS = [
  ["rech3-a", "Magasin Alpha"],
  ["rech3-monjouet", "Monjouet.ma"],
  ["rech3-mon-jouet", "Mon Jouet"],
] as const;

async function inserer(titre: string, ens: string, categorie: string, statut = "publie"): Promise<string> {
  const pid = generatePublicId();
  PUBLIC_IDS.push(pid);
  await query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
     values ($1, $2, (select id from enseignes where slug = $3), $4, 'physique', 10, $5, 0)`,
    [pid, titre, ens, categorie, statut]
  );
  return pid;
}

async function resultat(q: string, extra = ""): Promise<{ ids: string[]; total: number }> {
  const p = new URLSearchParams({ q, limit: "50" });
  const r = await getListe(new Request(`http://localhost/api/v1/deals?${p.toString()}${extra}`));
  const liste = ((await r.json()) as { data: { publicId: string }[] }).data.map((d) => d.publicId);
  const c = await getCompte(new Request(`http://localhost/api/v1/deals/compte?${new URLSearchParams({ q }).toString()}${extra}`));
  return { ids: liste, total: ((await c.json()) as { total: number }).total };
}

async function sqlIds(q: string, niveau: Niveau): Promise<string[]> {
  // Statut « expire » : le niveau est imposé, les plans sont comparés en SQL (le chemin de RECH-1).
  const r = await resoudreRecherche(q, niveau, "expire");
  if (!r) return [];
  const values: unknown[] = [];
  const cond = conditionRecherche(r, (v) => {
    values.push(v);
    return `$${values.length}`;
  });
  const lignes = await query<{ id: string }>(
    `select d.id::text as id from deals d left join enseignes e on e.id = d.enseigne_id ${JOINTURE_RECHERCHE}
     where d.statut = 'publie' and d.supprime_le is null and ${cond} order by d.id`,
    values
  );
  return lignes.map((l) => l.id);
}

async function main(): Promise<void> {
  reglerDureeCorpus(60_000);
  oublierCorpus();
  for (const [slug, nom] of ENS) {
    await query("insert into enseignes (slug, nom) values ($1, $2) on conflict (slug) do nothing", [slug, nom]);
  }

  try {
    // ---- corpus de comparaison : deux titres par groupe de la liste ------------
    const groupes = lireEquivalents(ANNEXE_EQUIVALENTS);
    let i = 0;
    for (const g of groupes) {
      await inserer(`${g.titres[0]} ${g.nom} premium`, ENS[i % ENS.length]![0], CATEGORIES[i % CATEGORIES.length]!);
      await inserer(`Promo ${g.titres[g.titres.length - 1]} 2026`, ENS[(i + 1) % ENS.length]![0], CATEGORIES[(i + 3) % CATEGORIES.length]!);
      i++;
    }
    console.log(`${PUBLIC_IDS.length} offres d'essai`);

    // ---- 1. mémoire = SQL, pour TOUS les mots déclencheurs, niveaux a et b ------
    const cles = [...indexParDefaut().cles.keys()];
    let ecarts = 0;
    let comparaisons = 0;
    for (const niveau of ["a", "b"] as const) {
      for (const cle of cles) {
        const memoire = await resoudreRecherche(cle, niveau);
        const idsM = [...(memoire?.ids ?? [])].sort();
        const idsS = (await sqlIds(cle, niveau)).sort();
        comparaisons++;
        if (idsM.join() !== idsS.join()) {
          ecarts++;
          if (ecarts <= 5) console.log(`    écart (${niveau}) « ${cle} » : mémoire ${idsM.length} / SQL ${idsS.length}`);
        }
      }
    }
    check(`mémoire = SQL pour ${cles.length} mots déclencheurs aux niveaux a et b (${comparaisons} comparaisons, ${ecarts} écarts)`, ecarts === 0);

    // ---- 1b. lecture par lots : aucune offre perdue ni lue deux fois ------------
    // (défaut trouvé à 20 000 offres : un ORDER BY sur la colonne de sortie, texte, sautait des offres)
    reglerLotCorpus(7);
    oublierCorpus();
    await corpusCourant();
    const attendues = Number((await query<{ n: string }>("select count(*) as n from deals where statut = 'publie' and supprime_le is null"))[0]!.n);
    check(`lots de 7 : le corpus contient les ${attendues} offres publiées (${etatCorpus().offres})`, etatCorpus().offres === attendues);
    const c7 = await corpusCourant();
    check("lots de 7 : identifiants dans l'ordre croissant, sans doublon", c7.ids.every((x, k) => k === 0 || BigInt(x) > BigInt(c7.ids[k - 1] as string)));
    reglerLotCorpus(1_000);
    oublierCorpus();

    // ---- 2. nouvelle offre trouvée après la relecture ---------------------------
    await corpusCourant(); // corpus chargé AVANT l'insertion
    const nouvelle = await inserer("Zorglub quantique unique", ENS[0][0], "Autre");
    check("avant la relecture, la nouvelle offre n'est pas encore dans le corpus", !(await resultat("zorglub")).ids.includes(nouvelle));
    perimerCorpus();
    const apres = await resultat("zorglub");
    check("après la relecture, la nouvelle offre est trouvée, total = liste", apres.ids.includes(nouvelle) && apres.total === apres.ids.length);

    // ---- 3. offre retirée : absente immédiatement ------------------------------
    await query("update deals set statut = 'expire' where public_id = $1", [nouvelle]);
    const retiree = await resultat("zorglub");
    check("offre expirée : absente tout de suite, sans relecture", !retiree.ids.includes(nouvelle) && retiree.total === 0);
    const suppr = await inserer("Quetzalcoatl serpent", ENS[0][0], "Autre");
    perimerCorpus();
    check("offre publiée avant retrait : trouvée", (await resultat("quetzalcoatl")).ids.includes(suppr));
    await query("update deals set supprime_le = now() where public_id = $1", [suppr]);
    const supprimee = await resultat("quetzalcoatl");
    check("offre supprimée : absente tout de suite, sans relecture", !supprimee.ids.includes(suppr) && supprimee.total === 0);

    // ---- 4. titre modifié pris en compte ---------------------------------------
    const modif = await inserer("Brontosaure ancien modèle", ENS[0][0], "Autre");
    perimerCorpus();
    check("ancien titre trouvé", (await resultat("brontosaure")).ids.includes(modif));
    await query("update deals set titre = 'Diplodocus nouveau modèle' where public_id = $1", [modif]);
    perimerCorpus();
    check("nouveau titre trouvé après la relecture", (await resultat("diplodocus")).ids.includes(modif));
    check("ancien titre n'est plus trouvé", !(await resultat("brontosaure")).ids.includes(modif));

    // ---- 5. 20 recherches simultanées sur un corpus périmé = une relecture -------
    perimerCorpus();
    const avant = etatCorpus().relectures;
    const reponses = await Promise.all(Array.from({ length: 20 }, () => getCompte(new Request("http://localhost/api/v1/deals/compte?q=tv"))));
    check("20 recherches simultanées : toutes répondent", reponses.every((r) => r.status === 200));
    check(`20 recherches simultanées sur un corpus périmé = une seule relecture (${etatCorpus().relectures - avant})`, etatCorpus().relectures - avant === 1);
    const encore = etatCorpus().relectures;
    await resultat("tv");
    check("corpus récent : aucune relecture de plus", etatCorpus().relectures === encore);

    // ---- 6. statut « expire » avec q : comparaison SQL, niveau choisi sur le corpus ---
    const exp = await inserer("Xylophone expiré", ENS[0][0], "Autre", "expire");
    perimerCorpus();
    const pubExp = await resultat("xylophone", "&statut=expire");
    check("statut=expire : l'offre expirée est trouvée (chemin SQL)", pubExp.ids.includes(exp) && pubExp.total === pubExp.ids.length);
    check("statut=publie : l'offre expirée n'est pas trouvée", !(await resultat("xylophone")).ids.includes(exp));

    // ---- 6 bis. limite par adresse, seulement pour la recherche dans les offres expirées ---
    {
      const demander = async (route: "liste" | "compte", ip: string, suffixe: string): Promise<number> => {
        const url = `http://localhost/api/v1/deals${route === "compte" ? "/compte" : ""}?${suffixe}`;
        const requete = new Request(url, { headers: { "x-forwarded-for": ip } });
        return (await (route === "compte" ? getCompte(requete) : getListe(requete))).status;
      };
      await query("delete from rate_limits where cle like 'recherche_expirees:ip:198.51.100.%'");
      const suite: number[] = [];
      for (let k = 0; k < 20; k++) suite.push(await demander(k % 2 === 0 ? "liste" : "compte", "198.51.100.1", "q=xylophone&statut=expire"));
      check("20 recherches d'offres expirées en une minute (liste et total confondus) : acceptées", suite.every((s) => s === 200));
      check("la 21e est refusée (429), sur la liste comme sur le total", (await demander("liste", "198.51.100.1", "q=xylophone&statut=expire")) === 429 && (await demander("compte", "198.51.100.1", "q=xylophone&statut=expire")) === 429);
      check("une autre adresse n'est pas touchée", (await demander("liste", "198.51.100.2", "q=xylophone&statut=expire")) === 200);
      check("la même adresse garde la recherche du site et la liste des offres expirées sans recherche", (await demander("liste", "198.51.100.1", "q=xylophone")) === 200 && (await demander("compte", "198.51.100.1", "q=tv")) === 200 && (await demander("liste", "198.51.100.1", "statut=expire")) === 200);
      const comptes = await query<{ cle: string }>("select cle from rate_limits where cle like 'recherche_expirees:ip:198.51.100.%' order by cle");
      check("seules les recherches d'offres expirées sont comptées", comptes.length === 2);
      await query("update rate_limits set fenetre_debut = now() - interval '61 seconds' where cle = 'recherche_expirees:ip:198.51.100.1'");
      check("une minute plus tard, l'adresse est de nouveau acceptée", (await demander("liste", "198.51.100.1", "q=xylophone&statut=expire")) === 200);
      await query("delete from rate_limits where cle like 'recherche_expirees:ip:198.51.100.%'");
    }

    // ---- 7. limite du corpus : erreur explicite, jamais une recherche partielle ----
    reglerLimiteCorpus(5);
    oublierCorpus();
    const console_error = console.error;
    let journal = "";
    console.error = (...a: unknown[]) => {
      journal += a.join(" ");
    };
    let erreur = false;
    try {
      await getCompte(new Request("http://localhost/api/v1/deals/compte?q=tv"));
    } catch {
      erreur = true;
    } finally {
      console.error = console_error;
      reglerLimiteCorpus(30_000);
    }
    check("au-delà de la limite : la recherche échoue (pas de résultat partiel)", erreur);
    check("… et l'erreur est journalisée, sans la saisie", journal.includes("corpus refusé") && !journal.includes("tv"));
    oublierCorpus();
    check("après retour sous la limite, la recherche refonctionne", (await resultat("tv")).total >= 0);
  } finally {
    await query("delete from deals where public_id = any($1::text[])", [PUBLIC_IDS]);
    await query("delete from enseignes where slug = any($1::text[])", [ENS.map((e) => e[0])]);
  }
}

main()
  .then(async () => {
    console.log(`${ok} ok, ${fail} échec(s)`);
    await closePool();
    process.exit(fail === 0 ? 0 : 1);
  })
  .catch(async (e) => {
    console.error(e);
    await closePool().catch(() => undefined);
    process.exit(1);
  });
