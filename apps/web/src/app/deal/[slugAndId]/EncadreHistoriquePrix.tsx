import { Badge } from "../../../components/Badge.js";
import { formatPrix } from "../../../lib/format.js";
import { formatJourMois, type HistoriquePrix } from "../../../lib/historiquePrix.js";

/**
 * Encadré « Historique du prix » (CONTRAT-V1 §3, quarante-huitième amendement, lot
 * SEO-5b), sous le prix de la fiche. Textes validés mot pour mot par Kamel le 01/12/2026 ;
 * aucun autre texte. Rendu seulement si calculerHistorique() a rendu un historique.
 */
export function EncadreHistoriquePrix({ historique }: { historique: HistoriquePrix }) {
  return (
    <section
      aria-labelledby="historique-prix"
      className="border border-border rounded-xl bg-surface-subtle px-4 py-3 flex flex-col gap-1.5"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 id="historique-prix" className="text-sm font-black text-ink">
          Historique du prix
        </h2>
        {historique.badgeJours !== null && (
          <Badge variant="accent">Prix le plus bas depuis {historique.badgeJours} jours</Badge>
        )}
      </div>
      <p className="text-sm font-bold text-ink-muted">
        Prix le plus bas relevé :{" "}
        <span className="text-ink tabular-nums">{formatPrix(historique.prixMin)} DH</span>, le{" "}
        {formatJourMois(historique.jourMin)}
      </p>
      <p className="text-xs text-ink-subtle">Suivi depuis le {formatJourMois(historique.premierJour)}</p>
    </section>
  );
}
