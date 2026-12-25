# SCW-1 — Essai de lecture depuis Paris (Scaleway), 26/12/2026

But : savoir si notre robot signé est accepté depuis la France par quatre enseignes. Branche d'essai, jamais fusionnée.

**Résultat (second lancement) : depuis la France, Marjane et Duga répondent 200 avec un vrai robots.txt. Marjane Mall et Acima refusent toujours (403).**

## Second lancement, 26/12/2026, de 00:20:18 à 00:22:51 (Paris)

Run GitHub 51863378776, code figé en 76d971e. Accord de Kamel pour continuer malgré l'incident Scaleway encore ouvert.
Heures de Paris. Pour Scaleway, tout code différent de 0 donne l'état `failed` et la raison `exited_with_error` : c'est ici le fonctionnement attendu.

| Tâche | Lancée à | Démarrée après | Exécution | État, raison | Message d'erreur | Code | Signification |
|---|---|---:|---:|---|---|---:|---|
| neutre A (réglages inchangés) | 00:20:54 | 4,6 s | 4 s | `failed`, `exited_with_error` | aucun | 10 | la plateforme exécute la tâche |
| pays | 00:21:12 | 4,3 s | 7 s | idem | aucun | 10 | **France** |
| Marjane | 00:21:28 | 7,9 s | 8 s | idem | aucun | **20** | 200, vrai robots.txt |
| Marjane Mall | 00:21:49 | 3,1 s | 6 s | idem | aucun | **42** | 403, ni page de région ni défi |
| Duga | 00:22:03 | 2,9 s | 9 s | idem | aucun | **20** | 200, vrai robots.txt |
| Acima | 00:22:22 | 3,5 s | 12 s | idem | aucun | **42** | 403, ni page de région ni défi |

A a rendu le code 10 : B, C et D n'ont pas été lancées. Aucun code 70, donc aucune relance. L'API confirme, deux fois, qu'il ne reste aucune tâche d'essai.

### Prouvé

- Cloudflare voit la tâche en France.
- **Marjane** : le même robot signé est refusé depuis GitHub (page « Accès non disponible dans votre région », 25/12, 23:24) et accepté depuis Paris une heure
  plus tard. Le refus ne vise donc pas l'identité du robot ; il dépend de l'origine, comme la page l'annonce.
- **Duga** : robots.txt accessible depuis Paris, avec notre signature.

### Non prouvé

- Qu'une page produit passe : seul robots.txt a été lu. Son contenu n'a pas été gardé ; on ne sait pas ce qu'il autorise à notre robot.
- Que la région explique le changement de Duga : l'essai signé depuis GitHub date du 23/12, et l'essai du serveur (Allemagne) n'était pas signé.
- La raison du refus de Marjane Mall et d'Acima : la page n'a pas été gardée. La France ne suffit pas pour eux.
- Que ces réponses soient stables : une seule lecture par site.
- L'heure exacte de l'envoi : le programme ne rend qu'un code. L'envoi a lieu après le démarrage, soit au moins 2,9 à 7,9 s après le lancement.

### Comparaison avec l'incident Scaleway

Incident « [SERVERLESS-JOBS] [FR-PAR] », ouvert le 18/12, encore en surveillance le 26/12 à 00:17 (<https://stspg.io/4k88y4t51cdv>). Messages : exécutions
retardées (18/12), bloquées avant de démarrer à cause d'une surcharge (22/12), retour à la normale annoncé, cause toujours recherchée (23/12).

| Lancement | Heure | État | Message |
|---|---|---|---|
| premier | vers 00:11:45 | `interrupted`, `technical_error`, jamais démarrée | non affiché par le script |
| second, six tâches | 00:20:54 à 00:22:22 | toutes démarrées en moins de 8 s | aucun |

Les mêmes image, taille et stockage ont échoué puis réussi dix minutes plus tard : ces réglages ne sont pas en cause. Une panne passagère de la plateforme est
probable ; son lien avec l'incident n'est pas établi.

### Coût

46 s d'exécution, soit 6,4 vCPU-s et 11,5 Go-s : 0 € dans la part gratuite, moins de 0,0001 € sans elle.

### Écart

Le numéro d'empreinte de l'image n'est pas rendu par l'API pour une exécution. Sans effet : A désigne déjà l'image par son empreinte.

## Premier lancement : interrompu, rien mesuré

Un seul lancement, de 00:10:57 à 00:12:07 (Paris) : run GitHub 51862323288, code figé en 83a12f3.

| Lecture | État Scaleway | Code de sortie | Signification |
|---|---|---|---|
| pays (`/cdn-cgi/trace`) | `interrupted`, raison `technical_error` | aucun | le programme n'a rendu aucun code |
| Marjane, Marjane Mall, Duga, Acima | non lancées | — | arrêt avant toute enseigne |

### Prouvé au premier lancement

- Les droits actuels suffisent pour créer, lancer, suivre et supprimer une tâche à `fr-par` : aucun refus 401 ou 403.
- Le contrôle de la clé du robot a réussi avant l'essai. La clé privée n'a pas quitté GitHub.
- Tâche supprimée : l'API, relue deux fois après l'essai, ne liste plus aucune tâche à ce nom.
- L'API n'a donné ni heure de démarrage ni code de sortie. L'exécution a été suivie 13,7 s ; l'essai entier a duré 19 s, suppression comprise.

### Non prouvé au premier lancement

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
