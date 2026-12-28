# MALL-1 — Marjane Mall : accès de notre robot depuis Paris (28/12/2026)

Branche d'étude `audit/scw-2`, jamais fusionnée. Lecture seule, robot déclaré et signé, un seul lancement, aucune relance.

**Résultat : refusé. Marjane Mall bloque toujours notre robot dès robots.txt (403). Aucune offre n'a pu être lue ni comptée.**

## Accès

Étape mall-1, run 52388166742, code figé en `1b85950`, de 21:21 à 21:23 UTC (22:21 à 22:23 à Paris).

| Ordre | Adresse | Code | Contenu | Ray ID |
|---|---|---|---|---|
| 1 | fidwastafid.com/robots.txt | 200 | vrai robots.txt | `a7139e58fec5d6f2-CDG` |
| 2 | fidwastafid.com/robot (témoin) | 200 | la vraie page | `a7139f0c5e1b6fae-CDG` |
| 3 | www.marjanemall.ma/robots.txt | **403** | « Sorry, you have been blocked », 4 550 octets | `a7139fba4f41d093-CDG` (21:23:03 UTC) |
| – | accueil, `/telephone-objets-connectes`, `/tv-son-photo` | **non demandés** | arrêt au premier refus | – |

Une seule demande vers Marjane Mall, sur 15 permises. Rien vers api.marjanemall.ma ni marjane.ma.

## Type de refus (tableau de SCW-4)

- Titre « Attention Required! | Cloudflare », page modèle de Cloudflare.
- Codes 1005, 1006, 1007, 1008, 1009, 1010, 1015, 1020 : tous absents. Aucun mot de région. Aucun défi (pas de `cf-mitigated`), pas de `retry-after`.
- En-têtes utiles : `server: cloudflare`, `cache-control: private, max-age=0, no-store, no-cache, must-revalidate, post-check=0, pre-check=0`,
  `referrer-policy: same-origin`, `x-frame-options: SAMEORIGIN`.
- Sens : **règle de pare-feu du site**. La condition exacte n'est visible que par Marjane Mall, avec le Ray ID.

| Date | Lieu | robots.txt |
|---|---|---|
| 23/12 | GitHub | 403 (indiqué par Kamel) |
| 26/12 | Paris | 403, ni région ni défi (SCW-1, page non gardée) |
| 28/12, 22:23 | Paris | 403, « Sorry, you have been blocked » |

Le témoin a réussi une demi-minute plus tôt, depuis le même lieu : la demande est bien formée.

L'outil public cité par Kamel recevait 200 vers 22:20, France comprise. Le site n'est donc pas fermé à tout le monde, ni à tout le pays. Ce qui nous distingue
de cet outil (robot déclaré, signature, réseau de Scaleway ou autre) n'est pas départagé ici.

## Offres

Étapes 2 et 3 non faites, comme prévu en cas de refus : aucun produit lu, aucune estimation. Derniers chiffres connus, début décembre (SRC-HT-0) : 52 offres
sur 3 pages, dont 25 vendues par Marjane ou MARJANEMALL. Ils sont anciens et ne valent pas preuve pour aujourd'hui.

## Non prouvé

- La condition de la règle : robot, signature, réseau de l'hébergeur ou adresse.
- Que le refus soit définitif : une seule lecture ce jour ; les trois essais connus sont tous des 403.
- Le résultat de l'outil public : non revérifié ici.
- Le contenu actuel de robots.txt, et donc les pages permises à notre robot.
- Le nombre d'offres, les vendeurs, les stocks et la qualité des prix barrés à ce jour.

## Pour aller plus loin

Demander à Marjane Mall d'admettre le robot signé, avec le Ray ID ci-dessus. Une même demande peut couvrir marjane.ma (SCW-4), si c'est la même équipe.
Changer d'identité, d'adresse ou d'hébergeur serait un contournement.

## Nettoyage

Tâche Scaleway supprimée, bucket vide : confirmés à la fin du run. Page chiffrée dans le run ; copies en clair supprimées du poste.
