# DATA-3b — collecte branchée sur l'API d'ingestion

Deux chemins coexistent, choisis par `INGESTION_MODE` (lu à un seul endroit : `apps/pipeline/_lib/acces.mjs`) :
« base » (défaut, comportement d'avant) et « api » (routes signées de l'amendement 57). Aucune bascule automatique.

## Phase 1 — état des lieux

### 1.1 Scripts du workflow quotidien en mode « api »
| Script | Route(s) | Données manquantes dans la réponse (avant DATA-3b) | Variables encore nécessaires |
|---|---|---|---|
| verrou-pipeline | `GET /runs/jour` | aucune | INGESTION_*, SOURCES_ATTENDUES, FORCER |
| expirer-publies | `POST /runs/{run}/etapes/expirer-publies` | aucune | INGESTION_*, GITHUB_RUN_ID |
| insert-deals | `POST /runs/{run}/depots`, `GET /depots/{id}` (toutes les 3 s, 10 min au plus), `PUT /deals/{id}/image?run=`, `PUT /deals/{id}/description?run=` | (a) lignes du résumé : ordre perdu (JSONB) et clés non rendues ; (b) ligne « images » et compteurs d'images calculés côté serveur à zéro ; (c) image rattrapée non distinguée ; (d) description : non mentionnée | INGESTION_*, WEB_BOT_AUTH_PRIVATE_KEY (images et fiches chez l'enseigne), RUNNER_TEMP, GITHUB_RUN_ID |
| enregistrer-echec-scraping | `POST /runs/{run}/echecs` | aucune | INGESTION_*, GITHUB_RUN_ID |
| publier-auto | `POST /runs/{run}/etapes/publier-auto` | décisions par vague (lignes « vague N : n deal(s) ») | INGESTION_*, AUTO_PUBLICATION |
| expirer-auto-draft | `POST /runs/{run}/etapes/expirer-auto-draft` | aucune | INGESTION_* |
| verifier-disparus | `GET /verifications`, `POST /verifications` | aucune (Maps rendues en objets, reconstruites) | INGESTION_*, WEB_BOT_AUTH_PRIVATE_KEY, DISCORD_ALERTE_WEBHOOK |
| controler-sources-retirees | `GET` et `PUT /sources-retirees/{source}` | aucune | INGESTION_*, DISCORD_ALERTE_WEBHOOK, WEB_BOT_AUTH_PRIVATE_KEY |
| resumer-autre | `GET /autres` | aucune | INGESTION_* |
| signaler-fin-run | `GET /runs/{run}/bilan` | aucune | INGESTION_*, DISCORD_ALERTE_WEBHOOK, RUN_ID |
| verifier-sources-mortes | `GET /series?limite=` | aucune (limite 50 ≥ 20 + doublons) | INGESTION_*, SOURCES_ATTENDUES |

Scrapers : aucun accès à la base. En mode « api », `DATABASE_URL`, `SUPABASE_URL` et `SUPABASE_SECRET_KEY` sont vides dans le job.

### 1.2 Taille de `POST /verifications`
Le texte des pages visitées (`reponse.texte`) ne part jamais : seuls `deal`, `reponse.{code, urlFinale, erreur}`, `offre`, `decision` et `verifieLe` sont envoyés. La limite est de 300 vérifications par appel (= `PLAFOND_VERIFICATIONS`) et 2 Mio de corps ; la mesure est dans les essais (phase 6).

### 1.3 Défauts de DATA-3a corrigés ici
| # | Défaut | Correction |
|---|---|---|
| D1 | `lignes_resume` stocké en JSONB : ordre des lignes perdu, clés non rendues par l'API ; le message Discord changeait d'ordre | `lignes_resume_ordre` (liste de couples clé/texte) stockée et rendue ; `lignes_resume` conservé |
| D2 | Ligne « images » et compteurs d'images calculés côté serveur avec des compteurs à zéro : jamais exacts en mode « api » | emplacement réservé dans l'ordre des lignes ; ligne et compteurs recalculés par la collecte avec ses vrais résultats |
| D3 | Image rattrapée non distinguée dans `images_attendues` | champ `rattrapee` |
| D4 | `publier-auto` ne rend pas les décisions par vague | champ `par_vague` |

