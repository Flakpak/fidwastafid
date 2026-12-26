// ============================================================
// FIDWASTAFID — Offres rattachées à un événement : écriture en base (lot EV-MARQUAGE, amendement 63)
//
// Appelé à la fin du traitement d'un dépôt (traiterDepot), dans sa transaction : les prix du jour y sont déjà.
// Règles : evenements.mjs. Référence : public.releves_prix (dernier relevé non suspect jusqu'au 22/12 inclus).
// Ne publie rien, ne change aucun statut : un deal rattaché suit toutes les règles habituelles.
// ============================================================

import { evaluerRemise } from "./remise.mjs";
import { lienCanonique } from "./produits.mjs";
import { deciderEdition, editionsPossibles, evaluerEnseigne, EVENEMENTS, SOURCES_MARQUABLES, validerEvenements } from "./evenements.mjs";

/** Verrou de transaction : un seul calcul d'édition à la fois (les dépôts de l'API sont déjà en file). */
const CLE_VERROU = 7_301_063;
const SIGNAUX_GARDES = 40;

const dateFr = (jour) => jour.split("-").reverse().join("/");
const nomEdition = (evenement, edition) => `${EVENEMENTS[evenement]?.nom ?? evenement} ${edition}`;

/** Offres publiées ou publiables de l'enseigne : lien canonique → identifiants. */
async function chargerOffres(client, { source, enseigneId, jour }) {
  const { rows } = await client.query(
    `select id::text, lien, titre, statut, categorie, prix_promo, prix_normal, submitter_id is not null as membre,
            coalesce(cardinality(motifs_publication_auto), 0) as motifs
       from public.deals
      where enseigne_id = $1 and statut in ('publie', 'programme', 'auto_draft') and supprime_le is null and fusionne_dans is null
        and lien is not null and vu_le >= now() - interval '48 hours' and (date_fin is null or date_fin >= $2::date)`,
    [enseigneId, jour]
  );
  const offres = new Map();
  for (const d of rows) {
    // Un brouillon n'est « publiable » que s'il remplit déjà les conditions de la publication automatique (l'image arrive après le dépôt).
    const publiable =
      d.statut !== "auto_draft" ||
      (!d.membre && d.motifs === 0 && d.categorie !== "Autre" && d.titre.trim().length >= 10 && Number(d.prix_normal) > Number(d.prix_promo) && evaluerRemise(d.prix_promo, d.prix_normal, d.categorie).retenu);
    const lien = publiable ? lienCanonique(source, d.lien) : null;
    if (lien) offres.set(lien, [...(offres.get(lien) ?? []), d.id]);
  }
  return offres;
}

/** Prix du jour et prix de référence, relevés non suspects seulement. */
async function chargerPrix(client, { enseigneId, liens, jour, reference }) {
  const prix = new Map();
  if (liens.length === 0) return prix;
  const { rows } = await client.query(
    `select p.lien_canonique as lien, a.prix::float8 as jour, b.prix::float8 as reference
       from public.produits p
       left join public.releves_prix a on a.produit_id = p.id and a.jour = $3::date and not a.suspect
       left join lateral (
         select r.prix from public.releves_prix r
          where r.produit_id = p.id and r.jour <= $4::date and not r.suspect
          order by r.jour desc limit 1
       ) b on true
      where p.enseigne_id = $1 and p.lien_canonique = any($2::text[])`,
    [enseigneId, liens, jour, reference]
  );
  for (const r of rows) prix.set(r.lien, { jour: r.jour, reference: r.reference });
  return prix;
}

async function lireConstats(client, { evenement, edition }) {
  const { rows } = await client.query(
    `select c.jour::text, c.enseigne_id::text as enseigne, e.nom, c.en_soldes, c.cas, c.offres, c.compares, c.en_baisse, c.lecture_complete
       from public.evenement_constats c join public.enseignes e on e.id = c.enseigne_id
      where c.evenement = $1 and c.edition = $2 order by c.jour, e.nom`,
    [evenement, edition]
  );
  return rows.map((r) => ({ jour: r.jour, enseigne: r.enseigne, nom: r.nom, enSoldes: r.en_soldes, cas: r.cas, offres: r.offres, compares: r.compares, enBaisse: r.en_baisse, lectureComplete: r.lecture_complete }));
}

