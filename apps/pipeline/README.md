# apps/pipeline

Pipeline de scraping/extraction de deals (Bringo/Carrefour, catalogues promo
GMS) — rejoint le monorepo en Phase 7A (déménagement, code inchangé, seule
la validation avant insertion utilise désormais les schémas zod partagés de
`packages/schemas`, voir `validation.mjs`). Phase 7B : automatisation cron
quotidien (`.github/workflows/pipeline-quotidien.yml`) + expiration
automatique des deals `auto_draft` trop anciens (`expiration.mjs`).

## Scripts

Toujours lancés depuis la racine du monorepo, via `pnpm --filter pipeline` :

```
pnpm --filter pipeline run discover-site -- <url> <nom-court>
pnpm --filter pipeline run scraper-bringo -- <url-listing-ou-fichier.txt> <ville> [--tous]
pnpm --filter pipeline run scraper-inwi
pnpm --filter pipeline run scraper-universparadiscount
pnpm --filter pipeline run scraper-decathlon
pnpm --filter pipeline run scraper-kiabi
pnpm --filter pipeline run scraper-bestmark
pnpm --filter pipeline run extract-catalogue -- <url-ou-chemin> <enseigne>
pnpm --filter pipeline run insert-deals -- <fichier-deals-extraits.json>
pnpm --filter pipeline run rattrapage-descriptions -- [--dry-run]
pnpm --filter pipeline run expirer-auto-draft
pnpm --filter pipeline test
```

Le `--` est nécessaire pour que pnpm transmette les arguments au script plutôt
que de les interpréter lui-même.

- **discover-site** — diagnostic ponctuel : ouvre un navigateur visible
  (Playwright) sur une page cible, capture les appels API et le HTML rendu.
  Aucune variable d'environnement requise.
- **scraper-bringo** — scrape les listings Bringo (pagination automatique),
  ne garde que les produits remisés. Écrit une archive dans
  `extractions/AAAA-MM-JJ_HH-mm_bringo-<ville>.json` (jamais committée,
  voir `.gitignore`). Aucune variable d'environnement requise.
- **scraper-inwi** — scrape la page inwi « Offres du moment » (Téléphonie &
  Internet, spike `docs/SPIKE-SOURCES.md`). Ne garde que les cartes avec un
  vrai prix barré (jamais de prix deviné — carte incomplète rejetée avec
  log). Écrit `extractions/AAAA-MM-JJ_HH-mm_inwi.json`, même format que
  scraper-bringo. Aucune variable d'environnement requise. Prérequis
  d'insertion : l'enseigne curée `inwi` doit exister en base
  (`docs/RUNBOOK-donnees.md`).
- **scraper-universparadiscount** — scrape la homepage universparadiscount.ma
  (Beauté, spike `docs/SPIKE-SOURCES.md` — verdict ORANGE levé au reconstat :
  la homepage agrège ~94 produits remisés uniques, pas de scan catalogue
  nécessaire). Ne garde que les cartes remisées (`.regular-price` + `.price`)
  — un produit non remisé est ignoré, jamais complété. Écrit
  `extractions/AAAA-MM-JJ_HH-mm_universparadiscount.json`. Aucune variable
  d'environnement requise. Prérequis d'insertion : l'enseigne curée
  `universparadiscount` doit exister en base (`docs/RUNBOOK-donnees.md`).
