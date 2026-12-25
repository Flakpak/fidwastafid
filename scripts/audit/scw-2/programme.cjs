// SCW-2 : passé tel quel à « node -e » dans la tâche à Paris. Aucune clé ici : seulement des en-têtes déjà signés et des
// adresses de dépôt de courte durée. Rien n'est écrit en sortie. Le caractère dollar est interdit (Scaleway remplace ses variables).
const { DEMANDES, EXPIRE } = process.env;
const DELAI_MS = Number(process.env.DELAI_MS || 5000);
const LIMITE_MS = Number(process.env.LIMITE_MS || 25000);
const TAILLE_MAX = Number(process.env.TAILLE_MAX || 3000000);
const GARDES = ["content-type", "server", "cf-ray", "cf-mitigated", "cf-cache-status", "location", "date", "last-modified", "cache-control", "retry-after", "x-powered-by", "x-wp-total", "x-wp-totalpages"];

/** Corps lu jusqu'à la limite ; au-delà, coupé. */
async function corpsLimite(res) {
  const morceaux = [];
  let taille = 0;
  if (!res.body) return { corps: Buffer.alloc(0), coupe: false };
  for await (const m of res.body) {
    if (taille + m.length > TAILLE_MAX) {
      morceaux.push(Buffer.from(m).subarray(0, TAILLE_MAX - taille));
      return { corps: Buffer.concat(morceaux), coupe: true };
    }
    morceaux.push(Buffer.from(m));
    taille += m.length;
  }
  return { corps: Buffer.concat(morceaux), coupe: false };
}
async function deposer(adresse, fiche) {
  const res = await fetch(adresse, { method: "PUT", body: JSON.stringify(fiche), signal: AbortSignal.timeout(LIMITE_MS) });
  await res.body?.cancel();
  return res.ok;
}
/** 0 : tout lu ; 40 : site arrêté sur un refus ; 60 : site en erreur ; 61 : dépôt refusé ; 70 : signature expirée, rien envoyé ; 71 : expirée en cours. */
async function lire() {
  let faites = 0;
  for (const d of JSON.parse(DEMANDES)) {
    if (faites) await new Promise((r) => setTimeout(r, DELAI_MS));
    if (Date.now() / 1000 >= Number(EXPIRE) - 5) return faites ? 71 : 70;
    const fiche = { url: d.url, le: new Date().toISOString() };
    let arret = 0;
    faites++;
    try {
      const res = await fetch(d.url, { headers: d.entetes, redirect: "manual", signal: AbortSignal.timeout(LIMITE_MS) });
      fiche.statut = res.status;
      fiche.entetes = Object.fromEntries(GARDES.map((k) => [k, res.headers.get(k)]).filter(([, v]) => v !== null));
      if ([401, 403, 429].includes(res.status) || /challenge/i.test(res.headers.get("cf-mitigated") || "")) arret = 40;
      else if (res.status >= 500) arret = 60;
      const { corps, coupe } = await corpsLimite(res);
      Object.assign(fiche, { octets: corps.length, coupe, corps: corps.toString("base64") });
    } catch (err) {
      fiche.erreur = err?.name === "TimeoutError" ? "délai dépassé" : String(err?.cause?.code || err?.name);
      arret = arret || 60;
    }
    if (!(await deposer(d.depot, fiche))) return 61;
    if (arret) return arret;
  }
  return 0;
}
const finir = (code) => {
  process.exitCode = code;
  setTimeout(() => process.exit(code), 1000).unref();
};
lire().then(finir, () => finir(61));
