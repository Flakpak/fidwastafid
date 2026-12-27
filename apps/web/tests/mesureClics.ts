/** Règles pures de la mesure des clics côté navigateur (CLICS-1) : type de page, filtres lus dans l'adresse, provenance, appareil. */
import { attributsClic, contextePage, provenanceVisite, typeAppareil, typePage } from "../src/lib/mesureClics.js";

let ko = 0;
function check(libelle: string, recu: unknown, attendu: unknown) {
  const ok = JSON.stringify(recu) === JSON.stringify(attendu);
  if (!ok) ko++;
  console.log(`${ok ? "  ok  -" : "FAIL  -"} ${libelle}${ok ? "" : ` — ${JSON.stringify(recu)}`}`);
}
check(
  "type de page",
  ["/", "/categorie/mode", "/enseigne/marjane", "/bons-plans", "/bons-plans/soldes-hiver", "/prix/air-fryer", "/ar", "/deal/x-abc", "/guides", "/arabe"].map(typePage),
  ["accueil", "categorie", "enseigne", "bons_plans", "bons_plans", "prix", "arabe", "fiche", "autre", "autre"]
);
check("filtres de l'accueil", contextePage("/", "?ville=Rabat&type=en_ligne&tri=score&q=%20tv%20"), {
  page: "accueil", langue: "fr", filtres: { ville: "Rabat", type: "en_ligne" }, tri: "score", recherche: "tv",
});
check("catégorie lue dans le chemin, onglet d'un événement, langue arabe", [
  contextePage("/categorie/maison", "").filtres, contextePage("/bons-plans/ramadan", "?filtre=meilleures-promos").filtres, contextePage("/ar", "").langue,
], [{ categorie: "maison" }, { page: "meilleures-promos" }, "ar"]);
check("recherche très longue coupée avant l'envoi", contextePage("/", `?q=${"a".repeat(900)}`).recherche?.length, 200);
check("provenance : domaine seul, sans www ni chemin", provenanceVisite("https://www.google.com/search?q=secret", "").provenance, "google.com");
check("provenance : application Android, directe", [provenanceVisite("android-app://com.whatsapp/", "").provenance, provenanceVisite("", "")], ["com.whatsapp", { utm: {} }]);
check("campagne", provenanceVisite("", "?utm_source=facebook&utm_medium=post&utm_campaign=soldes&fbclid=IwAR0").utm, { source: "facebook", medium: "post", campaign: "soldes" });
check("appareil", [typeAppareil(360, true), typeAppareil(820, true), typeAppareil(1280, false)], ["mobile", "tablette", "ordinateur"]);
check("attributs du lien", attributsClic("carte", "abc"), { "data-clic": "carte", "data-clic-offre": "abc" });
if (ko) process.exit(1);
