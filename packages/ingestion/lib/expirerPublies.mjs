// ============================================================
// FIDWASTAFID — Requête d'expiration des deals publiés (lot SEO-2b)
//
// SOURCE UNIQUE de la requête, appelée par expirer-publies.mjs (prod) et
// par la suite d'intégration (apps/web/tests/integration.ts, Postgres réel).
//
// Jour marocain à décalage fixe (lot TZ-1) : `jour` vient de
// public.jour_maroc() en prod, de jourMaroc() (@fidwastafid/schemas) en test.
// Aucun nom de fuseau, donc aucune dépendance au tzdata.
//
// `instant` : l'instant de référence, sous forme de texte timestamptz. En
// prod, la valeur de `SELECT now()::text` lue dans la même transaction ; en
// test, un instant fixe.
//
// Deux clauses conservées du modèle expirer-auto-draft.mjs :
// - `supprime_le IS NULL` : un deal soft-supprimé ne change pas de statut,
//   pour que sa restauration le renvoie à son vrai statut d'origine ;
// - `updated_at = $1` : le changement de statut rafraîchit `lastmod`
//   (sitemap) et la version de l'og:image, comme toute autre modification.
// ============================================================

/**
 * @param {import("pg").Client | import("pg").PoolClient} client
 * @param {string} instant timestamptz sous forme de texte
 * @param {string} jour jour marocain, AAAA-MM-JJ
 * @returns {Promise<string[]>} public_id des deals expirés
 */
export async function expirerPublies(client, instant, jour) {
  const { rows } = await client.query(
    `update deals
        set statut = 'expire', motif_expiration = 'date_fin_depassee', updated_at = $1::timestamptz
      where statut in ('publie', 'programme')
        and supprime_le is null
        and date_fin < $2::date
      returning public_id`,
    [instant, jour]
  );
  return rows.map((r) => r.public_id);
}
