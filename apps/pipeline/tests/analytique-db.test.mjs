// Couche analytique (lot DATA-1, migration 0045) : vues, indicateurs, recherche,
// résumé hebdomadaire et droits, sur une base de TEST migrée (CI : job
// integration ; local : docker). Refuse toute base distante. Tout se passe dans
// une transaction annulée à la fin.
import pg from "pg";

const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) {
  console.error("Base de test locale exigée (DATABASE_URL sur localhost).");
  process.exit(1);
}

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const client = new pg.Client({ connectionString: url });
await client.connect();
const un = async (sql, params = []) => (await client.query(sql, params)).rows[0];
const tous = async (sql, params = []) => (await client.query(sql, params)).rows;

try {
  await client.query("begin");
  // Sans repère posé, le premier jour fiable se déduit du premier relevé de scraping (J−25 ici).
  await client.query("delete from analytique.reperes");
  const { jour } = await un(`select public.jour_maroc()::text as jour`);
  const { id: enseigneId } = await un(`insert into enseignes (slug, nom) values ('test-data1', 'Test DATA-1') returning id`);
  const produit = async (titre, marque, categorie, lien) =>
    Number(
      (
        await un(
          `insert into produits (enseigne_id, lien_canonique, titre, marque, categorie, premier_vu, dernier_vu)
           values ($1, $2, $3, $4, $5, now() - interval '40 days', now()) returning id`,
          [enseigneId, `https://test-data1.ma/p/${lien}`, titre, marque, categorie]
        )
      ).id
    );
  // Relevés : [décalage en jours depuis aujourd'hui, prix, prix barré, suspect].
  const releves = async (id, liste) => {
    for (const [d, prix, barre = null, suspect = false] of liste) {
      await client.query(
        `insert into releves_prix (produit_id, jour, prix, prix_barre, source_releve, suspect)
         values ($1, public.jour_maroc() - $2::integer, $3, $4, 'scraping', $5)`,
        [id, d, prix, barre, suspect]
      );
    }
  };

  // Machine : stable à 1 000 pendant 20 jours, puis 850 aujourd'hui avec un barré à 1 600
  // → baisse de 15 % sur 1 jour et sur 7 jours, fausse promo (1 600 > 1 000 maximum relevé).
  const machine = await produit("Machine à laver 8 kg", "Samsung", "Électroménager", "machine");
  await releves(machine, [...Array.from({ length: 20 }, (_, i) => [i + 1, 1000]), [0, 850, 1600]]);
  // Crème : promo honnête (barré 120 = prix relevé 15 à 25 jours avant), aucune baisse mesurable.
  const creme = await produit("Crème hydratante visage", "Nivea", "Beauté", "creme");
  await releves(creme, [...Array.from({ length: 11 }, (_, i) => [i + 15, 120]), [0, 100, 120]]);
  // Café : prix aberrant suspect hier (×10), ignoré partout.
  const cafe = await produit("Café moulu arabica", "Lavazza", "Alimentaire", "cafe");
  await releves(cafe, [[2, 50], [1, 500, null, true], [0, 50]]);
  // Vin : produit exclu, absent de toutes les vues.
  const vin = await produit("Vin rouge", null, "exclu", "vin");
  await releves(vin, [[1, 90], [0, 60]]);
  // Perceuse : vue hier seulement → « non revue » aujourd'hui (pas un expiré).
  const perceuse = await produit("Perceuse sans fil", "Bosch", "Bricolage & Jardin", "perceuse");
  await releves(perceuse, [[1, 300]]);
  await client.query(`update produits set premier_vu = now() where id = $1`, [creme]);
  await client.query(`select analytique.rafraichir_stats_prix()`);

  console.log("Vues");
  const vp = await tous(`select * from analytique.v_produits where enseigne = 'test-data1' order by produit_id`);
  const m = vp.find((x) => Number(x.produit_id) === machine);
  check("v_produits : produit « exclu » absent", vp.length === 4 && !vp.some((x) => Number(x.produit_id) === vin));
  check("v_produits : prix actuel, barré, remise", Number(m.prix) === 850 && Number(m.prix_barre) === 1600 && Number(m.remise_pct) === 46.9);
  check("v_produits : min et max 30 jours", Number(m.prix_min_30j) === 850 && Number(m.prix_max_30j) === 1000 && m.nb_releves === 21);
  const c = vp.find((x) => Number(x.produit_id) === cafe);
  check("v_produits : relevé suspect exclu du maximum", Number(c.prix_max_365j) === 50);
  const evol = await tous(`select * from analytique.v_evolution_prix where produit_id = $1`, [cafe]);
  check("v_evolution_prix : relevés non suspects seulement", evol.length === 2 && evol.every((x) => Number(x.prix) === 50));
  const baisses = await tous(`select * from analytique.v_baisses_prix where enseigne = 'test-data1'`);
  check(
    "v_baisses_prix : −15 % sur 1 et 7 jours, rien d'autre",
    baisses.length === 1 && Number(baisses[0].produit_id) === machine && Number(baisses[0].baisse_1j_pct) === 15 && Number(baisses[0].baisse_7j_pct) === 15
  );
  const fausses = await tous(`select * from analytique.v_fausses_promos where enseigne = 'test-data1'`);
  check(
    "v_fausses_promos : barré au-dessus du maximum relevé sur 30 jours, écart 60 %",
    fausses.length === 1 && Number(fausses[0].produit_id) === machine && Number(fausses[0].prix_max_30j_avant) === 1000 && Number(fausses[0].ecart_pct) === 60
  );
  await client.query(`insert into runs_qualite (run_id, source, produits_lus, releves_ecrits, rejetes, suspects, prix_barre_incoherent, sans_identite, mediane_prix)
                      values (1, 'test-data1.ma', 110, 98, 1, 1, 3, 10, 120)`);
  const q = await un(`select * from analytique.v_qualite_sources where source = 'test-data1.ma'`);
  check("v_qualite_sources : taux sur les produits identifiés (lus − sans identité)", Number(q.taux_rejet_pct) === 1 && q.runs_7j === 1);
  // Run déclaré doublon (STAB-1, analytique.runs_doublons), plus récent : ignoré.
  await client.query(`insert into runs_qualite (run_id, source, produits_lus, releves_ecrits, rejetes, suspects, prix_barre_incoherent, sans_identite, mediane_prix, cree_le)
                      values (47036712395, 'test-data1.ma', 50, 0, 50, 0, 0, 0, 1, now() + interval '1 minute')`);
  const qd = await un(`select * from analytique.v_qualite_sources where source = 'test-data1.ma'`);
  check("v_qualite_sources : run doublon écarté (dernier run et cumul 7 jours)", Number(qd.run_id) === 1 && qd.runs_7j === 1 && qd.lus_7j === 110);
  const fr = await un(`select * from analytique.v_fraicheur_sources where source = 'test-data1.ma'`);
  check("v_fraicheur_sources : produits vus en 24 h", fr && fr.produits_vus_24h === 5);

  console.log("Indicateurs quotidiens");
  // Deals : expiré aujourd'hui avec motif (compté), sans motif (non compté), expiré hier (non compté).
  const deal = (pid, motif, decalage) =>
    client.query(
      `insert into deals (public_id, titre, categorie, type, prix_promo, statut, enseigne_id, motif_expiration, updated_at)
       values ($1, 'Deal test', 'Bricolage & Jardin', 'en_ligne', 100, 'expire', $2, $3, now() - $4::integer * interval '1 day')`,
      [pid, enseigneId, motif, decalage]
    );
  await deal("td5a2b3c4d", "rupture", 0);
  await deal("td5a2b3c4e", null, 0);
  await deal("td5a2b3c4f", "promo_terminee", 1);
  await analyse();
  const n1 = await un(`select analytique.calculer_indicateurs($1::date) as n`, [jour]);
  const n2 = await un(`select analytique.calculer_indicateurs($1::date) as n`, [jour]);
  const lignes = await tous(`select * from analytique.indicateurs_quotidiens where jour = $1::date and enseigne = 'test-data1'`, [jour]);
  const total = lignes.find((x) => x.categorie === "toutes");
  check("idempotent : même nombre de lignes, aucun doublon", n1.n === n2.n && lignes.length === 5);
  check("produits suivis (non suspects, hors exclu) et en promo", total.produits_suivis === 3 && total.produits_en_promo === 2);
  check("remise médiane et prix médian", Number(total.remise_mediane) === 31.8 && Number(total.prix_median) === 100);
  check("nouveaux : premier vu ce jour", total.nouveaux === 1);
  check("expirés : deals passés au statut expiré ce jour, avec motif", total.expires === 1);
  check("non revus : vus la veille, pas ce jour", total.non_revus === 1);
  check("jour fiable : après le premier relevé de scraping", lignes.every((x) => x.fiable === true));
  await client.query(`select analytique.calculer_indicateurs(public.jour_maroc() - 30)`);
  const avant = await un(`select bool_or(fiable) as f from analytique.indicateurs_quotidiens where jour = public.jour_maroc() - 30`);
  check("jour non fiable : avant le premier relevé de scraping", avant.f === false);
  const r = await un(`select analytique.recalculer_indicateurs(public.jour_maroc() - 3) as n`);
  check("calcul rétroactif : un passage par jour jusqu'à aujourd'hui", r.n === 4);

  console.log("Recherche");
  const ids = async (texte, filtres = {}) =>
    (await tous(`select produit_id from analytique.rechercher_produits($1, $2::jsonb, 50, 0)`, [texte, JSON.stringify({ enseigne: "test-data1", ...filtres })])).map((x) => Number(x.produit_id));
  check("plein texte sans accents : « creme »", (await ids("creme")).includes(creme));
  check("plein texte par la marque : « samsung »", (await ids("samsung"))[0] === machine);
  check("faute de frappe : « machne a lavr »", (await ids("machne a lavr")).includes(machine));
  check("filtres combinés : catégorie, prix, remise", JSON.stringify(await ids(null, { categorie: "Électroménager", prix_max: 900, remise_min: 40 })) === JSON.stringify([machine]));
  check("fausses promos seulement", JSON.stringify(await ids("", { enseigne: "test-data1", fausses_promos_seulement: true })) === JSON.stringify([machine]));
  check("produit exclu introuvable", (await ids("vin rouge")).length === 0);
  const tri = await ids(null, { enseigne: "test-data1" });
  check("sans texte : tri par remise décroissante", tri[0] === machine && tri[1] === creme);

  console.log("Résumé hebdomadaire");
  const messages = (await un(`select analytique.resume_hebdomadaire() as m`)).m;
  const texte = messages.join("\n");
  check("résumé : sections attendues", /Produits suivis/.test(texte) && /10 plus fortes baisses/.test(texte) && /Fausses promos détectées/.test(texte) && /Santé des sources/.test(texte));
  check("résumé : baisse et fausse promo citées, à la française", texte.includes("Machine à laver 8 kg (test-data1) : 1 000,00 → 850,00 MAD (−15,0 %)") && texte.includes("barré 1 600,00 MAD"));
  check("résumé : chaque message ≤ 1 900 caractères", messages.every((x) => x.length <= 1900));
  check("résumé : expirés et non revus séparés", /deals expirés : \d+ · non revus : \d+/.test(texte));
  check("résumé : semaine précédente sans jour fiable → aucune comparaison", texte.includes("Semaine précédente incomplète : aucune comparaison."));
  // Repère posé à hier : un seul jour fiable dans la semaine.
  await client.query(`insert into analytique.reperes (cle, valeur) values ('premier_jour_fiable', public.jour_maroc() - 1)`);
  await client.query(`select analytique.recalculer_indicateurs(public.jour_maroc() - 3)`);
  const incomplet = (await un(`select analytique.resume_hebdomadaire() as m`)).m.join("\n");
  check(
    "résumé : moins de 3 jours fiables → une ligne, aucune comparaison",
    incomplet.includes("⚠️ Semaine incomplète : 1 jour(s) fiable(s) sur 7, aucune comparaison avec la semaine précédente.") &&
      !/contre la semaine précédente :|Semaine précédente incomplète/.test(incomplet)
  );
  const fiables = await tous(
    `select jour::text, fiable from analytique.indicateurs_quotidiens where enseigne = 'toutes' and categorie = 'toutes' and jour >= public.jour_maroc() - 3 order by jour`
  );
  check("repère posé : jours marqués fiables à partir du repère", fiables.map((x) => x.fiable).join() === "false,false,true,true");
  const evolFiable = await tous(`select jour::text as jour from analytique.v_evolution_prix where produit_id = $1`, [cafe]);
  check("v_evolution_prix : jours fiables seulement", evolFiable.length === 1 && evolFiable[0].jour === jour);
  const decoupe = (await un(`select analytique.decouper_messages(array_fill('x'::text, array[50]) || array[repeat('y', 100)], 120) as m`)).m;
  check("découpage : messages ≤ 120, aucune ligne perdue", decoupe.every((x) => x.length <= 120) && decoupe.join("\n").split("\n").length === 51);
  check("nombre_fr : 1 299,50", (await un(`select analytique.nombre_fr(1299.5, 2) as t`)).t === "1 299,50");

  console.log("Droits");
  for (const role of ["anon", "authenticated", "service_role"]) {
    const d = await un(
      `select bool_or(has_schema_privilege($1, 'analytique', 'usage')) as schema,
              bool_or(has_table_privilege($1, c.oid, 'select')) as tables
         from pg_class c where c.relnamespace = 'analytique'::regnamespace and c.relkind in ('r', 'v', 'm')`,
      [role]
    );
    const f = await un(
      `select bool_or(has_function_privilege($1, p.oid, 'execute')) as fn from pg_proc p where p.pronamespace = 'analytique'::regnamespace`,
      [role]
    );
    check(`${role} : aucun usage du schéma, aucune lecture, aucune exécution`, d.schema === false && d.tables === false && f.fn === false);
  }
  const la = await un(
    `select bool_and(has_table_privilege('lecture_analytique', c.oid, 'select')) as lit,
            (select rolcanlogin from pg_roles where rolname = 'lecture_analytique') as login
       from pg_class c where c.relnamespace = 'analytique'::regnamespace and c.relkind in ('r', 'v', 'm')`
  );
  check("lecture_analytique : NOLOGIN, SELECT sur toutes les tables et vues analytiques", la.lit === true && la.login === false);
  const pub = await un(
    `select bool_or(has_table_privilege('lecture_analytique', c.oid, 'select')) as lit
       from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm')`
  );
  const fnA = await un(
    `select bool_or(has_function_privilege('lecture_analytique', p.oid, 'execute')) as fn from pg_proc p where p.pronamespace = 'analytique'::regnamespace`
  );
  check("lecture_analytique : aucune table de public, aucune fonction analytique", pub.lit === false && fnA.fn === false);
  await client.query("savepoint lecture");
  // Nom explicite : « to current_user » fait planter supautils (segfault constaté en local).
  await client.query("grant lecture_analytique to postgres");
  await client.query("set local role lecture_analytique");
  const vue = await un(`select count(*)::int as n from analytique.v_produits where enseigne = 'test-data1'`);
  let refuse = false;
  try {
    await client.query("select 1 from public.produits limit 1");
  } catch (err) {
    refuse = /permission denied/.test(err.message);
  }
  await client.query("rollback to savepoint lecture");
  check("lecture_analytique lit les vues sans aucun droit sur public", vue.n === 4 && refuse);
  const definer = await un(
    `select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) as ok from pg_proc p
      where p.pronamespace = 'analytique'::regnamespace
        and p.proname in ('calculer_indicateurs', 'recalculer_indicateurs', 'rechercher_produits', 'resume_hebdomadaire',
                         'envoyer_resume_hebdomadaire', 'rafraichir_stats_prix', 'travaux_quotidiens', 'premier_jour_fiable')`
  );
  check("fonctions en security definer, search_path vide", definer.ok === true);

  console.log("Jobs pg_cron");
  const jobs = Object.fromEntries(
    (await tous(`select jobname, schedule, command from cron.job where jobname in ('fws-indicateurs', 'fws-resume-hebdo')`)).map((x) => [x.jobname, x])
  );
  check("fws-indicateurs à 06:30 UTC chaque jour (statistiques de prix, indicateurs)", jobs["fws-indicateurs"]?.schedule === "30 6 * * *" && jobs["fws-indicateurs"].command.includes("travaux_quotidiens"));
  check("fws-resume-hebdo le lundi à 07:17 UTC", jobs["fws-resume-hebdo"]?.schedule === "17 7 * * 1" && jobs["fws-resume-hebdo"].command.includes("envoyer_resume_hebdomadaire"));
  await client.query("savepoint envoi");
  let leve = false;
  try {
    await client.query("select analytique.envoyer_resume_hebdomadaire()");
  } catch (err) {
    leve = /discord_alerte_webhook absent de Vault/.test(err.message);
  }
  await client.query("rollback to savepoint envoi");
  check("envoi sans webhook en Vault → le job échoue (erreur visible)", leve);
} finally {
  await client.query("rollback");
  await client.end();
}

async function analyse() {
  await client.query("analyze public.releves_prix");
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
