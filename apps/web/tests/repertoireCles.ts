// Répertoire de clés du robot (CONTRAT-V1 §3, 45ᵉ et 64ᵉ amendements, lots
// BOT-1a et BOT-2). Aucun réseau : la route est appelée directement. Les
// signatures sont vérifiées ici avec node:crypto et la clé publique, sans le code signataire.
import { createHash, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { GET } from "../src/app/.well-known/http-message-signatures-directory/route.js";

let echecs = 0;
function check(nom: string, condition: boolean) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

type Jwk = { kty: string; crv: string; x: string };
/** Empreinte JWK (RFC 7638, membres requis d'une clé OKP : RFC 8037 A.3). */
const empreinte = (k: Jwk) => createHash("sha256").update(JSON.stringify({ crv: k.crv, kty: k.kty, x: k.x })).digest("base64url");

/** Signature du répertoire vérifiée pour fidwastafid.com, avec la clé `cle`. */
function signatureValide(cle: Jwk, entree: string, signature: string): boolean {
  const params = entree.replace(/^sig1=/, "");
  const base = `"@authority";req: fidwastafid.com\n"@signature-params": ${params}`;
  return verify(null, Buffer.from(base), createPublicKey({ key: { ...cle }, format: "jwk" }), Buffer.from(signature.replace(/^sig1=:|:$/g, ""), "base64"));
}

/** Appelle la route avec cette valeur du secret ; rend la réponse et tout ce qui a été journalisé. */
function appeler(cle: string | undefined) {
  const journal: string[] = [];
  const { warn, error, log } = console;
  console.warn = console.error = (...a: unknown[]) => void journal.push(a.map(String).join(" "));
  if (cle === undefined) delete process.env.WEB_BOT_AUTH_PRIVATE_KEY;
  else process.env.WEB_BOT_AUTH_PRIVATE_KEY = cle;
  try {
    return { res: GET(), journal };
  } finally {
    Object.assign(console, { warn, error, log });
    delete process.env.WEB_BOT_AUTH_PRIVATE_KEY;
  }
}
const TYPE = "application/http-message-signatures-directory+json";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const prive = JSON.stringify(privateKey.export({ format: "jwk" }));
const pub = publicKey.export({ format: "jwk" }) as unknown as Jwk;

console.log("Répertoire de clés — signé à chaque requête");
{
  const avant = Math.floor(Date.now() / 1000);
  const { res, journal } = appeler(prive);
  const entree = res.headers.get("signature-input")!;
  const corps = (await res.json()) as { keys: Jwk[] };
  const nombre = (nom: string) => Number(entree.match(new RegExp(`;${nom}=(\\d+)`))?.[1]);
  check("statut 200, type attendu, jamais en cache", res.status === 200 && res.headers.get("content-type") === TYPE && res.headers.get("cache-control") === "no-store");
  check("clé publique calculée depuis le secret ; kty, crv et x seulement", corps.keys.length === 1 && corps.keys[0]!.x === pub.x && Object.keys(corps.keys[0]!).sort().join() === "crv,kty,x");
  check("signature valide pour fidwastafid.com avec la clé publiée", signatureValide(corps.keys[0]!, entree, res.headers.get("signature")!));
  check('composant "@authority";req, étiquette du répertoire, keyid = empreinte', entree.startsWith('sig1=("@authority";req);') && entree.includes('tag="http-message-signatures-directory"') && entree.includes(`keyid="${empreinte(pub)}"`) && entree.includes('alg="ed25519"'));
  check("created = maintenant, expires = created + 300 s", nombre("created") >= avant && nombre("created") <= avant + 2 && nombre("expires") - nombre("created") === 300);
  const b = appeler(prive).res;
  const nonce = (t: string) => t.match(/nonce="([^"]+)"/)?.[1];
  check("deux appels : deux nonces, deux signatures, toutes deux valides", nonce(entree) !== nonce(b.headers.get("signature-input")!) && res.headers.get("signature") !== b.headers.get("signature") && signatureValide(pub, b.headers.get("signature-input")!, b.headers.get("signature")!));
  check("rien au journal", journal.length === 0);
}

console.log("\nRépertoire de clés — secret invalide");
const d = (JSON.parse(prive) as { d: string }).d;
for (const [nom, cle] of [["vide", ""], ["illisible", `{"kty":"OKP","d":"${d}"`], ["clé publique seule", JSON.stringify(pub)], ["autre type de clé", '{"kty":"oct","k":"AAAA"}'], ["null", "null"]] as const) {
  const { res, journal } = appeler(cle);
  check(`${nom} : 503, sans clé ni ancienne signature, jamais en cache`, res.status === 503 && !res.headers.has("signature") && (await res.text()) === "" && res.headers.get("cache-control") === "no-store");
  check(`${nom} : signalé au journal sans citer le secret`, journal.length === 1 && !journal[0]!.includes(d) && !journal[0]!.includes("{"));
}

console.log("\nRépertoire de clés — transition, secret absent : ancienne réponse statique");
{
  const texte = readFileSync(new URL("../src/app/.well-known/http-message-signatures-directory/repertoire.json", import.meta.url), "utf8");
  const r = JSON.parse(texte) as { keys: Jwk[]; keyid: string; signature_input: string; signature: string };
  const { res, journal } = appeler(undefined);
  check("fichier : une clé, seulement kty, crv et x (jamais d)", r.keys.length === 1 && Object.keys(r.keys[0]!).sort().join() === "crv,kty,x" && !texte.includes('"d"'));
  check("200, en-têtes et corps du fichier", res.status === 200 && res.headers.get("content-type") === TYPE && res.headers.get("signature-input") === r.signature_input && res.headers.get("signature") === r.signature && (await res.text()) === JSON.stringify({ keys: r.keys }));
  check("signature statique valide pour fidwastafid.com", r.keyid === empreinte(r.keys[0]!) && signatureValide(r.keys[0]!, r.signature_input, r.signature));
  check("avertissement au journal", journal.length === 1 && journal[0]!.includes("WEB_BOT_AUTH_PRIVATE_KEY absent"));
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
