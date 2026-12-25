# SCW-1 — Essai de lecture depuis Paris (Scaleway), 26/12/2026

But : savoir si notre robot signé est accepté depuis la France par quatre enseignes. **Résultat : non mesuré.** La tâche Scaleway s'est
interrompue avant de démarrer ; aucune enseigne n'a été contactée. Branche d'essai, jamais fusionnée.

Un seul lancement, de 00:10:57 à 00:12:07 (Paris) : run GitHub 51862323288, code figé en 83a12f3.

| Lecture | État Scaleway | Code de sortie | Signification |
|---|---|---|---|
| pays (`/cdn-cgi/trace`) | `interrupted`, raison `technical_error` | aucun | le programme n'a rendu aucun code |
| Marjane, Marjane Mall, Duga, Acima | non lancées | — | arrêt avant toute enseigne |

## Prouvé

- Les droits actuels suffisent pour créer, lancer, suivre et supprimer une tâche à `fr-par` : aucun refus 401 ou 403.
- Le contrôle de la clé du robot a réussi avant l'essai. La clé privée n'a pas quitté GitHub.
- Tâche supprimée : l'API, relue deux fois après l'essai, ne liste plus aucune tâche à ce nom.
- L'API n'a donné ni heure de démarrage ni code de sortie. L'exécution a été suivie 13,7 s ; l'essai entier a duré 19 s, suppression comprise.

## Non prouvé

- Le pays vu par Cloudflare, et la réponse des quatre enseignes.
- La cause de l'interruption. Scaleway définit `technical_error` comme « An internal platform issue occurred »
  (<https://www.scaleway.com/en/docs/serverless-jobs/concepts/>). Un réglage de notre tâche (taille, stockage, image de Docker Hub) n'est pas exclu.
  L'API fournit aussi un champ `error_message` : le script ne l'affichait pas, c'est un oubli.
- La durée entre le lancement et l'envoi : il n'y a pas eu d'envoi constaté.
- Même un 200 sur robots.txt n'aurait pas prouvé que les pages produits passent.

## Réglages

140 mvCPU, 256 Mo, 1 000 Mio de stockage, 0 nouvelle tentative, 2 minutes au plus, aucune planification, `node:22-alpine` fixée par empreinte.
L'API ne documente pas de taille minimale ; 140 mvCPU et 256 Mo viennent de l'exemple officiel de Scaleway pour Terraform.
Le programme a tourné dans cette même image, avec ces limites de processeur et de mémoire, sur le poste et sans réseau (codes 70 et 60 obtenus).

Coût estimé : 0 €. La facturation suit la durée d'exécution, et aucun démarrage n'a été constaté. Part gratuite des Jobs, par compte et par mois :
200 000 vCPU-s et 400 000 Go-s (<https://www.scaleway.com/en/pricing/serverless/>).

## Choix faits par rapport à la demande

- Une redirection n'est suivie que si elle mène encore à `/robots.txt` ; une troisième redirection rend 30.
- Signature expirée après une première redirection : code 60, car une demande est déjà partie.
- `SCW_ACCESS_KEY` n'est pas utilisé : l'API demande seulement la clé secrète.
- L'essai du dépôt `bot-2.test.mjs` a été adapté, sur cette branche, au nouveau script du workflow.
- Scaleway annonce garder 60 jours l'historique des exécutions, donc peut-être les en-têtes signés de cette exécution, expirés après 5 minutes.
