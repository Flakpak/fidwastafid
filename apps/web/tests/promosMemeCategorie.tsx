import { renderToStaticMarkup } from "react-dom/server";
import type { Deal } from "@fidwastafid/schemas";
import { PromosMemeCategorie } from "../src/app/deal/[slugAndId]/PromosMemeCategorie.js";
import { SuggestionsFiche } from "../src/app/deal/[slugAndId]/SuggestionsFiche.js";

/**
 * Bloc « Promos en cours dans la même catégorie » (lot EXP-2, CONTRAT-V1 §3,
 * quarante-sixième amendement) — HTML serveur, rendu hors navigateur.
 * Textes validés mot pour mot : le titre et le bouton, aucun autre.
 */

let pass = 0;
let fail = 0;

function check(label: string, condition: boolean) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

let n = 0;
function deal(prixPromo: number): Deal {
  n++;
  return {
    publicId: `exp2${String(n).padStart(6, "0")}`,
    titre: `Produit ${n}`,
    enseigneSlug: "marjane",
    enseigneNom: "Marjane",
    categorie: "Maison",
    type: "en_ligne",
    prixPromo,
    prixNormal: 100,
    statut: "publie",
    score: 0,
    submitterPublicId: null,
    submitterPseudo: null,
    submitterCouleurAvatar: null,
    commentairesCount: 0,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

console.log("bloc « Promos en cours dans la même catégorie » (EXP-2)");
{
  const vide = renderToStaticMarkup(<PromosMemeCategorie deals={[]} cheminCategorie="/categorie/maison" />);
  check("aucune promo active → bloc masqué (rendu vide)", vide === "");

  const deals = [deal(40), deal(60), deal(70)];
  const html = renderToStaticMarkup(<PromosMemeCategorie deals={deals} cheminCategorie="/categorie/maison" />);
  check("titre du bloc mot pour mot", html.includes(">Promos en cours dans la même catégorie</h2>"));
  check("une carte par promo, dans l'ordre reçu", deals.every((d) => html.includes(`-${d.publicId}"`)) &&
    html.indexOf(deals[0]!.publicId) < html.indexOf(deals[2]!.publicId));
  check("bouton « Voir les promos » vers la page de la catégorie", html.includes('href="/categorie/maison"') && html.includes(">Voir les promos</a>"));

  const sansPage = renderToStaticMarkup(<PromosMemeCategorie deals={deals} cheminCategorie={null} />);
  check("catégorie sans page → bouton masqué, cartes présentes", !sansPage.includes("Voir les promos") && sansPage.includes(deals[0]!.publicId));
}

console.log("\nsuggestions de bas de fiche — un seul bloc (EXP-2, option A)");
{
  const lies = [deal(55), deal(65)];
  const promos = [deal(30), deal(45)];
  const TITRE_LIES = "Autres bons plans qui pourraient t&#x27;intéresser";
  const TITRE_PROMOS = "Promos en cours dans la même catégorie";

  const expiree = renderToStaticMarkup(
    <SuggestionsFiche ficheTerminee dealsLies={lies} promosMemeCategorie={promos} cheminCategorie="/categorie/maison" />
  );
  check("fiche expirée : bloc « Autres bons plans… » absent", !expiree.includes(TITRE_LIES) && !lies.some((d) => expiree.includes(d.publicId)));
  check("fiche expirée : bloc « Promos en cours dans la même catégorie » présent", expiree.includes(TITRE_PROMOS) && promos.every((d) => expiree.includes(d.publicId)));
  check("fiche expirée : un seul titre de bloc", (expiree.match(/<h2/g) ?? []).length === 1);

  const active = renderToStaticMarkup(
    <SuggestionsFiche ficheTerminee={false} dealsLies={lies} promosMemeCategorie={[]} cheminCategorie="/categorie/maison" />
  );
  check("fiche active : bloc « Autres bons plans… » présent", active.includes(TITRE_LIES) && lies.every((d) => active.includes(d.publicId)));
  check("fiche active : pas de bloc « Promos en cours… »", !active.includes(TITRE_PROMOS) && !active.includes("Voir les promos"));

  const activeSansLies = renderToStaticMarkup(
    <SuggestionsFiche ficheTerminee={false} dealsLies={[]} promosMemeCategorie={[]} cheminCategorie={null} />
  );
  check("fiche active sans deal lié : rien (comme avant)", activeSansLies === "");
}

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
