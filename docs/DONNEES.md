# DONNÉES — dictionnaire des produits, relevés et indicateurs

*Source unique des définitions (CONTRAT-V1 §3, trente-huitième et quarantième amendements). Toute
vue, tout export et tout résumé reprend ces définitions sans les redéfinir. Lots SEO-5a (migration
0044) et DATA-1 (migration 0045), 02/12/2026 ; DATA-1b (migration 0047), 03/12/2026.*

Jour : **jour marocain**, `public.jour_maroc()` (GMT permanent, égal au jour UTC). « J » désigne
le jour du calcul, « J−1 » la veille.

## 1 — Lignée

| Origine (`source_releve`) | Écrit par | Quand | Ce qui est relevé |
|---|---|---|---|
| `scraping` | `apps/pipeline/insert-deals.mjs` (`enregistrerReleves`), depuis la trace de chaque scraper | run quotidien (05:07 UTC) | tout produit lu, publié ou non, en promo ou non |
| `verification` | `apps/pipeline/verifier-disparus.mjs` (vérifications SEO-2f) | même run | fiche d'un deal publié relue (seule source d'EAN aujourd'hui, Univers Para) |
| `reprise` | `apps/pipeline/reprise-produits.mjs` | une fois, le 02/12/2026 | deals existants : journal des changements de prix et prix au dernier passage (`vu_le`) |

Aucune requête supplémentaire vers les enseignes : on n'enregistre que ce qui est déjà lu.
Aucune collecte ni lecture automatisée sur un site concurrent.

## 2 — Tables (schéma `public`, aucun accès anon, authenticated, service_role)

### `produits` — un produit d'une enseigne

| Champ | Type | Définition |
|---|---|---|
| `id` | bigint | identifiant interne |
| `enseigne_id` | bigint | enseigne (FK `enseignes`) |
| `lien_canonique` | text | lien https, domaine en minuscules sans `www.`, sans paramètres ni fragment ni `/` final (carrefour.ma : `?produit=` conservé) |
| `sku` | text | référence propre à l'enseigne |
| `ean` | text | EAN-8, UPC-A ou EAN-13, **somme de contrôle vérifiée** ; absent des listes lues, présent seulement par les vérifications |
| `marque` | text | marque normalisée (espaces et casse) |
| `titre` | text | dernier titre lu |
| `categorie_origine` | text | rayon de l'enseigne |
| `categorie` | text | catégorie Fidwastafid (règles CLS-1) ; **`exclu`** pour le contenu exclu, jamais lié à un deal, absent de toutes les vues analytiques |
| `premier_vu`, `dernier_vu` | timestamptz | premier et dernier passage |
| `recherche` | tsvector | colonne générée : titre (poids A) et marque (poids B), français, sans accents |

**Identité** : enseigne + lien canonique, sinon enseigne + SKU. Un produit sans l'un ni l'autre
(ex. inwi) n'a aucun relevé ; il est compté `sans_identite`.

### `releves_prix` — un relevé par produit et par jour

| Champ | Définition |
|---|---|
| `produit_id`, `jour` | clé ; le dernier relevé du jour l'emporte |
| `prix` | prix affiché, > 0 |
| `prix_barre` | prix barré affiché, ≥ prix, sinon vide |
| `disponible` | en stock à la lecture |
| `source_releve` | `scraping`, `verification`, `reprise` (§1) |
| `suspect` | prix variant d'un facteur > 5 avec le relevé non suspect précédent ; exclu de tous les calculs |
| `releve_le` | instant de lecture |

### `releves_prix_mensuels` — résumé d'un produit pour un mois

`mois` (1er du mois), `prix_min`, `prix_max`, `prix_moyen`, `nb_releves` : calculés sur les
relevés **non suspects** du mois, au moment de leur purge.

### `runs_qualite` — qualité d'un run, par source

`run_id` (run GitHub, même valeur que `pipeline_runs.run_id`), `source`, `produits_lus`,
`releves_ecrits`, `rejetes`, `suspects`, `prix_barre_incoherent`, `sans_identite`,
`mediane_prix` (médiane des prix écrits non suspects).

### `deals.produit_id`

Produit du deal, par son lien. Vide si le produit est `exclu` ou sans identité.

## 3 — Rétention

