// SRC-5 (temporaire, retiré avant la fusion) — récupération brute en lecture seule par le client signé du robot.
// Aucune analyse ici : les corps sont enregistrés dans l'artefact et lus hors ligne.
// Règles : robots.txt avant tout (client), 1 requête / 2 s / hôte, 40 requêtes au plus par site (domaine enregistré,
// passages précédents compris via `prior`), GET seulement, arrêt du site au premier 401/403/429 ou refus robots.txt.
// Jamais de proxy, de changement de User-Agent, de résolution de défi ni de désactivation de la vérification TLS.
import { mkdirSync, writeFileSync, appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { creerClient, RefusRobots } from "../../packages/robot/client.mjs";

const PLAN = JSON.parse(readFileSync(process.env.PLAN ?? "scripts/audit/tmp-src-5-plan.json", "utf8"));
const SORTIE = process.env.SORTIE ?? "src5-sortie";
mkdirSync(join(SORTIE, "corps"), { recursive: true });
const JOURNAL = join(SORTIE, "journal.jsonl");
const MAX = 40;
const cle = (u) => {
  const p = new URL(u).hostname.split(".");
  return p.slice(p.length > 2 && ["co", "com", "org", "net"].includes(p.at(-2)) ? -3 : -2).join(".");
};
class Budget extends Error {}
const compte = new Map(Object.entries(PLAN.prior ?? {}));
const client = creerClient({
  cleSignature: process.env.WEB_BOT_AUTH_PRIVATE_KEY ?? "",
  delaiMinMs: 2000,
  observateur: {
    avant(url) {
      const c = cle(url), n = compte.get(c) ?? 0;
      if (n >= MAX) throw new Budget(`budget de ${MAX} requêtes épuisé pour ${c}`);
      compte.set(c, n + 1);
    },
    apres(url, r) { appendFileSync(JOURNAL, JSON.stringify({ t: new Date().toISOString(), url, ...r }) + "\n"); },
  },
});

let n = 0;
const groupes = new Map();
for (const it of PLAN.fetch) {
  const o = new URL(it.url).origin;
  (groupes.get(o) ?? groupes.set(o, []).get(o)).push(it);
}
for (const o of PLAN.robots ?? []) if (!groupes.has(o)) groupes.set(o, []);
const bilan = [];
async function site(origine, items) {
  const r = await client.regles(origine);
  const hote = new URL(origine).hostname;
  const fichRobots = `${String(++n).padStart(3, "0")}-${hote}-robots.txt`;
  writeFileSync(join(SORTIE, "corps", fichRobots), r.contenu ?? `INJOIGNABLE ${r.injoignable}`);
  bilan.push({ url: `${origine}/robots.txt`, statut: r.contenu !== undefined ? 200 : r.injoignable, fichier: fichRobots });
  if (r.contenu === undefined) return;
  // Crawl-delay déclaré dans robots.txt (groupe * ou FidwastafidBot) : respecté s'il dépasse 2 s.
  const cd = Math.max(0, ...[...r.contenu.matchAll(/crawl-delay\s*:\s*(\d+(?:\.\d+)?)/gi)].map((m) => Number(m[1])));
  for (const it of items) {
    if (cd > 2) await new Promise((ok) => setTimeout(ok, (cd - 2) * 1000));
    try {
      const res = await client.requeter(it.url, { method: "GET", headers: { Accept: it.accept ?? "text/html,application/xhtml+xml,*/*;q=0.8" }, signal: AbortSignal.timeout(30_000) });
      const entetes = {}; res.headers.forEach((v, k) => (entetes[k] = v));
      const corps = (await res.text()).slice(0, 3_000_000);
      const f = `${String(++n).padStart(3, "0")}-${hote}.txt`;
      writeFileSync(join(SORTIE, "corps", f), corps);
      writeFileSync(join(SORTIE, "corps", f + ".meta.json"), JSON.stringify({ url: it.url, statut: res.status, entetes }, null, 1));
      bilan.push({ url: it.url, statut: res.status, fichier: f, octets: corps.length });
      console.log(res.status, it.url);
      if ([401, 403, 429].includes(res.status)) { console.log(`ARRÊT ${origine} : ${res.status}`); return; }
    } catch (e) {
      const raison = e instanceof RefusRobots ? `refus robots.txt (${e.raison})` : e instanceof Budget ? e.message : (e?.cause?.code ?? e?.message);
      bilan.push({ url: it.url, statut: raison });
      console.log("ERREUR", it.url, raison);
      if (e instanceof RefusRobots || e instanceof Budget) continue;
    }
  }
}
const file = [...groupes.entries()];
await Promise.all(Array.from({ length: 6 }, async () => { while (file.length) { const [o, i] = file.shift(); await site(o, i); } }));
writeFileSync(join(SORTIE, "bilan.json"), JSON.stringify({ requetes: Object.fromEntries(compte), bilan }, null, 1));
console.log("requêtes par site :", JSON.stringify(Object.fromEntries(compte)));
