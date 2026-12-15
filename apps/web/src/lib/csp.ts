/**
 * Politique CSP de production (nonce par requête, jamais 'unsafe-inline').
 * MESURE-1 : Cloudflare Web Analytics — script (`static.cloudflareinsights.com`) dans
 * `script-src`, envoi des mesures (`cloudflareinsights.com`) dans `connect-src`. Rien d'autre.
 */
export function construireCsp(nonce: string): string {
  return `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://static.cloudflareinsights.com;
    style-src 'self' 'nonce-${nonce}';
    img-src 'self' data: blob:;
    font-src 'self';
    connect-src 'self' https://challenges.cloudflare.com https://cloudflareinsights.com;
    frame-src 'self' https://challenges.cloudflare.com;
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
  `
    .replace(/\s{2,}/g, " ")
    .trim();
}
