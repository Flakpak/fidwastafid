// Coupe le réseau (DATA-3a, parité) : toute connexion sortante vers autre chose que la machine locale est refusée
// et signalée. Aucune requête vers une enseigne, ni depuis le code A, ni depuis le code B, ni depuis le serveur d'essai.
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
    throw new Error(`réseau coupé (parité DATA-3a) : ${hote}`);
  }
  return original.apply(this, args);
};
