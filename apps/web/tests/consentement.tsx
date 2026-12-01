import { mock } from "node:test";
import { JSDOM } from "jsdom";

/**
 * Bandeau cookies (lot EV-1a) : HTML du serveur, puis HYDRATATION réelle dans un
 * DOM. Le défaut corrigé n'apparaissait qu'à l'hydratation : après un refus, le
 * bandeau rendu par le serveur restait dans la page, boutons sans effet.
 */
const dom = new JSDOM("<!doctype html><html><body><div id='racine'></div></body></html>", { url: "https://fidwastafid.com/" });
const { window } = dom;
globalThis.window = window as unknown as typeof globalThis.window;
globalThis.document = window.document;
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
globalThis.HTMLElement = window.HTMLElement;
globalThis.Event = window.Event as unknown as typeof globalThis.Event;
(globalThis as unknown as { self: unknown }).self = window;
(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Envoi = { type: "pageview"; url: string };
const mesure: { filtre: (e: Envoi) => Envoi | null } = { filtre: (e) => e };
let montages = 0;
mock.module("@vercel/analytics/next", {
  namedExports: {
    Analytics: ({ beforeSend }: { beforeSend: (e: Envoi) => Envoi | null }) => {
      mesure.filtre = beforeSend;
      montages++;
      return null;
    },
  },
});

const { act, createElement } = await import("react");
const { renderToString } = await import("react-dom/server");
const { hydrateRoot } = await import("react-dom/client");
const { Consentement } = await import("../src/components/Consentement.js");
const { EVENEMENT_OUVRIR_CONSENTEMENT, lireConsentement } = await import("../src/lib/consentement.js");

let pass = 0;
let fail = 0;
function check(label: string, condition: boolean) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

/** Le HTML du serveur : `window` absent, comme en production. */
function htmlServeur(): string {
  const w = globalThis.window;
  // @ts-expect-error — simulation du serveur.
  delete globalThis.window;
  try {
    return renderToString(createElement(Consentement));
  } finally {
    globalThis.window = w;
  }
}
const racine = window.document.getElementById("racine")!;
const etat: { demonter: () => void } = { demonter: () => {} };
/** Chargement complet : HTML serveur puis hydratation. Renvoie les erreurs d'hydratation. */
async function charger(): Promise<unknown[]> {
  etat.demonter();
  const erreurs: unknown[] = [];
  racine.innerHTML = htmlServeur();
  await act(async () => {
    const r = hydrateRoot(racine, createElement(Consentement), { onRecoverableError: (e) => erreurs.push(e) });
    etat.demonter = () => act(() => r.unmount());
  });
  return erreurs;
}
const bandeau = () => racine.querySelector("[role=dialog]") !== null;
const cliquer = (texte: string) =>
  act(async () => {
    const b = [...racine.querySelectorAll("button")].find((x) => x.textContent === texte);
    if (!b) throw new Error(`bouton « ${texte} » absent`);
    b.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
const gerer = () => act(async () => void window.dispatchEvent(new window.Event(EVENEMENT_OUVRIR_CONSENTEMENT)));
const ENVOI: Envoi = { type: "pageview", url: "https://fidwastafid.com/" };

console.log("\nBandeau cookies — refus");
check("serveur : aucun bandeau dans le HTML", !htmlServeur().includes("dialog"));
check("première visite : bandeau affiché, hydratation propre", (await charger()).length === 0 && bandeau());
await cliquer("Refuser");
check("« Refuser » ferme le bandeau", !bandeau());
check("refus enregistré", lireConsentement()?.finalites.mesureAudience === false);
const erreurs = await charger();
check("refus puis rechargement : bandeau absent, hydratation propre", !bandeau() && erreurs.length === 0);
check("refus : mesure jamais montée", montages === 0);
await charger();
check("deuxième rechargement : toujours absent", !bandeau());

console.log("\nBandeau cookies — changement de choix");
await gerer();
check("lien « Cookies » : bandeau rouvert", bandeau());
await cliquer("Refuser");
check("« Refuser » ferme encore le bandeau", !bandeau());
await gerer();
await cliquer("Accepter");
check("acceptation : bandeau fermé, mesure montée", !bandeau() && montages > 0);
check("acceptation : envoi permis", mesure.filtre(ENVOI) === ENVOI);
await charger();
check("acceptation puis rechargement : bandeau absent, choix conservé", !bandeau() && lireConsentement()?.finalites.mesureAudience === true);
await gerer();
await cliquer("Refuser");
check("acceptation puis refus : script déjà chargé, plus aucun envoi", mesure.filtre(ENVOI) === null);
const avant = montages;
await charger();
check("puis rechargement : bandeau absent, mesure non montée", !bandeau() && montages === avant);

console.log("\nBandeau cookies — cas limites");
window.localStorage.setItem("fid_consentement", JSON.stringify({ version: 1, finalites: { mesureAudience: true } }));
await charger();
check("version périmée : choix redemandé, aucune mesure", bandeau() && montages === avant);
const poser = window.Storage.prototype.setItem;
window.localStorage.clear();
window.Storage.prototype.setItem = () => {
  throw new Error("stockage refusé");
};
await charger();
await cliquer("Refuser");
check("stockage indisponible : « Refuser » ferme quand même", !bandeau() && montages === avant);
window.Storage.prototype.setItem = poser;

etat.demonter();
console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
