import type { Client } from "@fidwastafid/robot";
import { assertPublicUrl, readLimited, SsrfGuardError } from "./ssrf.js";
import { extractImageUrl } from "./ogImage.js";

/**
 * Récupération de l'image d'un deal depuis son `lien` (route d'admin
 * image-depuis-lien, lot BOT-1b) : tout passe par le client du robot
 * (./robot.ts). Interdit par robots.txt : rien n'est demandé. 403, 429, page
 * de défi ou toute autre réponse de blocage : arrêt immédiat, aucune nouvelle
 * tentative sous une autre forme. Les messages sont ceux de la route avant le
 * lot, inchangés.
 */
export const MESSAGES = {
  lienNonAutorise: "Lien non autorisé.",
  page: "Impossible de récupérer la page du lien.",
  ogAbsent: "Aucune image trouvée sur la page (og:image absent).",
  image: "Image introuvable ou invalide.",
} as const;

export type ResultatImage = { ok: true; image: Buffer } | { ok: false; message: string };

const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

/** Réponse de blocage : tout statut hors 2xx (403, 429, 503…) ou défi signalé par l'en-tête de Cloudflare. */
export function estBlocage(res: Response): boolean {
  return !res.ok || res.headers.has("cf-mitigated");
}

/** Page de défi servie en 200 (script de défi Cloudflare). */
const PAGE_DEFI = /\/cdn-cgi\/challenge-platform\/|_cf_chl_opt/;

const echec = (message: string): ResultatImage => ({ ok: false, message });

export async function recupererImageDepuisLien(
  lien: string,
  client: Client,
  opts: { timeoutMs?: number } = {}
): Promise<ResultatImage> {
  const timeoutMs = opts.timeoutMs ?? FETCH_TIMEOUT_MS;

  let html: string;
  try {
    // Garde SSRF avant toute requête, robots.txt compris.
    await assertPublicUrl(lien);
    const res = await client.requeter(lien, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(timeoutMs) });
    if (estBlocage(res)) {
      await res.body?.cancel();
      return echec(MESSAGES.page);
    }
    html = (await readLimited(res, MAX_HTML_BYTES)).toString("utf-8");
  } catch (err) {
    if (err instanceof SsrfGuardError) return echec(MESSAGES.lienNonAutorise);
    return echec(MESSAGES.page); // RefusRobots compris : robots.txt l'interdit, rien n'a été demandé
  }
  if (PAGE_DEFI.test(html)) return echec(MESSAGES.page);

  const imageUrl = extractImageUrl(html, lien);
  if (!imageUrl) return echec(MESSAGES.ogAbsent);

  try {
    await assertPublicUrl(imageUrl);
    const res = await client.requeter(imageUrl, { headers: { Accept: "image/*" }, signal: AbortSignal.timeout(timeoutMs) });
    const contentType = res.headers.get("content-type") ?? "";
    if (estBlocage(res) || !contentType.startsWith("image/")) {
      await res.body?.cancel();
      return echec(MESSAGES.image);
    }
    return { ok: true, image: await readLimited(res, MAX_IMAGE_BYTES) };
  } catch (err) {
    if (err instanceof SsrfGuardError) return echec(MESSAGES.lienNonAutorise);
    return echec(MESSAGES.image);
  }
}
