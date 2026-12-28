# SRC-8 — De'Longhi, Skechers, Puma, Dolidol, King Jouet, Gobébé

## Dates de fin des promotions (26/12/2026)

Lues dans les pages gardées du 25/12 : aucune nouvelle lecture des sites.

| Enseigne | Date de fin sur la fiche | Lue |
|---|---|---|
| Dolidol | rien d'affiché, mais une vraie date dans les données de la page (31/12/2026 sur les 10 fiches gardées) : `product:sale_price_dates:end` sur un produit simple, `priceValidUntil` du prix soldé sur un produit à dimensions | oui |
| De'Longhi | non | sans objet |
| Skechers | non ; `priceValidUntil` au 31/12/2027 est la valeur automatique de WooCommerce, ignorée | sans objet |
| Puma | non ; date automatique, 15 jours après la lecture, présente aussi hors promotion : ignorée | sans objet |
| King Jouet | non ; même valeur automatique que Skechers, ignorée | sans objet |
| Gobébé | non | sans objet |

- Dolidol, produit à dimensions : la fiche est déjà ouverte à la collecte, la date part avec l'offre.
- Dolidol, produit simple (17 sur 52) : la collecte n'ouvre pas sa fiche. La date est enregistrée à la première vérification, environ trois jours après l'arrivée de l'offre, sur la page qu'elle ouvre déjà. Aucune demande de plus.
- Ce qui se passe le lendemain de la date : voir docs/audits/SRC-6.md, section 8.

## Collecte en parallèle (26/12/2026)

De'Longhi, Puma, Dolidol, King Jouet et Gobébé quittent le job `pipeline` pour le job `nouvelles-enseignes`, lancé en même temps, sur le modèle du job `skechers`. Aucune limite relevée : 70 min pour `pipeline`, 35 pour le nouveau job.

| Point | Résultat | Essai |
|---|---|---|
| Une enseigne en échec ou bloquée | les autres continuent. Limite par étape : budget de lecture plus une minute, puis 7 min d'insertion. L'insertion la plus longue mesurée est de 6 min 05 s (19/12) | `src8.test.mjs` |
| Dépôts au même moment | traités un par un par l'API : tous terminés, aucune offre perdue ni en double | `ingestion.ts`, trois dépôts simultanés |
| Plafond de 100 par enseigne | compté sur toute la collecte, pas par job : 170 offres d'une enseigne en deux dépôts simultanés, 100 insérées, le reste noté reporté | `ingestion.ts` |
| Disjoncteur | 150 places, deux dépôts simultanés de 100 : 150 insertions | `ingestion.ts` |
| Limite des photos (1 200 requêtes par 10 min pour toute la collecte) | jamais dépassée ; au-delà, la réponse 429 donne le temps d'attente et le collecteur attend. À 1,6 s par photo, trois jobs en font 1 125 au plus | `ingestion.ts`, `pannesCollecte.ts` |
| Offres déposées après la publication | elles restent en attente et partent avec la publication du lendemain, même si la collecte ne les a pas revues | `ingestion.ts` |
| Échec du job | alerte Discord depuis le job. Coupé par sa limite de temps, un job est « annulé » pour GitHub et son alerte ne part pas : `verification-disparus` la donne à sa place. Vérifié sur GitHub, [run 52013856072](https://github.com/Flakpak/fidwastafid/actions/runs/52013856072) | `src8.test.mjs` |
| Relance manuelle, « déjà faite aujourd'hui » | inchangées : les trois jobs portent le même numéro de collecte | `src8.test.mjs` |
| Jamais deux jobs sur le même site | `verification-disparus` et `verification-sources` attendent les trois jobs ; le premier reçoit leurs états du robot | `src8.test.mjs`, `conf-1.test.mjs` |

**Quand des offres arrivent-elles après la publication ?** Seulement si le job `pipeline` finit avant le nouveau : une journée courte (11 à 14 min du 23 au 26/12, SRC-6 non compris), plusieurs enseignes de SRC-6 coupées ou refusées, ou un démarrage tardif du nouveau job. Avec SRC-6 en service, `pipeline` dure 23 min ou plus, même un jour court, le nouveau job 17 : cas rare. Gobébé, dernière collectée, serait la première touchée. Même règle pour Skechers.

**Message Discord de fin de collecte (27/12/2026).** Un seul message, envoyé par le job `message-fin` une fois les trois collectes finies. Chaque job lui laisse un bilan (résultat des étapes, incidents du robot, alertes, photos non lues), gardé un jour ; aucune sortie d'étape n'y figure.

| Cas | Message | Essai |
|---|---|---|
| Tout réussi | COMPLET, 29 sources sur 29, vrais nombres | `message-fin.test.mjs` |
| Une enseigne en échec | PARTIEL, enseigne et cause nommées | idem |
| Un job annulé, non lancé ou coupé par sa limite | le message part, PARTIEL ; job nommé, sources déjà déposées avec leurs vrais nombres | idem |
| Une enseigne coupée par `SOURCES_COUPEES` | COMPLET, « coupée par l'interrupteur » | idem |
| État d'un job illisible | dit dans le message ; PARTIEL seulement si une source manque ou si le job a échoué | idem |
| Message non envoyé | alerte GitHub `alerte-message-fin` | idem |

- Publication, expirations et mise à jour du site restent dans `pipeline`. `verification-disparus` n'attend pas ce job.
- Place : si les 29 sources ne tiennent pas à une ligne chacune sous 2 000 caractères, les sources « ok » sont groupées par résultat (« déjà en base : inwi 0, kiabi 0 »), et c'est le résumé qui est coupé.
- Photos des jobs à part : « N photo(s) non lue(s) », nombre venu de la lecture ; la publication, dans `pipeline`, ne les compte pas.
- Un parcours interrompu (« dégradée ») rend toujours la collecte partielle, comme avant.

### Durées, un jour chargé (base du 19/12, la plus longue des 13 dernières collectes)

| Job | Premiers jours | Ensuite | Limite |
|---|---|---|---|
| `pipeline` : 18 sources (32 min) et SRC-6 (20 min, puis 12) | 52 min | 44 min | 70 min |
| `pipeline`, OFFRES-1 compris (4 min, puis 1) | **56 min** | **45 min** | 70 min |
| `nouvelles-enseignes` | **25 min**, 33 au pire | **17 min** | 35 min |
| `skechers` | 7 min | 7 min | 20 min |
| `verification-disparus`, après les trois | 5 min | 5 min | 20 min |

Estimations. Nouveau job : 1 min d'installation, 15 min de lecture (simulation du 23/12, 18 au plus), 316 photos le premier jour à 1,6 s. Au pire : 18 min de lecture et 500 photos.

### Minutes GitHub par mois

Calcul sur les 13 collectes du 14 au 26/12, stocks entrés, chaque job arrondi à la minute supérieure, 30 jours.

| Situation | Minutes par mois |
|---|---|
| Aujourd'hui (mesuré) | 840 |
| SRC-6 et SRC-8, avant ce changement | 1 990 |
| SRC-6 et SRC-8, après | 2 050 |
| OFFRES-1 compris, avant, puis après | 2 020, puis 2 080 |
| Avec le job du message (1 à 2 min par jour) : SRC-6 et SRC-8, puis OFFRES-1 compris | **2 080 à 2 110**, puis **2 110 à 2 140** |

Soit 60 minutes de plus par mois pour la collecte en parallèle, et 30 à 60 pour le message (estimation). Sans coût tant que le dépôt est public ; une fois privé, 3 000 minutes sont comprises par mois, essais des PR en plus de la collecte.
