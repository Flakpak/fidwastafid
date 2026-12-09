import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { query } from "@fidwastafid/db";
import { TAGS, revaliderTags, tagsDeals } from "../../../lib/cacheDonnees.js";

/**
 * POST /api/revalidate — VOLONTAIREMENT hors /api/v1 (CONTRAT-V1 §4, la
 * liste d'endpoints du contrat est fermée) : route d'infrastructure au même
 * titre que le pipeline qui écrit directement en base, ou la route proxy
 * /img/deals/[publicId] — jamais consommée par le client web/mobile, jamais
 * soumise aux mêmes garanties de stabilité que le contrat public. Appelée
 * uniquement par le workflow GitHub Actions du cron quotidien (Phase 7B),
 * après la chaîne scraping/insertion, pour que le contenu frais soit
 * immédiatement pris en compte plutôt que d'attendre une expiration de
 * cache naturelle.
 */
export const runtime = "nodejs";

/**
 * Comparaison en temps constant du jeton — jamais un `===` (le temps de
 * comparaison d'une chaîne fuit sa longueur/son préfixe correct par timing).
 * Les deux valeurs sont d'abord hachées en SHA-256 (taille fixe, 32 octets)
 * avant `timingSafeEqual` : celui-ci lève une exception si les deux buffers
 * n'ont pas la même longueur, ce qui arriverait systématiquement pour un
 * jeton fourni de mauvaise longueur — le hachage préalable élimine cette
 * fuite en ramenant toujours la comparaison à deux buffers de même taille.
 */
function tokensMatch(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<NextResponse> {
  const expected = process.env.REVALIDATE_TOKEN;
  const provided = request.headers.get("x-revalidate-token");

  // Config manquante côté serveur = jamais un accès permissif par défaut ;
  // un jeton absent côté appelant est rejeté de la même façon (401 dans les
  // deux cas, aucune distinction observable de l'extérieur).
  if (!expected || !provided || !tokensMatch(provided, expected)) {
    return NextResponse.json({ error: "Jeton invalide." }, { status: 401 });
  }

  // Lot CPU-1 : les pages HTML sont rendues à chaque requête (nonce CSP) —
  // revalider leurs chemins ne servait à rien. Ce qui est en cache, ce sont
  // les données publiques (Data Cache) et les sitemaps (CDN), sous des tags :
  // seuls ceux des deals touchés depuis le run précédent sont invalidés
  // (fiche, enseigne, catégorie), plus l'accueil et les sitemaps, jamais tout
  // le site. Fenêtre de 25 h : le run est quotidien, une heure de marge.
  // Une écriture qui suivrait cet appel (ex. expiration des deals disparus,
  // plus loin dans le workflow) apparaît à l'échéance du cache (1 h au plus).
  const touches = await query<{ public_id: string }>(
    "select public_id from deals where updated_at >= now() - interval '25 hours'"
  );
  const tags = revaliderTags([TAGS.accueil, TAGS.sitemap, ...(await tagsDeals(touches.map((t) => t.public_id)))]);

  return NextResponse.json({ ok: true, dealsTouches: touches.length, tagsRevalides: tags.length });
}