const decrire = (c) =>
  `${c.nom} (cas ${c.cas}, ${c.cas === 1 ? "signal explicite" : "baisse des prix"}, ${c.offres} offres, ${c.enBaisse} prix en baisse sur ${c.compares} comparés)`;

/** Applique la décision sur l'édition ; message Discord à l'ouverture et à la fermeture seulement. */
async function appliquerDecision(client, { evenement, edition, jour, noter }) {
  const cle = [evenement, edition];
  const { rows } = await client.query(`select etat, debut::text, fin_fenetre::text as fin_fenetre from public.evenement_editions where evenement = $1 and edition = $2 for update`, cle);
  const constats = await lireConstats(client, { evenement, edition });
  const d = deciderEdition({ etat: rows[0].etat, jour, finFenetre: rows[0].fin_fenetre, constats });
  if (d.action === "ouvrir") {
    await client.query(
      `update public.evenement_editions
          set etat = 'ouverte', debut = coalesce(debut, $3::date), fin = null, ouverte_le = now(), fermee_le = null, motif_fermeture = null, maj_le = now()
        where evenement = $1 and edition = $2`,
      [...cle, d.debut]
    );
    const enseignes = constats.filter((c) => c.jour === jour && c.enSoldes);
    noter({ [`edition-${evenement}-${edition}`]: `🟢 ${nomEdition(evenement, edition)} : édition OUVERTE le ${dateFr(jour)}, première constatation le ${dateFr(rows[0].debut ?? d.debut)}. ${enseignes.map(decrire).join(" ; ")}.` });
  } else if (d.action === "fermer") {
    await client.query(
      `update public.evenement_editions set etat = 'fermee', fin = $3::date, fermee_le = now(), motif_fermeture = $4, maj_le = now() where evenement = $1 and edition = $2`,
      [...cle, d.fin, d.motif]
    );
    const derniers = new Map();
    for (const c of constats) if (c.enSoldes) derniers.set(c.enseigne, c);
    const raison = d.motif === "fin_fenetre" ? "fin de la fenêtre" : "7 jours sans aucune enseigne en soldes";
    noter({ [`edition-${evenement}-${edition}`]: `🔴 ${nomEdition(evenement, edition)} : édition FERMÉE le ${dateFr(d.fin)} (${raison}). Derniers constats : ${[...derniers.values()].map((c) => `${decrire(c)} le ${dateFr(c.jour)}`).join(" ; ")}.` });
  }
  return d;
}

/**
 * Constate, rattache et décide pour un dépôt. Sans champ `evenements` (ancien pipeline, marquage coupé, hors
 * fenêtre), rien n'est marqué : seule une édition dont la fenêtre est passée est fermée.
 * @param {import("pg").Client | import("pg").PoolClient} client dans une transaction
 * @param {{ source: string, enseigneId: number | string, evenements?: unknown, jour: string, noter?: (l: Record<string, string>) => void, journal?: (l: string) => void }} p
 */
