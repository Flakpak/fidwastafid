// Parité DATA-3b — préchargement des processus du pipeline (NODE_OPTIONS=--import).
//  1. réseau coupé : toute connexion sortante vers autre chose que la machine locale est refusée et signalée ;
//  2. tout ce qui était destiné à une enseigne est envoyé au serveur local d'enseignes (/h/<hôte>/<chemin>) ;
//  3. PARITE_ACCEL > 1 : les attentes de 200 ms à 5 s sont raccourcies et Date.now accéléré d'autant, depuis une même
//     origine (PARITE_T0) pour tous les processus : les durées « virtuelles » restent celles d'un vrai run.
import net from "node:net";

const LOCAUX = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);
const original = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const o = args[0];
  let hote;
  if (o && typeof o === "object") hote = o.path ? "socket-local" : (o.host ?? "localhost");
  else if (typeof o === "number") hote = typeof args[1] === "string" ? args[1] : "localhost";
  else hote = "socket-local";
  if (hote !== "socket-local" && !LOCAUX.has(hote)) {
    process.stderr.write(`[RESEAU-COUPE] connexion refusée vers ${hote}\n`);
    throw new Error(`réseau coupé (parité DATA-3b) : ${hote}`);
  }
  return original.apply(this, args);
};

const port = process.env.PARITE_ENS_PORT;
if (port) {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = (entree, init) => {
    const url = new URL(typeof entree === "string" ? entree : (entree.url ?? String(entree)));
    if (LOCAUX.has(url.hostname)) return fetchOriginal(entree, init);
    return fetchOriginal(`http://127.0.0.1:${port}/h/${url.hostname}${url.pathname}${url.search}`, init);
  };
}

const accel = Number(process.env.PARITE_ACCEL ?? 1);
if (accel > 1) {
  const t0 = Number(process.env.PARITE_T0);
  const maintenant = Date.now.bind(Date);
  Date.now = () => t0 + (maintenant() - t0) * accel;
  const st = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms, ...a) => st(f, typeof ms === "number" && ms >= 200 && ms <= 5000 ? Math.ceil(ms / accel) : ms, ...a);
}
