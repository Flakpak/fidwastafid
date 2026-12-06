// Répertoire de clés du robot (CONTRAT-V1 §3, quarante-cinquième amendement,
// lot BOT-1a). Aucun réseau : la route est appelée directement.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { GET } from "../src/app/.well-known/http-message-signatures-directory/route.js";

let echecs = 0;
function check(nom: string, condition: boolean) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

/** Empreinte JWK (RFC 7638, membres requis d'une clé OKP : RFC 8037 A.3). */
const empreinte = (k: { crv: string; kty: string; x: string }) =>
  createHash("sha256").update(JSON.stringify({ crv: k.crv, kty: k.kty, x: k.x })).digest("base64url");

console.log("Répertoire de clés — fichier publié");
const texte = readFileSync(new URL("../src/app/.well-known/http-message-signatures-directory/repertoire.json", import.meta.url), "utf8");
const r = JSON.parse(texte) as {
  keys: { kty: string; crv: string; x: string }[];
  keyid: string;
  signature_input: string;
  signature: string;
  autorite: string;
};
const cle = r.keys[0]!;
check("JWK Set : une clé, seulement kty, crv et x (jamais d)", r.keys.length === 1 && Object.keys(cle).sort().join() === "crv,kty,x" && !texte.includes('"d"'));
check("Ed25519 (OKP)", cle.kty === "OKP" && cle.crv === "Ed25519");
check("keyid = empreinte JWK de la clé publiée", r.keyid === empreinte(cle));
const params = r.signature_input.replace(/^sig1=/, "");
check(
  'tag http-message-signatures-directory, composant "@authority";req',
  params.startsWith('("@authority";req);') && params.includes('tag="http-message-signatures-directory"') && params.includes(`keyid="${r.keyid}"`),
);
const base = `"@authority";req: ${r.autorite}\n"@signature-params": ${params}`;
const signature = Buffer.from(r.signature.replace(/^sig1=:|:$/g, ""), "base64");
const publique = createPublicKey({ key: { ...cle }, format: "jwk" });
check("signature du répertoire valide pour fidwastafid.com", r.autorite === "fidwastafid.com" && verify(null, Buffer.from(base), publique, signature));
const expires = Number(params.match(/expires=(\d+)/)?.[1]) * 1000;
// Échéance de la signature pré-calculée : renouveler (nouvelle clé, lot dédié) avant qu'elle n'expire.
check(
  `signature du répertoire valable encore plus de 30 jours (échéance ${new Date(expires).toISOString().slice(0, 10)})`,
  expires - Date.now() > 30 * 86_400_000,
);

console.log("\nRépertoire de clés — réponse de la route");
const res = GET();
check("statut 200", res.status === 200);
check("type application/http-message-signatures-directory+json", res.headers.get("content-type") === "application/http-message-signatures-directory+json");
check("en-têtes Signature-Input et Signature du fichier", res.headers.get("signature-input") === r.signature_input && res.headers.get("signature") === r.signature);
const corps = (await res.json()) as { keys: unknown[] };
check("corps : JWK Set publié, rien d'autre", JSON.stringify(corps) === JSON.stringify({ keys: r.keys }));

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
