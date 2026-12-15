import { headers } from "next/headers";
import { baliseMesure } from "../lib/mesureAudience.js";

/** Balise Cloudflare Web Analytics (MESURE-1), une seule fois dans le layout, avec le nonce de la CSP. */
export async function MesureAudience() {
  if (!process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN?.trim()) return null;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const balise = baliseMesure(process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN, nonce);
  if (!balise) return null;
  return <script defer {...balise} />;
}
