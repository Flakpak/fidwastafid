# REPRISE-1 — sites sans réponse, cause des refus, King Jouet (29/12/2026)

Amendement 76. Sources : journaux des 30 collectes du 01/12 au 29/12/2026. Aucune requête vers une enseigne pour ce diagnostic.

## Panne du 29/12 (run 52453888354, job `pipeline`)

| Site | Heure (UTC) | Erreur | Durée | Juste avant et après, même job |
|---|---|---|---|---|
| AB Maroc | 05:16:42 | ETIMEDOUT | 0,6 s | Carrefour et Aswak Assalam lus |
| Ambiance Design | 05:19:43 | ETIMEDOUT | 0,7 s | Mobilia et Lematelas lus |
| Yves Rocher | 05:20:11 | délai dépassé | 10 s | Diamantine et Excellence lus |

| Collecte | Machine GitHub (région) | Sites sans réponse |
|---|---|---|
| 10/12 | eastus2 | AB Maroc |
| 16/12 | us-east-1 | AB Maroc, Ambiance Design |
| 18/12 | us-west-2 | les trois |
| 29/12 | us-west-2 | les trois |
| 14/12 au 28/12, autres régions | eastus et autres | aucun des trois |

**Origine : probable, non prouvée.** Le chemin réseau entre certaines machines de GitHub et ces trois sites. Pour : mêmes sites, mêmes régions, autres sites lus à la même minute, sites joignables d'ailleurs à 07:20. Manque : une mesure depuis la même machine au même moment.

**Limite connue de la seconde tentative.** Un ETIMEDOUT en moins d'une seconde vient de Node : quand un nom a plusieurs adresses, il abandonne chacune après 250 ms (reproduit en local, sans aucun site). La seconde tentative part de la même machine et peut donc échouer de la même façon. Allonger ces 250 ms n'est pas dans ce lot.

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

Un robots.txt injoignable ou un refus ne retire plus aucune offre, même après 21 jours : avant ce lot, un site injoignable 21 jours de suite faisait expirer ses offres (`non_revu_21j`). Reste la règle du 31ᵉ amendement pour les erreurs d'une fiche seule (500, 451, délai), inchangée.
