# REPRISE-1 — sites sans réponse, cause des refus, King Jouet (29/12/2026)

Amendement 76. Sources : journaux des 30 collectes du 01/12 au 29/12/2026. Aucune requête vers une enseigne pour ce diagnostic.

## Panne du 29/12 (run 52453888354, job `pipeline`)

| Site | Heure (UTC) | Erreur | Durée | Juste avant et après, même job |
|---|---|---|---|---|
| AB Maroc | 05:16:42 | ETIMEDOUT | 0,6 s | Carrefour et Aswak Assalam lus |
| Ambiance Design | 05:19:43 | ETIMEDOUT | 0,7 s | Mobilia et Lematelas lus |
| Yves Rocher | 05:20:11 | délai dépassé | 10 s | Diamantine et Excellence lus |

Région de la machine GitHub contre échecs, job `pipeline`, 30 journaux du 01/12 au 29/12. AB Maroc n'a pas été lu le 12/12 ; les deux autres sites sont lus depuis le 14/12.

| Région de la machine | Collectes | Avec échec | AB Maroc | Ambiance Design | Yves Rocher |
|---|---|---|---|---|---|
| us-west-2 | 3 | **2** | 2 sur 3 | 2 sur 2 | 2 sur 2 |
| us-east-1 | 1 | **1** | 1 sur 1 | 1 sur 1 | 0 sur 1 |
| eastus2 | 5 | **1** | 1 sur 5 | 0 sur 2 | 0 sur 2 |
| westus2 | 5 | 0 | 0 sur 5 | 0 sur 3 | 0 sur 3 |
| southcentralus | 4 | 0 | 0 sur 4 | 0 sur 4 | 0 sur 4 |
| eastus | 4 | 0 | 0 sur 3 | 0 sur 1 | 0 sur 1 |
| westus3 | 3 | 0 | 0 sur 3 | 0 sur 1 | 0 sur 1 |
| centralus | 2 | 0 | 0 sur 2 | 0 sur 1 | 0 sur 1 |
| northcentralus | 2 | 0 | 0 sur 2 | 0 sur 1 | 0 sur 1 |
| westus | 1 | 0 | 0 sur 1 | – | – |
| **Total** | **30** | **4** | **4 sur 29** | **3 sur 16** | **2 sur 16** |

**Lien avec la région : probable, non prouvé.** us-west-2 et us-east-1 : 3 collectes en échec sur 4. Les huit autres régions : 1 sur 26. Mais 4 collectes seulement dans ces deux régions, une collecte réussie en us-west-2 (09/12, AB Maroc) et un échec ailleurs (eastus2, 10/12). Manque : une mesure depuis la même machine au même moment.

**ETIMEDOUT en moins d'une seconde : mécanisme prouvé en laboratoire.** Node ne laissait que 250 ms à chaque adresse d'un site. Essai en conteneur, sans aucun site (`apps/pipeline/tests/adresses-lentes.essai.mjs`), avec `fetch`, Node 22.24 et 24.24 :

| Cas | 250 ms (avant) | 2 500 ms (maintenant) |
|---|---|---|
| Adresse qui répond après 600 ms | ETIMEDOUT à 0,27 s | HTTP 200 |
| Deux adresses muettes, sans IPv6 | ETIMEDOUT à 0,5 s | ETIMEDOUT à 5,0 s |

Le réglage est posé une seule fois, dans `packages/robot/client.mjs`, pour toutes les requêtes du robot. Il ne dit pas si AB Maroc et Ambiance Design étaient lents ou muets ce matin-là.

**Yves Rocher est un autre cas.** Les 18/12 et 29/12, 10,0 s exactement entre le départ et l'échec : c'est notre délai total pour robots.txt, pas l'abandon par adresse de Node. Le journal ne dit pas si la connexion n'a jamais abouti ou si le site a accepté sans répondre. Seule la seconde tentative peut l'aider.

## Sources coupées ou retirées

| Source | État | Cause connue |
|---|---|---|
| Bestmark | retirée le 13/08/2026, sur décision | connexions sans réponse depuis GitHub (cause jamais établie) ; 1 produit remisé sur 865 le 02/08. Le contrôle du 29/12 la trouve accessible (HTTP 200) |
| `SOURCES_COUPEES` | variable absente | aucune source coupée |

Aucun code ne retire une source : `verifier-sources-mortes` alerte seulement, `SOURCES_RETIREES` et `SOURCES_COUPEES` se changent à la main. Aucune source n'est réactivée ici.

## Pire durée de chaque job

| Job | Limite | Mesuré | Attentes au plus | Pire cas |
|---|---|---|---|---|
| `pipeline` | 70 min | 28 min le 29/12, 36 min au plus sur 30 collectes | 10 min | 46 min ; 66 min un jour chargé avec OFFRES-1 (56 min estimées) |
| `nouvelles-enseignes` | 35 min | 16 min 47 le 29/12, dont 8 min 01 de King Jouet | **4 min** au lieu de 10 | 34 min 46 : 8 min 46 + 15 min de King Jouet + 7 min d'insertion de King Jouet au plus + 4 min |
| `skechers` | 20 min | 12 min 27 le 29/12 | 2 min (un seul site) | 14 min 27 |

Avec 10 minutes d'attente, `nouvelles-enseignes` irait à 40 min 46. À 4 minutes, deux de ses cinq sites peuvent être redemandés le même jour ; un troisième est signalé « attentes du job épuisées ».

## King Jouet

Page 1, puis 17 pages par jour : 71 pages en 5 jours. Au-delà de 86 pages, il faudrait plus de 5 jours (le journal donne le nombre de tranches). Si la page 1 n'affiche pas le nombre de pages, seule la page 1 est lue et la source est signalée.

## Même défaut ailleurs ?

| Source (29/12) | Fiches lues | Durée / budget | Risque |
|---|---|---|---|
| Puma | 150 | 175 s / 5 min | non constaté |
| Decathlon | 150 | 325 s / 6 min | non constaté |
| Le Mobilier | 143 à 150 | 153 s au plus / 5 min | non constaté |
| Dolidol | 33 | 49 s / 2 min | non constaté |

Rien n'est corrigé pour elles. La règle « aucune fiche lue = dégradée » s'applique à toutes.

## Offres en ligne

| Ce que donne le site (robots.txt, page ou API) | Offre |
|---|---|
| Aucune réponse (délai, réseau, certificat, DNS) | gardée, sans limite |
| Refus (401, 403, 451, défi, 429 ou 503 répété) | gardée, sans limite |
| Erreur 500, contenu illisible, réponse coupée en route | retirée après 21 jours, comme avant |
| Date de fin passée | retirée le lendemain, comme avant |

Alerte : au 21ᵉ jour, puis chaque semaine, une ligne par enseigne dont aucune offre n'a pu être lue. Les jours se comptent depuis l'offre revue le plus récemment : aucun compteur en base, aucune migration. Limites : si la collecte n'a pas lieu le 21ᵉ jour, l'alerte part au 28ᵉ ; une page seule sans réponse, sur un site lu par ailleurs, est gardée sans alerte ; au-delà de 600 offres à vérifier pour une enseigne, le nombre de jours part des 600 plus anciennes.
