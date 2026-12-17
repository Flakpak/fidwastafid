import Link from "next/link";
import { Brand } from "./Brand.js";
import { CHEMIN_CALENDRIER, NOM_CALENDRIER } from "../lib/calendrier.js";
import { categoriesIndexables } from "../app/api/v1/_lib/hubs.js";
import { LIBELLE_LIEN_AR, LIBELLE_LIEN_FR } from "../../content/ar.js";
import { CHEMIN_AR } from "../lib/ar.js";

/** Chrome minimal — CONTRAT-V1 §8. Exception consciente (espace membre,
 *  amendement 16/07/2026) : les liens vers /confidentialite et /contact sont
 *  ajoutés ici, seuls liens du footer — nécessaires pour rendre la politique
 *  de confidentialité (loi 09-08) et le canal de contact découvrables, pas
 *  une dérive vers un footer de liens classique.
 *
 *  Charte Tadelakt (CONTRAT-V1 §8) : footer clair (`surface` + filet haut
 *  `border`), marque = logotype complet AVEC baseline (lot 5) — c'est le seul
 *  emplacement du chrome qui a la place de la porter. La calligraphie arabe
 *  vit ici en SIGNATURE SECONDAIRE, et nulle part ailleurs dans le chrome
 *  (§8 : elle reste non négociable à ce titre).
 *  Les quatre colonnes de la maquette ne sont PAS reprises : elles pointeraient
 *  vers des routes inexistantes (villes/catégories…) — c'est une décision
 *  d'architecture d'information, pas un swap de tokens. Le footer reste
 *  volontairement minimal.
 */
export async function SiteFooter({ langue = "fr" }: { langue?: "fr" | "ar" } = {}) {
  // Lot SEO-3 (vingt-deuxième amendement) : les routes catégorie et
  // événement existent désormais — la réserve ci-dessus (« pointeraient vers
  // des routes inexistantes ») ne vaut plus pour elles. Seules les
  // catégories INDEXABLES sont liées, jamais une page `noindex`.
  const indexables = await categoriesIndexables();
  return (
    <footer className="bg-surface border-t border-border py-8 px-4 flex flex-col items-center gap-2">
      <nav aria-label="Catégories" className="max-w-2xl mb-3">
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm text-ink-muted">
          {indexables.map((c) => (
            <li key={c.hub.slug}>
              <Link href={`/categorie/${c.hub.slug}`} className="hover:text-ink">
                {c.hub.categorie}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/bons-plans/black-friday" className="font-bold hover:text-ink">
              Black Friday
            </Link>
          </li>
          <li>
            <Link href="/bons-plans/soldes-hiver" className="font-bold hover:text-ink">
              Soldes d&apos;hiver
            </Link>
          </li>
          <li>
            <Link href={CHEMIN_CALENDRIER} className="font-bold hover:text-ink">
              {NOM_CALENDRIER}
            </Link>
          </li>
        </ul>
      </nav>
      {/* Zone de protection : le `gap-2` du conteneur et le `py-8` laissent
          au moins une hauteur de capitale libre autour du logotype (§8). */}
      <Brand forme="full" hauteur={44} className="max-w-full h-auto" />
      {/* Signature secondaire. Pas de dir="rtl" : phrase mixte ar/fr, même
          convention que v1 (titleFr de la section "Nos valeurs") — l'algorithme
          bidi Unicode gère le segment arabe correctement dans un paragraphe de
          base LTR. Texte restauré à l'identique depuis main (correction de
          périmètre du 26/07/2026) : seule la couleur change. */}
      <p className="font-arabic text-ink text-lg text-center">فيد و ستافيد — partage et fais profiter</p>
      <div className="flex items-center gap-3 mt-1 text-xs text-ink-muted">
        {/* « Le concept » descend ici avec le lot 7 : il vivait dans le rail
            desktop de l'accueil, retiré par ce lot. Au pied de page, il est
            atteignable depuis TOUT le site — et depuis mobile, où le rail
            n'a jamais existé. */}
        <Link href="/concept" className="hover:text-ink">
          Le concept
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/confidentialite" className="hover:text-ink">
          Confidentialité
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/contact" className="hover:text-ink">
          Contact
        </Link>
        <span aria-hidden="true">·</span>
        {/* Page en arabe (amendement 59) : sur /ar, le lien est remplacé par le retour au français. */}
        {langue === "ar" ? (
          <Link href="/" lang="fr" hrefLang="fr-MA" className="hover:text-ink">
            {LIBELLE_LIEN_FR}
          </Link>
        ) : (
          <Link href={CHEMIN_AR} lang="ar" hrefLang="ar-MA" className="hover:text-ink">
            {LIBELLE_LIEN_AR}
          </Link>
        )}
      </div>
    </footer>
  );
}
