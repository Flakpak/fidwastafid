import { headers } from "next/headers";

/**
 * Script JSON-LD portant le nonce du CSP (lot SEO-8). Le nonce est posé par
 * le middleware dans l'en-tête de requête `x-nonce`. `<` est échappé : une
 * valeur ne doit jamais pouvoir fermer la balise script.
 */
export async function JsonLd({ donnees }: { donnees: unknown }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const json = JSON.stringify(donnees).replace(/</g, "\\u003c");
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: json }} />;
}
