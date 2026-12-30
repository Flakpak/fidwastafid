// Fausse API Scaleway, aucun réseau : une demande par site, un site muet n'arrête pas les autres, tâche supprimée.
import { generateKeyPairSync } from "node:crypto";
import { essai } from "../scw-1/essai.mjs";
import { LECTURES_PARIS, REGLAGES } from "./paris.mjs";
const codes = [10, 20, 60, 60, 20];
let existe = false;
let n = 0;
const departs = [];
const api = async (action, methode, chemin, corps) => {
  if (chemin.startsWith("/job-definitions?")) return { job_definitions: existe ? [{ id: "t", name: "fidwastafid-scw-1-essai" }] : [] };
  if (methode === "DELETE") return void (existe = false);
  if (chemin === "/job-definitions") return (existe = true), { id: "t" };
  departs.push(corps.environment_variables);
  return { job_runs: [{ id: "r", state: "succeeded", exit_code: codes[n++] }] };
};
const cleRobot = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
const b = await essai({ api, projet: "p", cleRobot, lectures: LECTURES_PARIS, reglages: REGLAGES, arret: () => null, horaire: () => false, dormir: async () => {} });
const ok = b.arret === null && b.supprimee === true && existe === false && departs.length === 5 && b.lectures.map((l) => l.code).join() === codes.join() && departs.slice(1).every((d) => d.DEPART.endsWith("/robots.txt") && d.NODE_OPTIONS === REGLAGES.NODE_OPTIONS);
console.log(ok ? "OK" : JSON.stringify(b, null, 1));
process.exit(ok ? 0 : 1);
