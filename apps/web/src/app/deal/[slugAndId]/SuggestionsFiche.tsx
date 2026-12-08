import type { Deal } from "@fidwastafid/schemas";
import { DealCardMini } from "../../../components/DealCardMini.js";
import { PromosMemeCategorie } from "./PromosMemeCategorie.js";

/**
 * Suggestions en bas de fiche — un seul bloc à la fois.
 *
 * - Deal publié puis expiré (CONTRAT-V1 §3, quarante-sixième amendement,
 *   lot EXP-2) : bloc « Promos en cours dans la même catégorie » seul ;
 *   le bloc des deals liés est masqué (décision de Kamel au contrôle de la
 *   preview, option A).
 * - Toute autre fiche (active, ou expirée jamais publiée) : deals liés
 *   (état des lieux SEO du 08/08/2026 : « aucun chemin entre les fiches,
 *   aujourd'hui inexistant »), même enseigne d'abord, puis même catégorie,
 *   publiés uniquement (fetchDealsLies). Omis si rien à montrer — un titre
 *   suivi de rien serait pire que son absence.
 */
export function SuggestionsFiche({
  ficheTerminee,
  dealsLies,
  promosMemeCategorie,
  cheminCategorie,
}: {
  ficheTerminee: boolean;
  dealsLies: Deal[];
  promosMemeCategorie: Deal[];
  cheminCategorie: string | null;
}) {
  if (ficheTerminee) {
    return <PromosMemeCategorie deals={promosMemeCategorie} cheminCategorie={cheminCategorie} />;
  }

  if (dealsLies.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-black">Autres bons plans qui pourraient t&apos;intéresser</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {dealsLies.map((d) => (
          <DealCardMini key={d.publicId} deal={d} />
        ))}
      </div>
    </div>
  );
}
