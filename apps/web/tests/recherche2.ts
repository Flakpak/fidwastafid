/**
 * RECH-1 — cas ajouté APRÈS la mise sur la recette (le jeu figé de
 * tests/recherche.ts n'est pas modifié) : une enseigne écrite en UN mot
 * (« Monjouet.ma », slug `monjouet`) doit rester trouvable séparée
 * (« mon jouet »), comme l'enseigne « Mon Jouet » l'est collée.
 */
import { closePool, query } from "@fidwastafid/db";
import { generatePublicId } from "@fidwastafid/schemas";
import { GET as getListe } from "../src/app/api/v1/deals/route.js";
import { GET as getCompte } from "../src/app/api/v1/deals/compte/route.js";

let fail = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? "  ok  " : "FAIL  "}- ${label}`);
  if (!ok) fail++;
}

async function ids(q: string): Promise<{ ids: string[]; total: number }> {
  const r = await getListe(new Request(`http://localhost/api/v1/deals?${new URLSearchParams({ q, limit: "50" })}`));
  const c = await getCompte(new Request(`http://localhost/api/v1/deals/compte?${new URLSearchParams({ q })}`));
  const liste = ((await r.json()) as { data: { publicId: string }[] }).data.map((d) => d.publicId);
  return { ids: liste, total: ((await c.json()) as { total: number }).total };
}

async function main(): Promise<void> {
  const slug = "rech2-monjouet";
  await query("insert into enseignes (slug, nom) values ($1, 'Monjouet.ma') on conflict (slug) do nothing", [slug]);
  const ens = (await query<{ id: string }>("select id from enseignes where slug = $1", [slug]))[0]!.id;
  const pid = generatePublicId();
  await query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
     values ($1, 'Figurine dragon articulée', $2, 'Autre', 'physique', 10, 'publie', 0)`,
    [pid, ens]
  );
  try {
    for (const q of ["monjouet", "mon jouet", "Mon-Jouet", "figurine mon jouet"]) {
      const r = await ids(q);
      check(`« ${q} » trouve l'offre de l'enseigne écrite en un mot`, r.ids.includes(pid) && r.total === r.ids.length);
    }
    const autre = await ids("dragon jouet");
    check("« dragon jouet » ne la trouve pas (le collage ne s’applique qu’à des mots voisins qui forment le nom de l’enseigne)", !autre.ids.includes(pid));
  } finally {
    await query("delete from deals where public_id = $1", [pid]);
    await query("delete from enseignes where slug = $1", [slug]);
  }
}

main()
  .then(async () => {
    await closePool();
    process.exit(fail === 0 ? 0 : 1);
  })
  .catch(async (e) => {
    console.error(e);
    await closePool().catch(() => undefined);
    process.exit(1);
  });
