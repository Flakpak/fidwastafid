#!/usr/bin/env node
// scan-ports.mjs — lecture des rapports nmap du scan externe (SEC-AUTO-2, partie B). Aucune dépendance, aucun réseau.
//   scan-ports.mjs --cible cible.xml --temoin-avant a.xml --temoin-apres b.xml
// N'affiche que des numéros de ports : jamais l'adresse, jamais une ligne brute de nmap.
// Code 0 : scan valable, aucun port ouvert ; 1 : port ouvert ; 2 : scan NON VALABLE (jamais « bon »).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PORTS = 65535;
export const PORT_TEMOIN = 443;

/** Rapport XML de nmap (une seule adresse) → ports ouverts, total des ports classés, fin normale ou non. */
export function lire(xml) {
  const fini = /<finished\b[^>]*\bexit="success"/.test(xml);
  const hotes = (xml.match(/<host[\s>]/g) || []).length;
  const etats = [...xml.matchAll(/<port protocol="tcp" portid="(\d+)"><state state="([a-z|]+)"/g)].map((m) => ({ port: Number(m[1]), etat: m[2] }));
  const restes = [...xml.matchAll(/<extraports state="([a-z|]+)" count="(\d+)"/g)].map((m) => ({ etat: m[1], nombre: Number(m[2]) }));
  // tout état qui n'est ni « closed » ni « filtered » compte comme ouvert (open, open|filtered, unfiltered)
  const ferme = (e) => e === "closed" || e === "filtered";
  return {
    fini,
    hotes,
    total: etats.length + restes.reduce((n, r) => n + r.nombre, 0),
    ouverts: etats.filter((e) => !ferme(e.etat)).map((e) => e.port).sort((a, b) => a - b),
    resteDouteux: restes.some((r) => !ferme(r.etat)),
  };
}

export function juger({ cible, temoinAvant, temoinApres }) {
  const raisons = [];
  for (const [nom, xml] of [["avant", temoinAvant], ["après", temoinApres]]) {
    const t = xml ? lire(xml) : null;
    if (!t || !t.fini || t.hotes !== 1 || !t.ouverts.includes(PORT_TEMOIN)) raisons.push(`témoin (${nom} le scan) : port ${PORT_TEMOIN} du site public non vu ouvert`);
  }
  const c = cible ? lire(cible) : null;
  if (!c) raisons.push("rapport du serveur absent");
  else {
    if (!c.fini) raisons.push("scan du serveur interrompu");
    if (c.hotes !== 1) raisons.push(`scan du serveur : ${c.hotes} adresse(s) au lieu d'une`);
    if (c.total !== PORTS) raisons.push(`scan du serveur : ${c.total} ports classés sur ${PORTS}`);
    if (c.resteDouteux) raisons.push("scan du serveur : état de ports non concluant");
  }
  // un port vu ouvert est annoncé même si le scan n'est pas valable
  return { valable: raisons.length === 0, raisons, ouverts: c?.ouverts ?? [] };
}

export function rapport(v) {
  const lignes = [`Scan IPv4 : ${v.valable ? `valable (${PORTS} ports TCP ; témoin : port ${PORT_TEMOIN} du site public vu ouvert avant et après)` : "NON VALABLE"}`];
  for (const r of v.raisons) lignes.push(`- ${r}`);
  if (v.ouverts.length) lignes.push(`PORTS OUVERTS : ${v.ouverts.join(", ")}`);
  else lignes.push(v.valable ? "Ports ouverts : aucun" : "Ports ouverts : aucune conclusion");
  lignes.push("IPv6 non testé de l'extérieur");
  return lignes.join("\n");
}
export const code = (v) => (v.ouverts.length ? 1 : v.valable ? 0 : 2);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const o = {};
  for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
  const lireFichier = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
  const v = juger({ cible: lireFichier(o.cible), temoinAvant: lireFichier(o["temoin-avant"]), temoinApres: lireFichier(o["temoin-apres"]) });
  console.log(rapport(v));
  process.exit(code(v));
}
