// REPRISE-1 : le délai par adresse s'applique-t-il à fetch ? Aucun site : DNS simulé, adresses de documentation (RFC 5737 et
// 3849) et boucle locale. À jouer dans un conteneur sans IPv6 :
//   docker run --rm --cap-add NET_ADMIN -v <dépôt>/packages/robot:/src:ro -v <ce dossier>:/e:ro node:22-alpine sh -c \
//     "apk add -q iproute2-tc; mkdir /robot; cp /src/*.mjs /src/package.json /robot/; cd /robot; npm i robots-parser@3.1.2;
//      tc qdisc add dev lo root netem delay 300ms; node /e/adresses-lentes.essai.mjs"
// 300 ms par paquet sur la boucle locale : la connexion répond après 600 ms.
import dns from "node:dns";
import http from "node:http";
import net from "node:net";

const LENT = [{ address: "127.0.0.1", family: 4 }, { address: "2001:db8::1", family: 6 }];
const MUET = [{ address: "192.0.2.1", family: 4 }, { address: "2001:db8::1", family: 6 }, { address: "192.0.2.2", family: 4 }, { address: "2001:db8::2", family: 6 }];
const vrai = dns.lookup;
dns.lookup = (h, o, cb) => (h === "lent.test" ? cb(null, LENT) : h === "muet.test" ? cb(null, MUET) : vrai(h, o, cb));
const serveur = http.createServer((_, r) => r.end("ok")).listen(0, "127.0.0.1");
await new Promise((r) => serveur.once("listening", r));
const { port } = serveur.address();
const essayer = async (nom, url) => {
  const t = Date.now();
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }).then((x) => `HTTP ${x.status}`, (e) => e.cause?.code ?? e.name);
  console.log(`${process.version} | ${net.getDefaultAutoSelectFamilyAttemptTimeout()} ms | ${nom} | ${r} | ${Date.now() - t} ms`);
  return r;
};
const jouer = async () => [await essayer("répond après 600 ms", `http://lent.test:${port}/`), await essayer("deux adresses muettes, sans IPv6", "http://muet.test/")];
net.setDefaultAutoSelectFamilyAttemptTimeout(250); // valeur de Node, avant le client du robot
const avant = await jouer();
await import("/robot/client.mjs"); // pose le nouveau réglage
const apres = await jouer();
serveur.close();
serveur.closeAllConnections();
const vert = avant[0] !== "HTTP 200" && apres[0] === "HTTP 200" && avant[1] === "ETIMEDOUT" && apres[1] === "ETIMEDOUT";
console.log(vert ? "✅ conforme" : "❌ non conforme");
process.exit(vert ? 0 : 1);