| Donnée | Durée |
|---|---|
| Relevés quotidiens | 13 mois (à partir du début du mois marocain courant) |
| Résumés mensuels | tant que le produit existe |
| Produit non revu depuis 18 mois | supprimé avec ses relevés et résumés |
| `analytique.indicateurs_quotidiens` | sans limite |
| Détail des clics (`clics`) | jamais 25 mois : au premier passage du mois M, tout ce qui précède le 8 du mois M−24 devient un total par jour (`retention_clics()`, tâche `purges` du serveur). Copie dans les sauvegardes chiffrées : 12 mois de plus au plus |
| Totaux par jour (`clics_jour`) | sans limite |
| Limites de débit (`rate_limits`) | 25 heures environ après l'ouverture de la fenêtre (`purger_rate_limits()`, tâche `purges` du serveur, toutes les heures) |
| Empreinte des traces de limitation (`journal_audit`, action `limitation`, colonne `cible_id`) | 25 heures environ (`effacer_empreintes_limitation()`, même tâche) ; la date, le type de limite et la portée restent |

Job `fws-retention-releves`, le 1er du mois à 02:17 UTC (`public.retention_releves()`).

## 4 — Règles de qualité (à l'écriture)

| Cas | Traitement | Compteur |
|---|---|---|
| Prix nul, négatif ou illisible | relevé non écrit | `rejetes` |
| Prix barré inférieur au prix | relevé écrit, prix barré vide, non suspect | `prix_barre_incoherent` (hors du taux de rejet) |
| Ni lien ni SKU | aucun relevé | `sans_identite` (hors du taux de rejet) |
| Facteur > 5 avec le relevé précédent | écrit, `suspect` | `suspects` |
| Médiane d'une source ±50 % d'un run à l'autre | alerte Discord | — |

**Taux de rejet** et **taux de suspects** d'une source : sur les produits identifiés,
`rejetes / (produits_lus − sans_identite)`.

## 5 — Indicateurs (définitions uniques)