- **scraper-decathlon** — scrape la catégorie promotions native de
  decathlon.ma (`/5080-promotions`, Sport, spike `docs/SPIKE-SOURCES.md` —
  verdict ORANGE levé au reconstat). Pagination bornée (`MAX_PAGES=5`, cap
  délibéré : le catalogue promo fait ~66 pages, on n'en prend qu'une tranche
  par run pour ne pas noyer la file admin). Garde anti-pollution
  inter-tenant (`pageEstDecathlon`, surcoût #1 du spike) : une page servie
  qui n'est pas du Decathlon est relue une fois, puis sautée, jamais parsée. Prix parsés depuis le
  texte affiché (le `data-value` est tronqué à l'entier). Écrit
  `extractions/AAAA-MM-JJ_HH-mm_decathlon.json`. Aucune variable
  d'environnement requise. Prérequis d'insertion : l'enseigne curée
  `decathlon` doit exister en base (`docs/RUNBOOK-donnees.md`).
- **scraper-kiabi** — lit le catalogue Shopify public de kiabi.ma
  (`products.json`, Mode). Pas de HTML : la donnée est déjà structurée, pas de
  sélecteur CSS à maintenir. Ne retient qu'une variante **disponible ET
  remisée** (`compare_at_price` > `price`) ; entre plusieurs tailles remisées,
  la moins chère. Deux caps : `MAX_PAGES=5` et surtout **`MAX_DEALS=120`** —
  ~45 % du catalogue est remisé en permanence (556 deals sur 1250 produits au
  premier run), un cap par pages ne protégerait rien. La troncature est
  annoncée dans les logs, le reste est repris au run suivant. Écrit
  `extractions/AAAA-MM-JJ_HH-mm_kiabi.json`. Aucune variable d'environnement
  requise. Prérequis d'insertion : l'enseigne curée `kiabi` en base.
- **scraper-bestmark** — interroge l'API GraphQL Magento publique de
  bestmark.ma (High-Tech). GraphQL **parce que** le `robots.txt` interdit toute
  URL à paramètres (`Disallow: /*?*`) : en POST, la pagination vit dans le corps
  de la requête, aucune URL à query string n'est demandée. Ne retient que les
  produits dont `final_price < regular_price` et `IN_STOCK`. Pagination bornée
  par `total_count` (jamais découverte en dépassant : Magento répond une erreur
  au-delà de la dernière page). ⚠️ **RETIRÉ du cron le 13/08/2026** — voir
  `docs/IDEES.md` (« Bestmark — retrait du cron ») : blocage réseau depuis les
  runners GitHub (`fetch failed`, dix runs consécutifs), site normal depuis un
  autre réseau, et rendement déjà quasi nul (1 produit remisé sur 865). Le
  script reste exécutable à la main (`pnpm --filter pipeline run
  scraper-bestmark`), simplement plus appelé par `pipeline-quotidien.yml`.
  Écrit `extractions/AAAA-MM-JJ_HH-mm_bestmark.json`. Prérequis d'insertion :
  l'enseigne curée `bestmark` en base.
- **extract-catalogue** — extrait les deals d'un catalogue (PDF/image) via
  l'API Claude. Écrit une archive dans `extractions/AAAA-MM-JJ_HH-mm_<enseigne>.json`.
- **insert-deals** — valide (schémas partagés `packages/schemas`) puis insère
  en base les deals d'un fichier d'extraction, statut `auto_draft`. Applique
  aussi le **seuil de remise minimum** (`remise.mjs`, 30 % par défaut) : c'est
  le seul point de passage commun à toutes les sources, donc le seul endroit
  où cette règle ne peut pas diverger. Un deal dont la remise n'est pas
  mesurable (prix barré absent, cas de bringo) passe et est compté à part —
  le rejeter reviendrait à lui prêter une remise faible non constatée. Résout
  l'enseigne texte contre la table `enseignes` réelle (aucune correspondance
  = deal rejeté). Traite l'image du deal si les variables de stockage sont
  présentes ; sinon `image_key` reste `NULL`, jamais bloquant.
- **rattrapage-descriptions** — complète/corrige la description des deals
  Bringo déjà en base dont la fiche produit n'a pas encore été extraite.
- **expirer-auto-draft** — première étape du run quotidien (purge le stock
  mort avant d'ajouter du frais) : tout deal encore `auto_draft` (jamais vu
  par un admin) depuis plus de 14 jours (`expiration.mjs`,
  `SEUIL_JOURS_AUTO_DRAFT`) passe en `expire`. Ne touche jamais un deal
  `publie`/`en_attente`/`rejete`/déjà `expire`.

## Ordre d'exécution typique

1. `expirer-auto-draft` — purge le stock `auto_draft` mort avant d'ajouter du frais.
2. *(optionnel, diagnostic)* `discover-site` — explorer un nouveau site avant
   d'écrire un scraper dédié.
3. `scraper-bringo` **ou** `extract-catalogue` — produit une archive dans
   `extractions/`.
4. `insert-deals <archive produite à l'étape 3>` — valide puis insère en base.
5. *(optionnel, rattrapage ponctuel)* `rattrapage-descriptions`.

## Automatisation — cron quotidien (Phase 7B)

`.github/workflows/pipeline-quotidien.yml` est déclenché chaque jour à 05:07 UTC
(heure marocaine) par pg_cron (migration 0036), cron GitHub de 05:00 en secours, + `workflow_dispatch` pour un run manuel de test :
`expirer-auto-draft` → `scraper-bringo` (Casablanca, liste du dernier inventaire réussi ; `bringo-categories.txt` en repli, avec alerte)
→ `insert-deals` → trois sources secondaires **isolées** (`scraper-inwi`,
`scraper-universparadiscount`, `scraper-decathlon`, chacune suivie de son
`insert-deals` ; `continue-on-error` sur chacune : un échec d'une source
secondaire ne fait jamais échouer le run Bringo ni les autres sources —
lots du 23/07/2026) → `POST /api/revalidate` (feed, enseignes, sitemap —
`apps/web/src/app/api/revalidate/route.ts`, endpoint hors `/api/v1`,
exception documentée au même titre que ce pipeline, voir CONTRAT-V1 §4).

**Automatisé uniquement le chemin qui peut tourner sans surveillance** :
`extract-catalogue` attend une URL/chemin de catalogue précis à chaque appel
(aucune découverte automatique) — il reste un geste manuel ponctuel, jamais
appelé par ce cron.

Les archives `extractions/` produites par le run sont uploadées en artefact
GitHub Actions (rétention 30 jours) — préserve l'acquis d'archivage sans
rien committer dans le repo.

## Variables d'environnement (noms uniquement — jamais de valeurs ici)

| Variable | Requise par | Rôle |
|---|---|---|
| `DATABASE_URL` | `insert-deals`, `rattrapage-descriptions`, `expirer-auto-draft` | Connexion Postgres (chaîne de connexion). |
| `SUPABASE_URL` | `insert-deals` (traitement image) | Base de l'API Supabase Storage. |
| `SUPABASE_SECRET_KEY` | `insert-deals` (traitement image) | Clé secrète Supabase (`sb_secret_...`), header `apikey`. |
| `ANTHROPIC_API_KEY` | `extract-catalogue` | Appel à l'API Claude pour l'extraction structurée. |
| `CLAUDE_MODEL` | `extract-catalogue` (optionnel) | Surcharge du modèle par défaut. |

`SUPABASE_URL`/`SUPABASE_SECRET_KEY` sont optionnelles pour `insert-deals` :
absentes, le traitement image est simplement sauté pour tout le run
(`image_key` reste `NULL`) — jamais bloquant pour l'insertion des deals.

Le cron quotidien (secrets GitHub) mappe explicitement `SUPABASE_DB_URL` →
`DATABASE_URL` (noms différents par construction, voir le workflow). Il
utilise aussi `REVALIDATE_TOKEN`, consommé par `apps/web` (`POST
/api/revalidate`) — pas par un script de ce package, listé ici pour
mémoire seulement.

## Archives locales (non versionnées)

Le dossier `extractions/` (archives horodatées des extractions passées) et
les artefacts de diagnostic ponctuels (`*-api-log.json`, `*-rendu.html`,
`deals-extraits.json`, `_rattrapage-log.txt`, `_run-prod-log.txt`) sont
exclus par `.gitignore` — ils restent des sorties locales, jamais commitées.
