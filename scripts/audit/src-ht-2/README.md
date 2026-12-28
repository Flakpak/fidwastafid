# SRC-HT-2 — critères figés avant le premier essai

Audit en lecture seule, non branché au pipeline. Résultats : `docs/audits/SRC-HT-2.md`.

| Fichier | Rôle |
|---|---|
| `../reprise-bloques.ts` + `bloques.json` | lot A, à relancer à l'identique après l'accord Cloudflare |
| `nouvelles.mjs` + `nouvelles.json` | lot B et simulation |
| `commun.mjs` | règles de lecture (client signé, plafonds, rythme, arrêts), nature d'un blocage |
| `analyse.mjs` | familles, prix, cartes, contrôle d'une fiche (fonctions pures) |
| `test.mjs` | essais sans réseau |

## Règles de lecture

- Client signé commun, depuis un runner GitHub. Signature impossible : arrêt complet.
- robots.txt avant tout ; 2 s au moins entre deux requêtes d'un même domaine, ou son Crawl-delay s'il est plus long.
- Lot A : 3 requêtes au plus par site. Lot B : 12 au premier passage, 40 au total. robots.txt et redirections comptent.
- Premier 401, 403, 429 ou défi : arrêt du site. Une page interdite par robots.txt n'est pas demandée.

## Classe proposée par le script (relue ensuite avec les preuves)

- **Candidat A** : robots.txt autorise ; aucun blocage ; au moins une promotion gardée par `evaluerRemise`, en stock,
  hors occasion et hors contenu exclu ; prix en dirhams ; société marocaine identifiée ou site officiel de la marque ;
  lien direct ; stock lisible (liste ou fiche) ; **10 fiches contrôlées, 10 justes**. Moins de 10 promotions gardées :
  toutes sont contrôlées, toutes doivent être justes (le faible volume n'écarte jamais).
- **R** : constructeur dont le prix est lisible, même sans promotion.
- **B** : catalogues PDF publiés par l'enseigne. **C** : contact (blocage, prix illisible). **X** : écartée, avec la raison.
- **Mis de côté** (décision de Kamel) : plus de 80 % du catalogue lu avec un prix barré ; parfums ou baskets de marque sans
  société identifiée ni distributeur officiel, ou prix inférieur de plus de 60 % au prix habituel de la marque.
- Exclus produit par produit : occasion, reconditionné, « quasi neuf ». Signalés à part : parfums génériques ou « inspirés de ».

Les 10 fiches contrôlées sont réparties régulièrement sur la liste des promotions gardées, triée par remise.
Une fiche est juste si le prix actuel s'y retrouve, si le prix barré y est visible, et si elle n'est ni épuisée ni d'occasion.

## Simulation

Ordre réel de l'insertion : contenu exclu, épuisé, `evaluerRemise`, prix barré gonflé, plafond de 100 par remise décroissante.
Limite connue : le contrôle du prix gonflé compare aux seuls prix lus pendant cet audit (les fonctions sont celles du
pipeline, la base n'est pas interrogée).
