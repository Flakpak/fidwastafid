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
Voir la section « Secrets et variables » plus bas (complétée en phase 5).
