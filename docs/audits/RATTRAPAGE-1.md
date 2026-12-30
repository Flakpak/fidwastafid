# RATTRAPAGE-1 — sources muettes, AWS contre Azure, Gobébé (30/12/2026)

Amendement 77. Sources : 308 journaux de jobs encore disponibles sur 405 (collectes et essais, d'octobre au 30/12/2026 ; les 97 autres, plus anciens, sont effacés par GitHub). Aucune requête vers une enseigne pour ce diagnostic. Il remplace, pour la région, le tableau du 29/12 (`REPRISE-1.md`).

## Fournisseur de la machine contre lectures

« Muet » : robots.txt sans réponse (délai dépassé ou ETIMEDOUT). Collectes et essais réunis.

| Site | AWS, lu | AWS, muet | Azure, lu | Azure, muet |
|---|---|---|---|---|
| AB Maroc | 6 | **6** | 88 | 1 (10/12, eastus2) |
| Ambiance Design | 0 | **6** | 16 | 0 |
| Yves Rocher | 2 | **4** | 19 | 0 |
| Skechers | 0 | **1** | 6 | 0 |

Non comptés pour AB Maroc chez Azure : deux échecs « fetch failed » de nature inconnue (17/10 et 21/10, en 0,6 s) et un HTTP 404 (03/10, le site a répondu).

| Jour | Machine | AB Maroc | Ambiance Design | Yves Rocher | Skechers |
|---|---|---|---|---|---|
| 16/12, collecte et audit | AWS us-east-1 | muet, deux fois | muet, deux fois | lu, deux fois | – |
| 18/12, collecte | AWS us-west-2 | muet | muet | muet | – |
| 29/12 05:07, collecte | AWS us-west-2 | muet | muet | muet | – (autre job) |
| 29/12 12:42, essai | AWS us-east-1 | muet | muet | muet | muet |
| 29/12 14:30, même essai | Azure westus2 | lu | lu | lu | lu |
| 30/12, collecte, deux tentatives | AWS us-west-2 | muet | muet | muet | lu (Azure eastus2) |

**Conclusion : probable, très fortement depuis le 16/12 ; non prouvé.**

| Pour | Contre |
|---|---|
| Depuis le 16/12, AB Maroc et Ambiance Design : aucune lecture sur 6 chez AWS, aucun silence chez Azure | AB Maroc lu six fois depuis AWS du 21/11 au 09/12 (us-west-2 et us-east-1) |
| Le 29/12, même essai à deux heures d'écart : quatre sites muets chez AWS, les quatre lus chez Azure | Yves Rocher lu deux fois depuis AWS us-east-1 le 16/12 |
| Le 30/12, la seconde tentative depuis la même machine AWS échoue aussi | AB Maroc muet une fois depuis Azure (10/12) |

Les lectures réussies depuis AWS sont anciennes : un changement chez les hébergeurs vers le 10/12 (AB Maroc) et le 17/12 (Yves Rocher) les expliquerait, mais aucun journal ne le montre.

## Part de machines AWS par semaine

| Semaine du | Job `pipeline` | Tous les jobs lus |
|---|---|---|
| 28/09 au 02/11 | 0 sur 42 | 0 sur 78 |
| 09/11 | 0 sur 7 | 1 sur 14 |
| 16/11 | 2 sur 8 | 3 sur 16 |
| 23/11 | 3 sur 15 | 6 sur 30 |
| 30/11 | 0 sur 8 | 2 sur 24 |
| 07/12 | 1 sur 7 | 6 sur 21 |
| 14/12 | 2 sur 7 | 3 sur 22 |
| 21/12 | 0 sur 7 | 7 sur 44 |
| 28/12 (3 jours) | **2 sur 3** | 5 sur 28 |

Depuis le 09/11, environ une machine sur six est chez AWS. Deux machines de rattrapage chez AWS le même jour : à peu près 1 fois sur 36, si les tirages sont indépendants (non vérifié : deux jobs qui se suivent peuvent se ressembler).

## Ce que fait le rattrapage

| Point | Règle |
|---|---|
| Qui | robots.txt muet aux **deux** tentatives, et aucune autre réponse du site pendant le job. Refus, défi, certificat, DNS, 5xx, « attentes du job épuisées » : jamais |
| Quand | après les trois jobs de collecte ; sans source muette, aucun job |
| Où | une machine d'un autre fournisseur que celle de l'échec, source par source. Même fournisseur ou fournisseur inconnu : aucune requête, un second job essaie une autre machine. Pas de troisième |
| Combien | une lecture par source, avec les étapes habituelles (dont la seconde tentative de l'amendement 76), puis publication et mise à jour du site |
| Échec enregistré | l'API n'accepte qu'un résultat par source et par run. L'échec est donc mis de côté pendant la collecte, puis enregistré par le rattrapage si la source reste muette, ou par la clôture (`verification-sources`) si le rattrapage n'a pas abouti |
| Retour arrière | variable de dépôt `RATTRAPAGE` à `off` : aucune relecture, échec enregistré aussitôt, comme avant |

Fournisseur et région : fichier `.setup_info` de l'exécuteur (celui que GitHub recopie dans « Set up job »), sinon fabricant de la machine, sinon « inconnu ». Notés dans le bilan de chaque job, dans son résumé et dans le message de fin de collecte (dernière ligne, coupée la première si le message est plein).

## Pires durées

Heures d'hiver à Paris. Limites de 85 et 45 minutes (OFFRES-1).

| Étape | Limite | Fin au pire |
|---|---|---|
| Départ | – | 06:07 |
| `verrou` | 10 min (30 s en réalité) | 06:17 |
| `pipeline`, `nouvelles-enseignes` et `skechers` en même temps | 85, 45 et 20 min | 07:42 |
| `rattrapage`, puis `second-rattrapage` si besoin | 25 min chacun ; lectures et insertions : 18 min **pour les deux ensemble** | 08:08 |
| `verification-disparus` | 20 min | **08:28** |

Le second job ne part que si le premier a réussi. Un premier job sans rien à relire dure environ une minute. Jour normal : trois sources muettes se relisent en 1 à 5 minutes (médianes mesurées : 23 s de lecture et 23 s d'insertion pour les trois).

**Contrôle Discord du matin.** Depuis OFFRES-1, il part à 06:45 UTC (07:45). Au pire, le rattrapage finit à 07:08 UTC : le contrôle signalerait à tort des sources sans résultat. Horaire proposé : **07:15 UTC (08:15 à Paris)**. Non changé ici : c'est une minuterie du serveur (`fws-taches-controle.timer`), donc un autre lot et un `fws-appliquer`.

## Gobébé, 30/12

| Mesure | Valeur |
|---|---|
| Avant le 429 | 79 requêtes en 98 s : robots.txt, 9 pages d'API, 69 photos, à une par seconde |
| Retry-After | **absent** ; deux nouveaux essais à 10 s, refusés aussi, puis site laissé |
| Offres | 100 insérées, 69 avec photo, 31 sans photo donc non publiées, 241 remises à plus tard |

| Changement | Effet |
|---|---|
| Deux secondes entre deux requêtes vers gobebe.ma (`DELAIS_PAR_SITE`), vérification comprise | 60 photos en 2 minutes |
| 60 nouvelles offres au plus par passage, meilleures remises d'abord | les 31 sans photo, aux meilleures remises, sont reprises en premier |
| Durée du job `nouvelles-enseignes` | + 1 minute environ sur 16 ; pire cas sous 36 pour une limite de 45 |

Un 429 au milieu des photos ne fait perdre que la suite : chaque photo lue est déposée aussitôt et son offre part à la publication.
Le seuil réel du site n'est pas connu : 79 requêtes en 98 s sont refusées, 70 en 140 s ne sont pas éprouvées.

## Essai depuis Paris

Un seul essai, le 30/12/2026 de 10:33 à 10:34 (heure de Paris), avancé avec l'accord de Kamel. Une lecture signée du robots.txt de chaque site par une tâche Scaleway à Paris, sans page ni dépôt. Branche `audit/rattrapage-1`, jamais fusionnée, run 52721966903. Tâche supprimée, confirmé par Scaleway.

| Site | Réponse depuis Paris |
|---|---|
| Yves Rocher | HTTP 200, vrai robots.txt |
| AB Maroc | HTTP 200, vrai robots.txt |
| Ambiance Design | HTTP 200, vrai robots.txt |
| Skechers | HTTP 200, vrai robots.txt |

Paris peut servir de solution durable : les quatre sites y répondent. Limites : une seule lecture, robots.txt seulement, aucune page de produits. L'essai ne prouve pas la cause chez AWS.
