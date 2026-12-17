import { prerender } from "react-dom/static";
import type { ReactElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import type { Deal } from "@fidwastafid/schemas";
import { ShareButton } from "../src/components/ShareButton.js";
import { DealCard } from "../src/components/DealCard.js";

/** Bouton « Partager » et ligne du bas des cartes sur mobile (SEO-11 : bouton principal jamais coupé). */
let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "  ok  -" : "FAIL  -"} ${label}${ok ? "" : detail ? ` : ${detail}` : ""}`);
}
const ROUTEUR = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
async function rendre(el: ReactElement): Promise<string> {
  const { prelude } = await prerender(<AppRouterContext.Provider value={ROUTEUR as never}>{el}</AppRouterContext.Provider>);
  return new Response(prelude).text();
}
const props = { titre: "Produit", prixPromo: 10, prixNormal: 20, dealHref: "/deal/produit-abc" };

console.log("ShareButton");
const carte = await rendre(<ShareButton {...props} />);
check("carte de liste : le libellé « Partager » existe pour les lecteurs d'écran (sr-only sous sm)", /<span class="sr-only sm:not-sr-only">Partager<\/span>/.test(carte), carte);
check("carte de liste : zone tactile de 44 px sous sm", carte.includes("max-sm:min-h-11") && carte.includes("max-sm:min-w-11"));
check("carte de liste : l'icône reste", carte.includes("<svg"));
const fiche = await rendre(<ShareButton {...props} libelleToujoursVisible />);
check("fiche deal : « Partager » visible à toutes les largeurs (jamais sr-only)", /<span class="">Partager<\/span>/.test(fiche) && !fiche.includes("sr-only"), fiche);
check("fiche deal : comportement d'avant (pas de zone tactile forcée)", !fiche.includes("max-sm:min-h-11"));

console.log("DealCard : ligne du bas");
const deal: Deal = {
  publicId: "abcdefghij",
  titre: "Produit",
  enseigneSlug: "marjane",
  enseigneNom: "Marjane",
  categorie: "Maison",
  type: "en_ligne",
  prixPromo: 10,
  prixNormal: 20,
  statut: "publie",
  score: 0,
  submitterPublicId: null,
  submitterPseudo: null,
  submitterCouleurAvatar: null,
  commentairesCount: 0,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  lien: "https://exemple.test/offre",
};
const html = await rendre(<DealCard deal={deal} />);
check("la ligne du bas peut passer à la ligne", /<div class="flex flex-wrap items-center justify-between[^"]*mt-auto/.test(html));
check("bouton principal (شوف الدييل) : jamais rétréci", /<a [^>]*class="[^"]*shrink-0[^"]*"[^>]*>شوف الدييل/.test(html) || /class="[^"]*shrink-0[^"]*"[^>]*href="https:\/\/exemple.test\/offre"/.test(html));
const sansLien = await rendre(<DealCard deal={{ ...deal, lien: undefined }} />);
check("bouton « Voir le deal » : jamais rétréci", /class="[^"]*shrink-0[^"]*"[^>]*>Voir le deal/.test(sansLien));
check("une seule ligne dès 360 px : espaces réduits sous sm, bouton principal à px-2", /gap-x-1 sm:gap-x-2/.test(html) && /gap-0 sm:gap-3/.test(html) && html.includes("max-sm:px-2"));
check("le libellé « Partager » de la carte est en sr-only sous sm", sansLien.includes('<span class="sr-only sm:not-sr-only">Partager</span>'));

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail) process.exit(1);