| Indicateur | Définition |
|---|---|
| **Prix actuel** | prix du dernier relevé non suspect du produit |
| **Remise** | `(prix barré − prix) / prix barré`, en %, une décimale ; seulement si prix barré > prix |
| **Prix habituel** | prix maximal relevé (non suspect) sur les 30 jours précédant le relevé considéré ; il faut au moins 5 relevés pour qu'il existe |
| **Produit actif** | dernier relevé non suspect daté de J ou J−1 |
| **Baisse de prix** | produit actif dont le prix a baissé d'au moins 10 % : **sur 1 jour**, contre le relevé de la veille du dernier relevé ; **sur 7 jours**, contre le relevé le plus récent entre 14 et 7 jours avant le dernier relevé |
| **Fausse promo** | produit actif en promotion (prix barré > prix) dont le prix barré dépasse le **prix habituel** ; écart = prix barré − prix habituel (en MAD et en %) |
| **Produit suivi** (jour J) | produit non `exclu` ayant un relevé non suspect le jour J |
| **Produit en promo** (jour J) | produit suivi dont le relevé du jour porte une remise |
| **Nouveau** (jour J) | produit non `exclu` dont le premier passage (`premier_vu`) tombe le jour J |
| **Expirés** (jour J) | deals passés au statut `expire` le jour J, avec un `motif_expiration` (disparu de l'enseigne, rupture, promo terminée, non revu, date de fin, prix hors critères, brouillon ancien), quelle que soit la source ; jour de l'expiration = `updated_at` (UTC), posé par chaque chemin d'expiration ; deal sans enseigne compté sous « sans enseigne » |
| **Non revus** (jour J) | produits non `exclu` relevés en J−1 et pas en J (rotation des pages : ce n'est pas une expiration) |
| **Jour fiable** | jour J ≥ premier jour de relevés réels par scraping (`source_releve = 'scraping'`) : **03/12/2026** en production. Avant, les relevés viennent tous de la reprise (partiels : 2 à 552 produits par jour) et les indicateurs sont conservés mais marqués non fiables |
| **Remise médiane**, **prix médian** (jour J) | médianes sur les produits suivis du jour (remise : sur ceux en promo) |

Sur une semaine (résumé hebdomadaire, du lundi J−7 au dimanche J−1), jours fiables seulement :
produits suivis = produits distincts relevés ; nouveaux = `premier_vu` ; expirés et non revus =
sommes des valeurs quotidiennes. Moins de 3 jours fiables dans la semaine : une ligne le dit et
aucune comparaison avec la semaine précédente n'est publiée ; sinon, comparaison des moyennes par
jour fiable, si la semaine précédente compte elle aussi au moins 3 jours fiables.

Runs doublons : un run déclaré doublon (`analytique.runs_doublons`, jumelle de `RUNS_DOUBLONS`
dans `apps/pipeline/_lib/seriesSources.mjs` ; à ce jour le run 47036712395 de 04:38 UTC le
03/12/2026) est ignoré par la qualité des sources et les séries d'échecs. Il n'a écrit aucun
relevé en plus (un relevé par produit et par jour).

## 6 — Schéma `analytique` (consultation interne)

Jamais exposé par l'API. Lecture : rôle propriétaire (app, export admin) et `lecture_analytique`
(NOLOGIN, SELECT sur ce schéma seul). Aucun droit pour anon, authenticated, service_role.
Tables du schéma sous RLS (convention 0008), avec une seule politique : lecture pour
`lecture_analytique`.

| Objet | Contenu |
|---|---|
| `stats_prix_produits` | vue matérialisée : prix min et max sur 30, 90 et 365 jours et nombre de relevés non suspects (365 j) par produit, au jour du calcul ; recalculée chaque jour à 06:30 UTC (les relevés n'arrivent qu'une fois par jour) |
| `v_produits` | produit, enseigne, catégorie, marque, EAN, SKU, prix actuel, prix barré, remise, disponibilité, dernier relevé, prix min et max sur 30, 90 et 365 jours, nombre de relevés (365 j), premier et dernier vu, deal lié (publié d'abord, sinon le plus récent) et son statut |
| `v_evolution_prix` | produit, jour, prix, prix barré, disponible ; relevés non suspects de jours fiables (`granularite = jour`), puis résumés mensuels au-delà de 13 mois (`mois`, prix = moyenne, min et max) |
| `v_baisses_prix` | baisses de prix (§5), sur 1 et 7 jours, contre des relevés de jours fiables seulement |
| `v_fausses_promos` | fausses promos (§5), avec le prix habituel (relevés de jours fiables seulement), le nombre de relevés et l'écart |
| `v_fraicheur_sources` | par source (domaine du lien, sinon enseigne) : dernier passage, heures écoulées, produits vus en 24 h et 7 jours |
| `v_qualite_sources` | dernier run par source (`runs_qualite`), taux de rejet et de suspects, cumul sur 7 jours ; runs doublons écartés |
| `indicateurs_quotidiens` | jour × enseigne × catégorie (plus les totaux `toutes`) : produits suivis, en promo, remise médiane, prix médian, nouveaux, expirés, non revus, `fiable` |
| `reperes` | repères datés, posés une fois et conservés malgré la rétention : `premier_jour_fiable` |
| `runs_doublons` | runs déclarés doublons (run, jour, motif) |
| `premier_jour_fiable()` | repère posé, sinon premier relevé de scraping des données |
| `calendrier_evenements` | événements et dates connues de `content/hubs.ts` (une ligne d'un jour = jour J seul) ; aucune date inventée |
| `rechercher_produits(texte, filtres, limite, decalage)` | plein texte français sans accents ; repli trigramme (fautes de frappe, similarité de mots ≥ 0,5) sous 5 résultats ; filtres `enseigne`, `categorie`, `marque`, `ean`, `prix_min`, `prix_max`, `remise_min`, `disponible`, `periode` (jours depuis le dernier relevé), `statut_deal`, `fausses_promos_seulement` ; tri par pertinence puis remise |
| `v_clics`, `v_clics_jour` | clics vers les enseignes et affichages (§9), base du serveur seulement |
| `calculer_indicateurs(jour)` | idempotente |
| `travaux_quotidiens()` | job `fws-indicateurs` à 06:30 UTC : pose du repère `premier_jour_fiable` s'il manque, `rafraichir_stats_prix()`, puis indicateurs de J−1 et J |
| `recalculer_indicateurs(debut)` | calcul rétroactif depuis le premier relevé disponible |
| `resume_hebdomadaire(jour)` | messages du résumé (≤ 1 900 caractères chacun), sans envoi |
| `envoyer_resume_hebdomadaire()` | envoi sur le Discord privé ; job `fws-resume-hebdo` le lundi à 07:17 UTC ; un envoi en échec fait échouer le job |

## 7 — Export

`GET /api/v1/admin/export?vue=produits|evolution|baisses|fausses_promos|indicateurs|qualite|recherche|clics|clics_produits|clics_provenances`
et les filtres de `rechercher_produits` (plus `texte` et `produit_id`). Administrateur seulement.
CSV UTF-8 avec BOM, séparateur « ; », virgule décimale, dates JJ/MM/AAAA (horodatages
JJ/MM/AAAA HH:MM, heure marocaine), en-têtes en français, en flux ; au-delà de 100 000 lignes,
refus explicite (400) plutôt qu'un fichier tronqué. Chaque export : une ligne `journal_audit`
(`exporter_donnees`, compte, vue, filtres, nombre de lignes). Un texte qui commence par `=`, `+`, `-`,
`@` ou une tabulation est précédé d'une apostrophe : un tableur ne l'exécute pas comme une formule.

Les trois vues de clics n'acceptent que `du`, `au` (AAAA-MM-JJ, jours compris) et `enseigne` (slug) ; tout
autre filtre est refusé (400).

## 8 — Historique du prix sur la fiche deal (lot SEO-5b, quarante-huitième amendement)

Relevés du produit rattaché au deal (`deals.produit_id`), **non suspects** et de **jours fiables**
seulement (`jour >= analytique.premier_jour_fiable()`, §5) : les relevés de la reprise, partiels,
ne comptent pas. Une lecture par fiche (`apps/web/src/app/api/v1/_lib/historiquePrix.ts`), calcul
dans `apps/web/src/lib/historiquePrix.ts`.

| Élément | Définition |
|---|---|
| Affichage | au moins 3 relevés et au moins 14 jours entre le premier et le dernier ; sinon, ou sans produit, aucun encadré |
| Prix le plus bas | minimum des relevés ; en cas d'égalité, le relevé le plus récent |
| Début du suivi | jour du premier relevé |
| Prix actuel | prix du dernier relevé |
| n | jours entre le dernier relevé strictement inférieur au prix actuel (sinon le premier relevé) et le dernier relevé ; jamais compté jusqu'à aujourd'hui |
| Badge | n ≥ 30, fiche non expirée |

## 9 — Clics vers les enseignes et affichages (lot CLICS-1, soixante-dixième amendement)

Tables propres à la base du serveur (`packages/db/migrations-serveur/0005`). Aucune adresse IP, aucun compte,
aucun identifiant de visiteur, aucun cookie, rien d'écrit dans le navigateur.

| Donnée | Définition |
|---|---|
| **Clic** (`clics`) | un visiteur ouvre une offre chez une enseigne (clic gauche, clic du milieu, clavier). Cinq boutons : `carte` (accueil, catégories, enseignes, bons plans), `prix`, `arabe`, `fiche_principal`, `fiche_details` |
| Champs du navigateur | identifiant public de l'offre, page, bouton, rang, langue, appareil, filtres, tri, recherche, provenance, codes de campagne |
| Champs du serveur | tous les autres, copiés de la base au moment du clic ; jamais modifiés ensuite, même si l'offre change ou disparaît |
| Rang | place de la carte parmi les cartes d'offre de la page, à partir de 1 ; vide sur une fiche |
| Heure | heure du Maroc, sans les minutes |
| Pays | en-tête `CF-IPCountry` de Cloudflare ; vide s'il manque ou si le pays est inconnu ; jamais déduit de l'adresse IP |
| Provenance | domaine du site d'où vient la visite, gardé en mémoire pendant la visite ; vide = visite directe. `fidwastafid.com` = page du site ouverte dans un nouvel onglet ou rechargée |
| Recherche | normalisée comme le moteur de recherche, 80 caractères au plus ; vide si elle contient un e-mail, une adresse web, un numéro de téléphone ou 6 chiffres de suite |
| `prix_plus_bas` | prix de l'offre ≤ plus bas relevé non suspect ; vide sous 3 relevés ou 14 jours de suivi (mêmes seuils que la fiche) |
| `age_jours` | jours depuis la création de l'offre |
| `source` | domaine du lien de l'offre |
| `origine` | `membre` si un membre a proposé l'offre, sinon `collecte` |
| **Affichage** (`clics_jour`) | fiche ouverte, ou carte visible à moitié pendant une seconde ; une fois par visite, par offre et par type de page (un rechargement complet commence une nouvelle visite). Totaux par jour seulement |
| **Taux de clic** | clics ÷ affichages, par produit et enseigne. Un clic avant une seconde d'affichage compte sans affichage : le taux peut dépasser 100 % sur de petits nombres |

Non comptés : robots déclarés, préchargements, administrateur connecté, offre absente ou non publique, même offre
sur la même page deux fois en moins de 10 secondes, message venu d'un autre site, plus de 60 clics ou 240 envois
d'affichages par minute et par adresse. Ces contrôles restent dans la mémoire du site, une minute au plus. Les mesures n'occupent jamais plus d'une des deux connexions
du site à la base : si elle est lente, des mesures sont perdues, jamais des pages ralenties.

Droits : le site ajoute un clic et appelle `compter_affichages()` ; il lit par les vues `analytique` seulement.
