// Vagues de publication (lot SRC-2). Heures UTC = heures marocaines ; mêmes
// heures que les jobs pg_cron fws-publier-vague-* (migration 0039).

export const HEURES_VAGUES = [8, 12, 17, 21];

/**
 * Vagues encore à venir le jour de `maintenant` (ISO). Après la dernière :
 * la première du lendemain, seule.
 */
export function vaguesAVenir(maintenant = new Date()) {
  const a = (decalage, heure) =>
    new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate() + decalage, heure)).toISOString();
  const restantes = HEURES_VAGUES.map((h) => a(0, h)).filter((v) => Date.parse(v) > maintenant.getTime());
  return restantes.length > 0 ? restantes : [a(1, HEURES_VAGUES[0])];
}
