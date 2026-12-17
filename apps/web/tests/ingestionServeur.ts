/**
 * Serveur HTTP d'essai de l'API d'ingestion (DATA-3a) : mêmes fichiers de route que Next, appelés par de vraies
 * requêtes HTTP (jeton, horodatage, nonce, signature). Sert à la suite d'essais et à la parité (workflow temporaire).
 * Jamais déployé : la production sert ces routes par Next.
 */
import { createServer, type Server } from "node:http";
import { Readable } from "node:stream";
import * as runs from "../src/app/api/v1/ingestion/runs/route.js";
import * as runsJour from "../src/app/api/v1/ingestion/runs/jour/route.js";
import * as depots from "../src/app/api/v1/ingestion/runs/[run]/depots/route.js";
import * as echecs from "../src/app/api/v1/ingestion/runs/[run]/echecs/route.js";
import * as bilan from "../src/app/api/v1/ingestion/runs/[run]/bilan/route.js";
import * as etapes from "../src/app/api/v1/ingestion/runs/[run]/etapes/[etape]/route.js";
import * as depot from "../src/app/api/v1/ingestion/depots/[id]/route.js";
import * as image from "../src/app/api/v1/ingestion/deals/[publicId]/image/route.js";
import * as description from "../src/app/api/v1/ingestion/deals/[publicId]/description/route.js";
import * as verifications from "../src/app/api/v1/ingestion/verifications/route.js";
import * as sourcesRetirees from "../src/app/api/v1/ingestion/sources-retirees/[source]/route.js";
import * as series from "../src/app/api/v1/ingestion/series/route.js";
import * as autres from "../src/app/api/v1/ingestion/autres/route.js";

type Module = Record<string, (request: Request, contexte?: { params: Promise<Record<string, string>> }) => Promise<Response>>;
const racine = "/api/v1/ingestion";
const table: [RegExp, Module, string[]][] = [
  [/^\/runs$/, runs as unknown as Module, []],
  [/^\/runs\/jour$/, runsJour as unknown as Module, []],
  [/^\/runs\/([^/]+)\/depots$/, depots as unknown as Module, ["run"]],
  [/^\/runs\/([^/]+)\/echecs$/, echecs as unknown as Module, ["run"]],
  [/^\/runs\/([^/]+)\/bilan$/, bilan as unknown as Module, ["run"]],
  [/^\/runs\/([^/]+)\/etapes\/([^/]+)$/, etapes as unknown as Module, ["run", "etape"]],
  [/^\/depots\/([^/]+)$/, depot as unknown as Module, ["id"]],
  [/^\/deals\/([^/]+)\/image$/, image as unknown as Module, ["publicId"]],
  [/^\/deals\/([^/]+)\/description$/, description as unknown as Module, ["publicId"]],
  [/^\/verifications$/, verifications as unknown as Module, []],
  [/^\/sources-retirees\/([^/]+)$/, sourcesRetirees as unknown as Module, ["source"]],
  [/^\/series$/, series as unknown as Module, []],
  [/^\/autres$/, autres as unknown as Module, []],
];

export function demarrerServeur(port = 0): Promise<{ serveur: Server; base: string }> {
  const serveur = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const chemin = url.pathname.startsWith(racine) ? url.pathname.slice(racine.length) : null;
      const trouve = chemin === null ? null : table.map(([re, mod, noms]) => ({ m: re.exec(chemin), mod, noms })).find((x) => x.m);
      const methode = req.method ?? "GET";
      const handler = trouve?.mod[methode];
      if (!trouve || !trouve.m || !handler) {
        res.statusCode = 404;
        res.end("{}");
        return;
      }
      const params = Object.fromEntries(trouve.noms.map((n, i) => [n, decodeURIComponent((trouve.m as RegExpExecArray)[i + 1] ?? "")]));
      const entetes = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") entetes.set(k, v);
      const avecCorps = methode !== "GET" && methode !== "HEAD";
      const request = new Request(`http://localhost${req.url}`, {
        method: methode,
        headers: entetes,
        ...(avecCorps ? { body: Readable.toWeb(req) as unknown as ReadableStream, duplex: "half" } : {}),
      } as RequestInit);
      const reponse = await handler(request, { params: Promise.resolve(params) });
      res.statusCode = reponse.status;
      reponse.headers.forEach((v, k) => res.setHeader(k, v));
      res.setHeader("Connection", "close"); // réponse anticipée (corps refusé) : pas de réutilisation de la connexion
      res.end(Buffer.from(await reponse.arrayBuffer()));
      req.resume();
    } catch (err) {
      console.error("serveur d'essai :", err);
      res.statusCode = 500;
      res.end("{}");
    }
  });
  return new Promise((resolve) => serveur.listen(port, "127.0.0.1", () => resolve({ serveur, base: `http://127.0.0.1:${(serveur.address() as { port: number }).port}${racine}` })));
}

// Lancement direct (parité) : PORT, DATABASE_URL via INGESTION_DATABASE_URL, INGESTION_CLE_SIGNATURE, INGESTION_ACTIVE=on.
if (process.argv[1]?.endsWith("ingestionServeur.ts")) {
  const { base } = await demarrerServeur(Number(process.env.PORT ?? 3911));
  console.log(`serveur d'essai de l'ingestion : ${base}`);
}
