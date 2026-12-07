import Link from "next/link";
import type { Deal } from "@fidwastafid/schemas";
import { DealCardMini } from "../../../components/DealCardMini.js";

/**
 * Bloc « Promos en cours dans la même catégorie » de la fiche d'un deal
 * publié puis expiré (CONTRAT-V1 §3, quarante-sixième amendement). Mêmes
 * cartes que les deals liés de la fiche (DealCardMini). Textes validés mot
 * pour mot par Kamel (lot EXP-2) : le titre et le bouton, aucun autre.
 *
 * Masqué si aucune promo active. Sans page de catégorie (« Autre » n'en a
 * pas, hubParCategorie → null), le bouton est masqué : aucun lien vers une
 * page qui n'existe pas.
 */
export function PromosMemeCategorie({ deals, cheminCategorie }: { deals: Deal[]; cheminCategorie: string | null }) {
  if (deals.length === 0) return null;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="promos-meme-categorie">
      <h2 id="promos-meme-categorie" className="text-lg font-black">
        Promos en cours dans la même catégorie
      </h2>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {deals.map((d) => (
          <DealCardMini key={d.publicId} deal={d} />
        ))}
      </div>
      {cheminCategorie && (
        <Link
          href={cheminCategorie}
          className="self-center text-center bg-accent text-white rounded-2xl px-8 py-3 text-base font-bold shadow-sm hover:bg-accent-hi transition-colors duration-[130ms] active:translate-y-px motion-reduce:transition-none"
        >
          Voir les promos
        </Link>
      )}
    </section>
  );
}
