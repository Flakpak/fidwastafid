// interrupteur.mjs — SEC-AUTO-2, amendement 71 : interrupteur unique des mises à jour automatiques (variable GitHub MAJ_AUTO).
//   absente ou vide     jamais activé : les nouveaux mécanismes sont ARRÊTÉS (état livré) ; SEC-AUTO-1 (amendement 62) continue
//   MARCHE              tout est actif
//   ARRET AAAA-MM-JJ    TOUT est suspendu, SEC-AUTO-1 compris, avec un rappel chaque jour. Date dépassée : reste suspendu, rappel plus fort
//   autre valeur        illisible : comme ARRET, avec alerte
export function interrupteur(valeur, maintenant) {
  const v = String(valeur ?? "").trim();
  const jour = maintenant.slice(0, 10);
  if (v === "") return { etat: "jamais activé", nouveaux: false, existants: true, message: null };
  if (v === "MARCHE") return { etat: "marche", nouveaux: true, existants: true, message: null };
  const date = /^ARRET (\d{4}-\d{2}-\d{2})$/.exec(v)?.[1];
  const valide = date && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
  const arret = (etat, message) => ({ etat, nouveaux: false, existants: false, message });
  if (!valide) return arret("illisible", "🛑 **Interrupteur des mises à jour illisible** : tout est suspendu. Valeurs admises pour MAJ_AUTO : MARCHE, ou ARRET suivi d'une date de fin (AAAA-MM-JJ).");
  const fr = date.split("-").reverse().join("/");
  if (jour > date) return arret("arrêt, date dépassée", `🛑 **Mises à jour automatiques TOUJOURS suspendues, alors que la date de fin (${fr}) est passée.** Rien ne reprend seul : remettre MARCHE, ou fixer une nouvelle date.`);
  return arret("arrêt", `⏸️ **Mises à jour automatiques suspendues jusqu'au ${fr}**, correctifs de sécurité compris.`);
}
