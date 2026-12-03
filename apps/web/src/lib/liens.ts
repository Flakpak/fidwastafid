/**
 * Liens externes du site (lot EV-1b, quarante-et-unième amendement).
 *
 * Chaîne WhatsApp : URL d'une CHAÎNE (« whatsapp.com/channel/ »), jamais le
 * lien d'un groupe (chat.whatsapp.com). Aucune chaîne trouvée dans le dépôt
 * le 03/12/2026 : chaîne vide, et aucun élément WhatsApp n'est alors rendu
 * (pas de lien mort).
 */
export const WHATSAPP_CANAL_URL = "";

/** URL de la chaîne si elle en est une, sinon null : l'appelant ne rend rien. */
export function lienWhatsApp(url: string = WHATSAPP_CANAL_URL): string | null {
  return /^https:\/\/(www\.)?whatsapp\.com\/channel\/[A-Za-z0-9]+$/.test(url) ? url : null;
}
