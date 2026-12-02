// Contenu exclu à l'insertion (lot de nettoyage du 02/12/2026). Aucun réseau.
import { CAS_CONTENU_EXCLU } from "@fidwastafid/schemas";
import { creerFiltreExclusion, EXEMPLES_EXCLUS } from "../_lib/exclusionInsertion.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

console.log("Mêmes cas que le site et public.contenu_exclu");
for (const c of CAS_CONTENU_EXCLU) {
  const f = creerFiltreExclusion();
  check(`${c.titre} (${c.categorie ?? "-"}${c.origine ? `, ${c.origine}` : ""}) → ${c.exclu ? "écarté" : "inséré"}`,
    f.ecarter({ titre: c.titre, rayon: c.origine ?? null, categorie: c.categorie }) === c.exclu);
}

console.log("Log du run");
const f = creerFiltreExclusion();
check("aucun exclu → ligne à 0", f.lignes().length === 1 && f.lignes()[0].includes(" 0 deal"));
for (let i = 0; i < 7; i++) f.ecarter({ titre: `Vin rouge ${i}`, rayon: null, categorie: "Alimentaire" });
f.ecarter({ titre: "Gamelle pour chien", rayon: "accessoires-pour-chiens-1", categorie: "Autre" });
const lignes = f.lignes();
check("nombre compté", f.nombre === 7 && lignes[0].includes("7 deal(s)"));
check(`${EXEMPLES_EXCLUS} exemples au plus, avec le terme`, lignes.length === 1 + EXEMPLES_EXCLUS && lignes[1] === "   - Vin rouge 0 (vin)");

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
