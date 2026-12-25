// SCW-2, sur le poste seulement : node scripts/audit/scw-2/dechiffrer.mjs <dossier du run> <clé privée> <dossier de sortie hors dépôt>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dechiffrer } from "./chiffre.mjs";

const [, , source, cle, sortie] = process.argv;
const privee = readFileSync(cle, "utf8");
mkdirSync(sortie, { recursive: true });
let n = 0;
for (const f of readdirSync(source)) {
  if (f.endsWith(".enc") && f.startsWith("corps-")) {
    writeFileSync(join(sortie, f.replace(/\.enc$/, ".txt")), dechiffrer(privee, readFileSync(join(source, "cle-du-run.txt"), "utf8"), readFileSync(join(source, f))));
    n++;
  } else if (/^(meta-|corps-)/.test(f)) writeFileSync(join(sortie, f), readFileSync(join(source, f)));
}
console.log(`${n} page(s) déchiffrée(s)`);
