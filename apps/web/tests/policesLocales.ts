// Polices locales (POLICES-1) : plus aucun téléchargement de police à la construction. Contrôles : aucune référence au
// chargeur Google de next/font dans le code du dépôt ; chaque fichier de src/fonts est un woff2 décrit dans le README avec son
// SHA-256 exact ; chaque chemin cité par les modules de polices existe ; une licence OFL par famille. Aucun réseau.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

let echecs = 0;
function check(nom: string, condition: boolean) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const racine = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const polices = join(racine, "apps/web/src/fonts");
// l'aiguille est assemblée ici pour que ce fichier ne se désigne pas lui-même
const interdit = ["next", "font", "google"].join("/");

console.log("Aucune référence au chargeur Google de next/font");
const EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|css)$/;
const IGNORES = new Set(["node_modules", ".next", ".git", "dist", "coverage"]);
function parcourir(dossier: string, sortie: string[]): string[] {
  for (const nom of readdirSync(dossier)) {
    if (IGNORES.has(nom)) continue;
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) parcourir(chemin, sortie);
    else if (EXT.test(nom)) sortie.push(chemin);
  }
  return sortie;
}
const fichiers = [...parcourir(join(racine, "apps"), []), ...parcourir(join(racine, "packages"), []), join(racine, "package.json")];
const fautifs = fichiers.filter((f) => readFileSync(f, "utf8").includes(interdit)).map((f) => f.slice(racine.length + 1));
check(`${fichiers.length} fichiers de code parcourus, aucune référence (${fautifs.join(", ") || "aucune"})`, fautifs.length === 0 && fichiers.length > 100);

console.log("Fichiers de polices et README");
const readme = readFileSync(join(polices, "README.md"), "utf8");
const woff2 = readdirSync(polices).filter((f) => f.endsWith(".woff2")).sort();
check("25 fichiers woff2 dans src/fonts", woff2.length === 25);
let hashOk = 0, tailleOk = 0, magieOk = 0, decritOk = 0;
for (const f of woff2) {
  const octets = readFileSync(join(polices, f));
  const ligne = readme.split("\n").find((l) => l.includes(`\`${f}\``)) ?? "";
  if (ligne) decritOk++;
  if (ligne.includes(`\`${createHash("sha256").update(octets).digest("hex")}\``)) hashOk++;
  if (new RegExp(`\\|\\s*${octets.length}\\s*\\|`).test(ligne)) tailleOk++;
  if (octets.subarray(0, 4).toString("latin1") === "wOF2") magieOk++;
}
check("chaque fichier est décrit dans le README", decritOk === woff2.length);
check("le SHA-256 du README est celui du fichier", hashOk === woff2.length);
check("la taille du README est celle du fichier", tailleOk === woff2.length);
check("chaque fichier est un woff2 (signature wOF2)", magieOk === woff2.length);
const lignesReadme = readme.split("\n").filter((l) => /`[a-z0-9-]+\.woff2`/.test(l)).length;
check("le README ne décrit aucun fichier absent", lignesReadme === woff2.length);

console.log("Chemins cités par les modules de polices");
const modules = ["apps/web/src/app/polices-base.ts", "apps/web/src/app/polices.ts", "apps/web/src/app/ar/polices.ts"];
let chemins = 0;
const manquants: string[] = [];
for (const m of modules) {
  const dossier = join(racine, m, "..");
  for (const c of readFileSync(join(racine, m), "utf8").matchAll(/path:\s*"([^"]+)"/g)) {
    chemins++;
    if (!existsSync(resolve(dossier, c[1]!))) manquants.push(c[1]!);
  }
}
check(`${chemins} chemins cités, aucun fichier manquant (${manquants.join(", ") || "aucun"})`, chemins === 33 && manquants.length === 0);

console.log("Licences");
for (const famille of ["Anton", "Alexandria", "IBM-Plex-Sans-Arabic", "Scheherazade-New"]) {
  const f = join(polices, `OFL-${famille}.txt`);
  const texte = existsSync(f) ? readFileSync(f, "utf8") : "";
  check(`licence OFL de ${famille} (copyright et texte)`, texte.includes("SIL OPEN FONT LICENSE Version 1.1") && /^Copyright/m.test(texte));
}

if (echecs > 0) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
