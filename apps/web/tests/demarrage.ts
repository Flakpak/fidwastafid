/**
 * DATA-4b : (1) STOCKAGE_IMAGES inconnu fait refuser le démarrage (avant : erreur seulement au premier accès image) ;
 * (2) /api/sante décrit la base utilisée et le stockage sans exposer d'adresse ni de secret.
 */
import assert from "node:assert/strict";
import { verifierStockageAuDemarrage } from "../src/instrumentation-node.js";
import { baseUtilisee, stockageUtilise } from "../src/lib/etatSante.js";

const sorties: number[] = [];
const sortir = (c: number) => void sorties.push(c);
const erreurs: string[] = [];
const ancien = console.error;
console.error = (...a: unknown[]) => void erreurs.push(a.join(" "));

for (const ok of [undefined, "", "supabase", "disque"]) {
  verifierStockageAuDemarrage({ STOCKAGE_IMAGES: ok }, sortir);
}
assert.deepEqual(sorties, [], "valeurs admises : aucun refus");
assert.throws(() => verifierStockageAuDemarrage({ STOCKAGE_IMAGES: "s3" }, sortir), /STOCKAGE_IMAGES inconnu/);
assert.deepEqual(sorties, [1], "valeur inconnue : sortie en code 1");
assert.ok(erreurs.some((e) => e.includes("DÉMARRAGE REFUSÉ") && e.includes("s3")));
console.error = ancien;

assert.equal(baseUtilisee("postgres://fws_web:secret@172.30.21.10:5432/fidwastafid"), "serveur");
assert.equal(baseUtilisee("postgres://u:p@db.aswbuzvpiskpcaznxhjb.supabase.co:5432/postgres"), "supabase");
assert.equal(baseUtilisee("postgres://u:p@aws-0-eu-west-3.pooler.supabase.com:5432/postgres"), "supabase");
assert.equal(baseUtilisee("postgres://u:p@localhost:5432/x"), "autre");
assert.equal(baseUtilisee(undefined), "autre");
assert.equal(baseUtilisee("pas une url"), "autre");
assert.equal(stockageUtilise({ STOCKAGE_IMAGES: "disque" }), "disque");
assert.equal(stockageUtilise({}), "supabase");
console.log("démarrage et état de santé : essais réussis");
