/** RETOUR-FIL-1 — règles pures de la liste gardée (src/lib/retourListe.ts) et votes par lots (src/lib/mesVotes.ts). */
import assert from "node:assert/strict";
import { MES_VOTES_MAX_IDS } from "@fidwastafid/schemas";
import { lireMesVotes } from "../src/lib/mesVotes.js";
import {
  DUREE_LISTE_MS,
  LISTES_MAX,
  PREFIXE_STOCKAGE,
  adresseListe,
  estListePaginee,
  garderListe,
  heureGardee,
  relireListe,
} from "../src/lib/retourListe.js";

/** Stockage en mémoire ; `place` : nombre de caractères acceptés. */
class Stockage {
  valeurs = new Map<string, string>();
  constructor(readonly place = Infinity) {}
  get length() {
    return this.valeurs.size;
  }
  key(i: number) {
    return [...this.valeurs.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.valeurs.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    const autres = [...this.valeurs].reduce((n, [c, x]) => n + (c === k ? 0 : x.length), 0);
    if (autres + v.length > this.place) throw new Error("QuotaExceededError");
    this.valeurs.set(k, v);
  }
  removeItem(k: string) {
    this.valeurs.delete(k);
  }
}
const T = 1_800_000_000_000;
const texte = (d: unknown): d is string => typeof d === "string";
const liste = (id: string, donnees = "x", adresse = "/") => ({ id, adresse, repere: { id: "abc", haut: 12.5 }, donnees });

// adresse : même forme depuis le routeur et depuis la barre du navigateur
assert.equal(adresseListe("/", ""), "/");
assert.equal(adresseListe("/", "?q=air%20fryer&tri=score"), adresseListe("/", "q=air+fryer&tri=score"));
assert.notEqual(adresseListe("/", "?tri=score"), adresseListe("/", ""));

// aller-retour, adresse, âge
const s = new Stockage();
assert.equal(garderListe(s, liste("a"), T), true);
assert.deepEqual(relireListe(s, "a", "/", T + DUREE_LISTE_MS, texte), liste("a"));
assert.equal(heureGardee(s, "a"), T);
assert.equal(relireListe(s, "a", "/", T + DUREE_LISTE_MS + 1, texte), null, "plus de 30 minutes");
assert.equal(relireListe(s, "a", "/", T - 1, texte), null, "horloge reculée");
assert.equal(relireListe(s, "a", "/?tri=score", T, texte), null, "autre adresse");
assert.equal(relireListe(s, "b", "/", T, texte), null, "identifiant inconnu");
assert.equal(relireListe(s, "a", "/", T, (d): d is number => typeof d === "number"), null, "données d'une autre forme");

// illisible
for (const v of ["", "n'importe quoi", `${T}|{`, `${T}|null`, `${T}|{"adresse":"/"}`, `{"adresse":"/","donnees":"x"}`]) {
  s.valeurs.set(`${PREFIXE_STOCKAGE}z`, v);
  assert.equal(relireListe(s, "z", "/", T, texte), null, v);
}
s.valeurs.set(`${PREFIXE_STOCKAGE}z`, `${T}|{"adresse":"/","donnees":"x","repere":{"id":3}}`);
assert.equal(relireListe(s, "z", "/", T, texte)!.repere, null, "repère illisible : la liste revient quand même");

// cinq listes au plus, les plus récentes ; une autre clé du site n'est jamais touchée
const cinq = new Stockage();
cinq.setItem("autre", "1");
for (let i = 0; i < 8; i++) garderListe(cinq, liste(`l${i}`), T + i);
garderListe(cinq, liste("l4"), T + 20);
garderListe(cinq, liste("l8"), T + 21);
assert.deepEqual([...cinq.valeurs.keys()].sort(), ["autre", ...["l4", "l5", "l6", "l7", "l8"].map((x) => PREFIXE_STOCKAGE + x)].sort());
assert.equal(LISTES_MAX, 5);

// plein : les anciennes listes cèdent la place ; trop petit : refus, et l'ancienne version de la liste disparaît
const petit = new Stockage(400);
garderListe(petit, liste("a", "y".repeat(200)), T);
assert.equal(garderListe(petit, liste("b", "y".repeat(200)), T + 1), true);
assert.deepEqual([...petit.valeurs.keys()], [`${PREFIXE_STOCKAGE}b`]);
assert.equal(garderListe(petit, liste("b", "y".repeat(500)), T + 2), false);
assert.equal(petit.length, 0);

// forme d'une liste paginée
const deal = { publicId: "abcdefghij", titre: "t", prixPromo: 1, score: 0 };
assert.ok(estListePaginee({ deals: [deal], curseur: null }));
for (const d of [null, 3, {}, { deals: [], curseur: null }, { deals: [null], curseur: null }, { deals: [deal] }, { deals: [{ ...deal, titre: 1 }], curseur: "c" }]) {
  assert.ok(!estListePaginee(d), JSON.stringify(d));
}

// votes : lots de MES_VOTES_MAX_IDS au plus ; un lot en échec reste inconnu, jamais « non voté »
const ids = Array.from({ length: MES_VOTES_MAX_IDS * 2 + 5 }, (_, i) => `id${i}`);
const tailles: number[] = [];
globalThis.fetch = (async (url: string) => {
  const lot = new URL(url, "http://x.test").searchParams.get("ids")!.split(",");
  tailles.push(lot.length);
  return lot.includes("id60") ? new Response(null, { status: 500 }) : Response.json({ votes: { id1: "chaud" } });
}) as typeof fetch;
const votes = await lireMesVotes(ids);
assert.deepEqual(tailles, [50, 50, 5]);
assert.equal(votes.id1, "chaud");
assert.equal(votes.id2, null);
assert.ok(!("id60" in votes) && "id104" in votes);
assert.deepEqual(await lireMesVotes([]), {});

console.log("  ok  - liste gardée (adresse, 30 minutes, cinq listes, stockage plein ou illisible), votes par lots");
