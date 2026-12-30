// OFFRES-1, partie B4 : prépare la correction unique des offres rangées dans le mauvais rayon. N'écrit que deux fichiers du dépôt.
// Usage : node scripts/audit/offres-1/preparer-rayons.mjs <sortie de rejeu-categories.mjs> <offres en ligne, JSON de /api/v1/deals> <AAAA-MM-JJ : vue depuis> <dossier des archives>
// À relancer juste avant la mise en ligne : la liste vieillit (une offre sortie de la liste est seulement laissée telle quelle).
import fs from "node:fs";
import path from "node:path";

const [changements, enLigne, depuis, archives] = process.argv.slice(2);
const lire = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const vueLe = new Map();
for (const run of fs.readdirSync(archives)) {
  for (const f of fs.readdirSync(path.join(archives, run)).filter((x) => x.endsWith(".json") && !x.endsWith(".trace.json"))) {
    const j = lire(path.join(archives, run, f));
    for (const d of Array.isArray(j) ? j : []) if (!(vueLe.get(d.lien) >= f.slice(0, 10))) vueLe.set(d.lien, f.slice(0, 10));
  }
}
const publiees = new Map(lire(enLigne).map((d) => [d.lien, d]));
// « Autre » : la collecte reclasse déjà toute seule (CLS-1).
const mauvais = lire(changements).filter((c) => c.avant !== "Autre" && c.apres !== "Autre");
const online = mauvais.filter((c) => publiees.get(c.lien)?.categorie === c.avant).map((c) => ({ ...c, titre: publiees.get(c.lien).titre, publicId: publiees.get(c.lien).publicId }));
const attente = mauvais.filter((c) => !publiees.has(c.lien) && vueLe.get(c.lien) >= depuis);
const tri = (l) => l.sort((a, b) => a.source.localeCompare(b.source) || a.avant.localeCompare(b.avant) || a.lien.localeCompare(b.lien));
tri(online);
tri(attente);
const q = (s) => `'${s.replaceAll("'", "''")}'`;

fs.writeFileSync(
  "packages/db/migrations-serveur/0004_rayons_offres_1.sql",
  `-- 0004 — Offres rangées dans le mauvais rayon, correction unique (OFFRES-1, partie B4, 26/12/2026).
-- Fichier écrit par scripts/audit/offres-1/preparer-rayons.mjs : ${online.length} offres en ligne, puis ${attente.length} liens lus depuis le ${depuis} et pas en ligne
-- (brouillons, programmées, expirées : sans cela elles seraient publiées dans le mauvais rayon). Liste lisible : docs/audits/OFFRES-1-rayons.md.
-- Une offre n'est corrigée que si son rayon est encore celui de la liste ; jamais une offre rejetée, supprimée ou proposée par un membre.
-- Seul le rayon change : ni le titre (donc l'adresse), ni le lien, ni le produit (donc l'historique des prix).
-- Retour en arrière : scripts/audit/offres-1/retour.sql. Transaction : assurée par fws-base (une par fichier).
create temporary table rayons_offres_1 (lien text primary key, avant text not null, apres text not null) on commit drop;

insert into rayons_offres_1 (lien, avant, apres) values
${[...online, ...attente].map((c) => `  (${q(c.lien)}, ${q(c.avant)}, ${q(c.apres)})`).join(",\n")};

do $$
declare
  corriges integer;
begin
  with cible as (
    select d.id, x.avant, x.apres
      from rayons_offres_1 x
      join public.deals d on d.lien = x.lien and d.categorie = x.avant
     where d.statut in ('publie', 'programme', 'auto_draft', 'expire') and d.supprime_le is null and d.submitter_id is null
     for update of d
  ), maj as (
    update public.deals d set categorie = c.apres, updated_at = now()
      from cible c where d.id = c.id
    returning d.public_id, c.avant, c.apres
  )
  insert into public.journal_audit (admin_id, action, cible_type, cible_id, details)
  select '00000000-0000-0000-0000-000000000001'::uuid, 'update_deal', 'deal', public_id,
         jsonb_build_object('champs', jsonb_build_object('categorie', jsonb_build_object('avant', avant, 'apres', apres)), 'acteur', 'correction-unique', 'lot', 'OFFRES-1')
    from maj;
  get diagnostics corriges = row_count;
  -- « warning » : fws-base masque les simples notices, et ce compte doit se lire pendant fws-appliquer.
  raise warning '0004 : % offre(s) changée(s) de rayon, ${online.length} en ligne attendues au plus et ${attente.length} liens hors ligne', corriges;
end
$$;
`
);
const cellule = (s) => s.replaceAll("|", "\\|");
const table = (l, id) => [`| Enseigne | Offre |${id ? " Identifiant |" : ""} Avant | Après |`, `|---|---|${id ? "---|" : ""}---|---|`, ...l.map((c) => `| ${c.source} | [${cellule(c.titre)}](${c.lien}) |${id ? ` ${c.publicId} |` : ""} ${c.avant} | ${c.apres} |`)].join("\n");
fs.writeFileSync(
  "docs/audits/OFFRES-1-rayons.md",
  `# OFFRES-1 : offres à changer de rayon, avant et après

Écrit par \`scripts/audit/offres-1/preparer-rayons.mjs\`. Rien n'est exécuté : la correction est \`packages/db/migrations-serveur/0004_rayons_offres_1.sql\`.

## En ligne (${online.length})

${table(online, true)}

## Pas en ligne, lues depuis le ${depuis} (${attente.length} liens)

Brouillon, programmée, expirée ou absente de la base : seules les offres présentes et encore dans le rayon « avant » sont corrigées.

${table(attente, false)}
`
);
console.log(JSON.stringify({ enLigne: online.length, horsLigne: attente.length }));