### 1.4 Secrets et variables à créer plus tard
Voir la section « Secrets et variables, dans l'ordre » plus bas.

## Résultats des essais

Code essayé : commit `6f5812a` (parité), `b7b43c2` puis `3b23842` (pannes : seuls les essais ont changé). Archives réelles des 15, 16 et 17/12/2026 (52 dépôts, 18 sources par jour), enseignes, stockage et Discord simulés par un serveur local, réseau coupé hors machine locale. Trois bases jetables : A = code de `main` (afb2852), mode direct ; B = scripts de DATA-3b en mode « api » ; C = mêmes scripts en mode « base ». Étapes dans l'ordre du workflow, avec images, descriptions et vérification des disparus (le 16 et le 17).

### Parité

| Table | Lignes | Écart A/B | Écart A/C |
|---|---|---|---|
| deals (image_key et image_source compris) | 2 490 | 0 | 0 |
| produits | 12 679 | 0 | 0 |
| releves_prix | 12 679 | 0 | 0 |
| pipeline_runs | 52 | 0 | 0 |
| pipeline_ecartes | 14 157 | 0 | 0 |
| runs_qualite | 52 | 0 | 0 |
| verifications_liens | 600 | 0 | 0 |
| sources_retirees_etat | 2 | 0 | 0 |
| objets de stockage (empreinte du contenu) | 2 134 | identiques | identiques |
| sorties du verrou, messages Discord (5) | | identiques | identiques |
| RESUME_JSON (52 dépôts) | | **2 diffèrent** | identiques |

Écart connu, non corrigé : pour les archives du 16 et du 17/12 de la source « excellence », le compteur `imagesRefus.image_format_inconnu` vaut 4 en mode « base » et 3 en mode « api ». En mode « base », une fiche déjà vue dans le run dont l'image a été refusée est retentée dans le même run (deuxième téléchargement, deuxième refus compté) ; en mode « api » l'image n'est attendue qu'une fois par dépôt. Les données finales sont identiques ; seul le compteur et une requête de plus chez l'enseigne changent. Écart accepté le 17/12/2026 : données identiques, une requête de moins chez l'enseigne.

Écart corrigé pendant l'essai : la ligne « mode : base|api » du message de fin de run décalait une autre ligne quand le message était plein. Elle ne s'ajoute plus que s'il reste de la place (un message plein est donc identique dans les deux modes, sans la ligne « mode »).

### Pannes simulées (mode « api », scripts réels, serveur d'ingestion en processus séparé derrière un relais)

| Panne | Résultat |
|---|---|
| API coupée pendant un dépôt (réponse perdue après traitement) | dépôt rejoué, 1 dépôt par source, tables identiques à la référence (aucun doublon) ; coupure signalée |
| API coupée avant l'envoi d'un dépôt | idem |
| API coupée pendant les images | les sources aboutissent, coupe-circuit signalé, images manquantes comptées en échec de stockage, mêmes deals, produits et relevés |
| 429 avec Retry-After | attente journalisée, toutes les sources aboutissent, tables identiques |
| 503 répétés sur une source | seule cette source échoue (erreur nommée), n'écrit rien, les autres sont déposées ; son rejeu donne des tables identiques à la référence |
| Dépôt « echoue » puis réussi | nouvel essai journalisé, tables identiques |
| Serveur tué (SIGKILL) pendant un dépôt, redémarré 3 s plus tard | aboutit sans intervention, aucun doublon ni perte |
| Délai dépassé sur POST /verifications | une seule requête envoyée, jamais renvoyée, erreur « résultat inconnu », aucun doublon |
| API coupée pendant tout un run (18 sources, toutes les étapes) | durée totale 232 s (< 45 min), aucune écriture, chaque étape échoue avec une erreur nommée (le verrou décide « exécution », panne signalée) |
| Mode « api » sans secret (aucun, sans jeton, sans clé), mode inconnu | arrêt immédiat, code non nul, message nommant la variable, aucune requête à l'API |

