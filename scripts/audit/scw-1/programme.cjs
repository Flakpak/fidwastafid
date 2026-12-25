// SCW-1 : lu par essai.mjs et passé tel quel à « node -e » dans la tâche Scaleway. Aucune dépendance, aucune sortie
// écrite : seul le code de sortie parle. Le caractère dollar est interdit ici (Scaleway remplace ses variables dans les arguments).
const { LECTURE, DEPART, SIGNES, EXPIRE } = process.env;
const DELAI_MS = Number(process.env.DELAI_MS || 30000);
const PAUSE_MS = Number(process.env.PAUSE_MS || 2000);

/** Code de sortie d'une réponse qui n'est pas une redirection. */
function juger(statut, entetes, corps) {
  if (LECTURE === "pays") {
    const pays = statut === 200 ? /^loc=([A-Z]{2})\s*(?:\n|\r)/m.exec(corps + "\n") : null;
    return pays ? (pays[1] === "FR" ? 10 : 11) : 12;
  }
  if (statut === 200) return /^[ \t\uFEFF]*user-agent[ \t]*:/im.test(corps) ? 20 : 21;
  if (statut === 403) {
    if (/challenge/i.test(entetes.get("cf-mitigated") || "") || /<title>Just a moment|cf-chl-|challenge-platform\/h\//i.test(corps)) return 41;
    return /dans votre r[ée]gion|not available in your region|<title>Access Restricted/i.test(corps) ? 40 : 42;
  }
  if (statut === 429) return 43;
  if (statut >= 500) return 50;
  if (statut >= 400) return 44;
  return statut >= 300 ? 30 : 21;
}

async function lire() {
  const signes = JSON.parse(SIGNES); // hôte admis : en-têtes déjà signés pour lui
  let url = new URL(DEPART);
  for (let suivies = 0; ; suivies++) {
    // 70 seulement si rien n'est parti ; 5 s de marge pour le trajet.
    if (Date.now() / 1000 >= Number(EXPIRE) - 5) return suivies === 0 ? 70 : 60;
    const res = await fetch(url, { headers: signes[url.host], redirect: "manual", signal: AbortSignal.timeout(DELAI_MS) });
    const vers = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get("location") : null;
    if (!vers) return juger(res.status, res.headers, await res.text());
    await res.body?.cancel();
    let cible;
    try {
      cible = new URL(vers, url);
    } catch {
      return 30;
    }
    // Même protocole, hôte prévu, et toujours robots.txt : jamais une autre page.
    if (suivies >= 2 || cible.protocol !== new URL(DEPART).protocol || !Object.hasOwn(signes, cible.host) || cible.pathname !== new URL(DEPART).pathname) return 30;
    url = cible;
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
}
// Une seconde laissée aux connexions pour se fermer : une sortie immédiate pourrait fausser le code.
const finir = (code) => {
  process.exitCode = code;
  setTimeout(() => process.exit(code), 1000).unref();
};
lire().then(finir, () => finir(60));