export async function marquerEvenements(client, { source, enseigneId, evenements, jour, noter = () => {}, journal = () => {} }) {
  const { rows: echues } = await client.query(`select evenement, edition from public.evenement_editions where etat = 'ouverte' and fin_fenetre < $1::date`, [jour]);
  if (echues.length) await client.query("select pg_advisory_xact_lock($1)", [CLE_VERROU]);
  for (const e of echues) await appliquerDecision(client, { ...e, jour, noter });
  if (evenements === undefined || evenements === null) return [];

  const lu = validerEvenements(evenements);
  if (!SOURCES_MARQUABLES[source]) throw new Error(`source sans signal d'événement prévu : ${source}`);
  const editions = editionsPossibles(jour);
  if (editions.length === 0) {
    journal("🏷️  Événements : aucune fenêtre ouverte ce jour, champ ignoré.");
    return [];
  }
  await client.query("select pg_advisory_xact_lock($1)", [CLE_VERROU]);

  const canoniques = (liens) => [...new Set(liens.map((l) => lienCanonique(source, l)).filter(Boolean))];
  const pages = lu.pages.map((p) => ({ ...p, produits: canoniques(p.produits) }));
  const etiquettes = lu.etiquettes.map((t) => ({ ...t, produits: canoniques(t.produits) }));
  const liens = [...new Set([...pages, ...etiquettes].flatMap((x) => x.produits))];
  const offres = await chargerOffres(client, { source, enseigneId, jour });
  const complete = lu.lecture === "complete";

  const resultats = [];
  for (const edition of editions) {
    const cle = [edition.evenement, edition.edition];
    await client.query(`insert into public.evenement_editions (evenement, edition, fin_fenetre) values ($1, $2, $3::date) on conflict do nothing`, [...cle, edition.finFenetre]);
    const prix = await chargerPrix(client, { enseigneId, liens, jour, reference: edition.reference });
    const r = evaluerEnseigne({ edition, pages, etiquettes, prix, offres });

    // Un second passage du même jour remplace le premier, sauf une lecture partielle après une lecture complète.
    const ecrit = await client.query(
      `insert into public.evenement_constats as c (evenement, edition, jour, enseigne_id, en_soldes, cas, offres, compares, en_baisse, lecture_complete, detail)
       values ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
       on conflict (evenement, edition, jour, enseigne_id) do update
         set en_soldes = excluded.en_soldes, cas = excluded.cas, offres = excluded.offres, compares = excluded.compares, en_baisse = excluded.en_baisse,
             lecture_complete = excluded.lecture_complete, detail = excluded.detail, maj_le = now()
       where excluded.lecture_complete or excluded.en_soldes or not c.lecture_complete`,
      [...cle, jour, enseigneId, r.enSoldes, r.cas, r.offres, r.compares, r.enBaisse, complete, JSON.stringify(r.signaux.slice(0, SIGNAUX_GARDES))]
    );
    if (ecrit.rowCount && r.enSoldes) {
      const m = [...r.marques];
      await client.query(
        `insert into public.deal_evenements (deal_id, evenement, edition, signal, libelle, page_source)
         select d, $1, $2, s, l, u from unnest($3::bigint[], $4::text[], $5::text[], $6::text[]) as x(d, s, l, u)
         on conflict (deal_id, evenement, edition) do update
           set signal = excluded.signal, libelle = excluded.libelle, page_source = excluded.page_source, derniere_constatation = excluded.derniere_constatation`,
        [...cle, m.map(([id]) => id), m.map(([, x]) => x.signal), m.map(([, x]) => x.libelle.slice(0, 300)), m.map(([, x]) => x.url)]
      );
    }
    const decision = await appliquerDecision(client, { evenement: edition.evenement, edition: edition.edition, jour, noter });

    // Une ligne par source et par jour, seulement s'il y a quelque chose à dire.
    const detail = r.signaux.slice(0, 4).map((s) => {
      const suite = s.verdict === "explicite" ? "signal explicite" : s.verdict === "sans_conclusion" ? `${s.compares} comparés, pas de conclusion` : `${s.enBaisse} en baisse sur ${s.compares} comparés`;
      return `« ${s.libelle.slice(0, 40)} » ${suite}`;
    });
    if (r.signaux.length > 4) detail.push(`et ${r.signaux.length - 4} autres`);
    if (!complete) detail.push(`lecture des pages ${lu.lecture === "echec" ? "en échec" : "partielle"}`);
    const ligne = `🏷️ ${source}, ${nomEdition(edition.evenement, edition.edition)} : ${r.enSoldes ? `en soldes (cas ${r.cas})` : "pas en soldes"}, ${r.offres} offre(s) avec signal${detail.length ? ` ; ${detail.join(" ; ")}` : ""}.`;
    journal(ligne);
    if (detail.length) noter({ [`evenement-${source}`]: ligne.slice(0, 300) });
    resultats.push({ ...edition, ...r, decision });
  }
  return resultats;
}