Une valeur vide de `INGESTION_MODE` vaut « base » (comportement d'avant, voulu) : ce n'est pas une erreur.

### Mesures

| Mesure | Valeur |
|---|---|
| Requêtes à l'API pour 3 jours complets | 2 545 |
| Maximum par tranche de 10 minutes (temps du run) | 516 (limite : 1 200) |
| Durée des 3 jours, A / B / C, trois modes en parallèle sur le même poste, horloge accélérée ×2 | 3 362 s / 3 772 s / 3 366 s (mode « api » : +12 %) |

### Vérifications du code
Tests du pipeline, test:db, test:ingestion, typecheck : verts. lint : 0 erreur (un avertissement ancien dans `SoumettreForm.tsx`). Compilation de `next build` et génération des 38 pages : réussies ; l'étape finale « standalone » échoue sur le poste Windows (création de liens symboliques refusée), elle est exécutée par la CI sous Linux. Trivy (système de fichiers, HIGH et CRITICAL) : 0 secret ; 9 HIGH sur des dépendances déjà sur `main` (sharp 0.35.3, undici 7.28.0 : alertes Dependabot, hors de ce lot) ; 3 alertes de Dockerfile (utilisateur root, fichiers non modifiés).

## Secrets et variables, dans l'ordre

À faire APRÈS la fusion de DATA-3a (migration 0053 en production) et celle de DATA-3b, par `ops/poste/ingestion-secrets.ps1` (essai : `-Essai`). Rien n'est créé par ce lot.

| # | Où | Nom | Valeur / règle |
|---|---|---|---|
| 1 | Serveur | `INGESTION_DATABASE_URL` | connexion du rôle `fws_ingestion`, port 5432 (jamais 6543), dérivée de la connexion existante tant que la base est chez Supabase (jusqu'à la BASCULE) ; `fws-ingestion base-derivee` |
| 2 | Serveur | `INGESTION_CLE_SIGNATURE` | 64 caractères hexadécimaux, générée sur le poste, transmise sur l'entrée standard |
| 3 | Serveur (base) | empreinte du jeton | SHA-256 du jeton « collecte » insérée dans `ingestion_jetons` ; `fws-ingestion jeton production collecte` |
| 4 | Serveur | `INGESTION_ACTIVE` | `off` d'abord ; `on` seulement une fois 1 à 3 posés (`-Activer`) ; `fws-verifier --site` doit alors prouver 401 sans signature |
| 5 | GitHub (secret) | `INGESTION_JETON` | même valeur que celle dont l'empreinte est en base |
| 6 | GitHub (secret) | `INGESTION_CLE_SIGNATURE` | même valeur qu'au point 2 |
| 7 | GitHub (variable) | `INGESTION_URL` | `https://fidwastafid.com` : l'origine seule, sans chemin (la collecte ajoute elle-même `/api/v1/ingestion` ; une adresse avec chemin, paramètres ou fragment est refusée avant toute collecte, comme par `ingestion-secrets.ps1`) |
| 8 | GitHub (variable) | `INGESTION_MODE` | **en dernier** : `api` ; tant que la variable est absente ou vaut `base`, la collecte écrit comme avant |

### Bascule et retour arrière
| Sens | Action |
|---|---|
| Vers « api » | points 1 à 7, puis `INGESTION_MODE=api` (point 8) ; contrôler le run suivant (message Discord : ligne « mode : api » lorsque le message n'est pas plein) |
| Retour arrière | `INGESTION_MODE=base` : le run suivant écrit directement, sans autre changement ; l'API peut rester active ou être coupée par `INGESTION_ACTIVE=off` |
| Rotation | `ingestion-secrets.ps1 -Mode rotation`, puis `-Fin` une fois la collecte passée sur la nouvelle clé |
| Aucun repli | une API injoignable ne fait jamais passer la collecte en mode « base » : les étapes échouent avec une erreur nommée |
