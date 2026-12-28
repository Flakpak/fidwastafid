// SEC-AUTO-2, partie B : lecture du scan externe, rapports nmap simulés (adresses de documentation).
import test from "node:test";
import assert from "node:assert/strict";
import { juger, rapport, code } from "../scan-ports.mjs";
import { muette } from "../securite.mjs";

const xml = ({ ports = [], reste = 0, etatReste = "filtered", fini = true, hotes = 1 }) =>
  `<nmaprun><scaninfo type="syn"/>${`<host><status state="up"/><address addr="192.0.2.7" addrtype="ipv4"/><ports>${reste ? `<extraports state="${etatReste}" count="${reste}"><extrareasons/></extraports>` : ""}${ports.map(([p, e]) => `<port protocol="tcp" portid="${p}"><state state="${e}" reason="x"/><service name="s"/></port>`).join("")}</ports></host>`.repeat(hotes)}<runstats>${fini ? '<finished time="1" exit="success"/>' : ""}</runstats></nmaprun>`;
const temoin = xml({ ports: [[443, "open"]] });
const v = (cible, avant = temoin, apres = temoin) => juger({ cible, temoinAvant: avant, temoinApres: apres });

test("aucun port ouvert, témoin vu : valable, code 0", () => {
  const r = v(xml({ reste: 65535 }));
  assert.equal(code(r), 0);
  assert.match(rapport(r), /Ports ouverts : aucun$/m);
});
test("ports fermés détaillés et filtrés comptés ensemble", () => assert.equal(code(v(xml({ reste: 65533, ports: [[22, "closed"], [80, "filtered"]] }))), 0));
test("443 ouvert sur le serveur : signalé comme les autres", () => {
  const r = v(xml({ reste: 65533, ports: [[8080, "open"], [443, "open"]] }));
  assert.equal(code(r), 1);
  assert.match(rapport(r), /PORTS OUVERTS : 443, 8080/);
});
test("témoin non vu, avant ou après, ou absent : NON VALABLE, jamais « aucun »", () => {
  const ferme = xml({ ports: [[443, "filtered"]] });
  for (const r of [v(xml({ reste: 65535 }), ferme), v(xml({ reste: 65535 }), temoin, ferme), v(xml({ reste: 65535 }), null)]) {
    assert.equal(code(r), 2);
    assert.match(rapport(r), /NON VALABLE/);
    assert.doesNotMatch(rapport(r), /Ports ouverts : aucun$/m);
  }
});
test("scan interrompu, incomplet, sans hôte, absent ou non concluant : NON VALABLE", () => {
  for (const c of [xml({ reste: 65535, fini: false }), xml({ reste: 65000 }), xml({ hotes: 0 }), null, xml({ reste: 65535, etatReste: "unfiltered" })]) assert.equal(code(v(c)), 2);
});
test("port ouvert annoncé même si le témoin manque", () => assert.equal(code(v(xml({ reste: 65534, ports: [[22, "open"]] }), null)), 1));
test("jamais d'adresse ; IPv6 toujours annoncé comme non testé", () => {
  for (const c of [xml({ reste: 65535 }), xml({ reste: 65534, ports: [[22, "open"]] }), xml({ reste: 5 }), null]) {
    assert.doesNotMatch(rapport(v(c)), /\d+\.\d+\.\d+\.\d+|addr/);
    assert.match(rapport(v(c)), /^IPv6 non testé de l'extérieur$/m);
  }
});
test("scan muet : 8 jours, pas avant ; une seule alerte ; fin à la reprise ; jamais réussi = alerte", () => {
  const T = "2026-12-01T00:00:00Z";
  const m = (jours, alerteOuverte, derniereReussite = T) => muette({ derniereReussite, maintenant: new Date(Date.parse(T) + jours * 86400e3).toISOString(), alerteOuverte, seuilH: 192 }).action;
  assert.equal(m(7.9, false), "aucune");
  assert.equal(m(8.1, false), "alerte");
  assert.equal(m(8.1, true), "aucune");
  assert.equal(m(1, true), "fin");
  assert.equal(m(1, false, null), "alerte");
});
