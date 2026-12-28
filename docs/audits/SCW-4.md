# SCW-4 — Marjane : qui refuse, quoi, et est-ce stable (28/12/2026)

Branche d'étude `audit/scw-2`, jamais fusionnée. Lecture seule, même robot déclaré et signé, même lieu (Paris). Un seul lancement, aucune relance.

**Résultat : deux refus différents en trois jours, tous deux rendus par Cloudflare pour Marjane. Le 26/12, un blocage de pare-feu sur l'accueil. Le 28/12, la page
« Accès non disponible dans votre région » dès robots.txt, pourtant accepté le 26/12. L'accès depuis Paris n'est donc pas stable.**

## Chronologie, Marjane depuis Paris

| Heure (UTC) | Adresse | Réponse | Ray ID | Source |
|---|---|---|---|---|
| 25/12, vers 23:21 | robots.txt | 200, vrai robots.txt | non gardé | SCW-1, run 51863378776 |
| 25/12, 23:33:54 | robots.txt | 200, vrai robots.txt | `a6fba746c8896989-CDG` | SCW-2, run 51864843917 |
| 25/12, 23:39:45 | accueil | **403**, « Sorry, you have been blocked » | `a6fbafd8c850bb60-CDG` | SCW-2, run 51865477554 |
| 28/12, 20:55:48 | robots.txt | **403**, page de région | `a71377cfdb95f0ab-CDG` | SCW-4, run 52383502182 |

## Refus du 26/12 (00:39 à Paris), relu sans aucune requête

- Titre : « Attention Required! | Cloudflare ». Page modèle de Cloudflare, 5 193 octets.
- Texte visible : « Please enable cookies. Sorry, you have been blocked. You are unable to access marjane.ma. » Puis deux paragraphes types (« Why have I been
  blocked? », « What can I do to resolve this? »), le Ray ID et l'adresse IP masquée derrière « Click to reveal ».
- Codes 1005, 1006, 1007, 1008, 1009, 1010, 1015 et 1020 : **tous absents**. Aucun mot de région ou de pays. Aucun défi : ni script, ni en-tête `cf-mitigated`.
- En-têtes gardés : `content-type: text/html; charset=UTF-8`, `server: cloudflare`, `cf-ray`, `date`, `cache-control: private, max-age=0, no-store, no-cache,
  must-revalidate, post-check=0, pre-check=0`. SCW-2 ne gardait qu'une liste d'en-têtes : les autres sont perdus.
- Sens : règle de pare-feu du site. La condition exacte n'est visible que par Marjane, avec le Ray ID.

## Lancement du 28/12, étape temps-4

Run 52383502182, code figé en `968123e`, de 20:54:21 à 20:56:06 UTC (21:54 à 21:56 à Paris).

| Ordre | Adresse | Code | Contenu | Ray ID |
|---|---|---|---|---|
| 1 | fidwastafid.com/robots.txt | 200 | vrai robots.txt | `a71376326c422c95-CDG` |
| 2 | fidwastafid.com/robot (témoin) | 200 | la vraie page | `a713770e6d826fd0-CDG` |
| 3 | www.marjane.ma/robots.txt | **403** | « Access Restricted », page de région, 1 818 octets | `a71377cfdb95f0ab-CDG` |
| – | www.marjane.ma/sitemap.xml | **non demandé** | arrêt au premier refus | – |

Le témoin a réussi : la demande est bien formée et la tâche joint Cloudflare. Le résultat de Marjane est interprétable.

Page reçue : « Access Restricted / Accès Restreint », « Accès non disponible dans votre région. » en cinq langues. Aucun des huit codes, aucun Ray ID dans la page,
aucun défi. Ce n'est pas le modèle de Cloudflare : elle est aux couleurs du site. En-têtes utiles : `server: cloudflare`, `server-timing: cfEdge;dur=21,cfOrigin;dur=0`,
même `cache-control` que le 26/12, pas de `cf-mitigated`, pas de `retry-after`.

## Lecture

- **Qui** : Cloudflare, à l'entrée du site, avec une page propre à Marjane. `cfOrigin;dur=0` indique que le serveur de Marjane n'a pas été interrogé (28/12).
- **Quoi** : le 28/12, la page dit refuser la région. C'est le même message que depuis GitHub le 25/12 (SCW-1).
- **Stable** : non. robots.txt a été accepté deux fois le 26/12, puis refusé le 28/12, avec le même robot et le même hébergeur.
- SCW-2 disait que la France levait le refus de région : ce n'est plus vrai au 28/12.

Ce refus vient d'une règle de région de Marjane, appliquée par Cloudflare : **probable** pour le 28/12. Pour le 26/12, règle de pare-feu, condition **inconnue**.

## Non prouvé

- La condition technique de la règle du 28/12 : le texte est écrit par Marjane et peut accompagner une règle de pays, de réseau ou d'adresse.
- Le pays vu par Cloudflare le 28/12. Mesuré « France » le 26/12 (SCW-1), pas remesuré. `CDG` désigne le centre Cloudflare, pas le pays attribué à l'adresse.
- Ce qui a changé entre le 26 et le 28/12 : la règle de Marjane, ou l'adresse de sortie de Scaleway. L'adresse n'a pas été relevée.
- Le lien entre les deux refus : pages différentes, adresses demandées différentes.
- Que le robot soit visé : rien ne le montre, rien ne l'exclut.
- La réponse de `/sitemap.xml` : jamais demandé, donc aucune adresse comptée.

## Pour trancher

1. Marjane : lire dans son journal Cloudflare les deux refus (`a6fbafd8c850bb60` et `a71377cfdb95f0ab`), qui nomment la règle, et dire si elle admet le robot signé.
2. À défaut, un autre jour et avec l'accord de Kamel : relever d'abord le pays vu par Cloudflare sur notre propre site, puis un seul robots.txt de Marjane.

Aucun changement d'identité, d'adresse ni d'hébergeur : ce serait un contournement.

## Nettoyage

Tâche Scaleway supprimée, bucket vide : confirmés deux fois à la fin du run. Pages chiffrées dans le run ; copies déchiffrées supprimées du poste.

## Écart

L'arrêt au premier refus vaut maintenant pour tous les sites de l'étape, et une redirection de Marjane vers autre chose qu'un fichier `.xml` n'est pas suivie.
