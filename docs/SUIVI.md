# SUIVI — état à date et file de travail

*Dernière mise à jour : 2026-12-31 (matin), sur `main` à `45c9ced` ; SOLDES-2 en service et page du robot complétée (PR #457), 61 migrations. Mise à jour précédente : 2026-12-30 (après-midi), sur `main` à `1f560e1` ; RATTRAPAGE-1 en service (PR #459), 61 migrations. Mise à jour précédente : 2026-12-30 (matin), sur `main` à `a5b5d72` ; OFFRES-1 en service (PR #444), 61 migrations. Mise à jour précédente : 2026-12-29 (après-midi), sur `main` à `9d48ab1` ; REPRISE-1 en service (PR #456), 59 migrations. Mise à jour précédente : 2026-12-28 (soir), sur `main` à `a12e9bb` ; SRC-8 en service (PR #440), six enseignes en ligne, 59 migrations. Mise à jour précédente : 2026-12-27 (matin), sur `main` à `aabb8af` ; SRC-6 en service (PR #430). Mise à jour précédente : 2026-12-26 (matin), sur `main` à `49f319a` ; EV-MARQUAGE en service (PR #428). Mise à jour précédente : 2026-12-25 (après-midi) ; pages prix en ligne (SEO-9, PR #435), photos de Biougnach corrigées (BIOU-2, PR #437). Mise à jour précédente : 2026-12-25, sur `main` à `7ba9037` ; MAJ-AUTO-2 en service (PR #434). Mise à jour précédente : 2026-12-24 (soir), sur `main` à `b277768` ; BOT-2 en service (PR #431). Mise à jour précédente : 2026-12-24, sur `main` à `7d00d1d` ; PRIVE-1 et PG-RETOUR en service (PR #423 `0c650c3`, #427 `7d00d1d`) ; Caddy (CADDY-4, PR #426) en attente. Mise à jour précédente : 2026-12-23, sur `main` à `6731cf3` ; BASCULE contrôlée, APRES-BASCULE-1 et RECH-1 en service (PR #422 `6784226`, #397 `6731cf3`). Mise à jour précédente : 2026-12-22 (après-midi), sur `main` à `0bf00cd` ; BASCULE faite : base, authentification et images sur le serveur (PR #419 `4836826`, #420 `0bf00cd`). Mise à jour précédente : 2026-12-21 (soir), sur `main` à `e20834d` ; FUSION-399 : SEC-AUTO-1 fusionné et installé, notre image Caddy non installée (PR #399 `0b2c470`, #413 `e20834d`, #414 ouverte). Mise à jour précédente : 2026-12-21 (après-midi), sur `main` à `9215aa6` ; SECRETS-1 : `fws-verifier --secrets [--github]` (PR #411 `9215aa6`). Mise à jour précédente : 2026-12-21 (après-midi), sur `main` à `96bb387` ; FUSION-398 : Caddy 2.11.9 en production (PR #398 `97e32bf`, #408 `e3f7d54`, #409 `96bb387`). Mise à jour précédente : 2026-12-21 (fin de matinée), sur `main` à `8a64328` ; POLICES-1 (PR #406) fusionnée à `8a64328`. Mise à jour précédente : 2026-12-21 (matin), sur `main` à `dbaa71b` (FIX-DATA4B, PR #404 ; avant lui FUSION-395 `f73e68b`, DATA-4b installé sur le serveur, non activé). Mise à jour précédente : 2026-12-20 (soir), sur `main` à `1f89823` (PR #394 : règle sur les blocages, secrets renouvelés, mode « api » ; avant elle `1753955`) ; mise à jour précédente à `1753955` (SEO-10/11 PR #385 ; avant elle MAJ-AUTO `35529dd`, DATA-3b `5afe9b7`). Mise à jour précédente : 2026-12-20, sur `main` à `b32024b` (DATA-3a ; avant elle REDEM-1 `dbe4004`, FIX-BOUTON `e767cfa`, IMAGE-1 `6fcc514`). Mise à jour précédente : 2026-12-17, sur `main` à `387dcd2` (DEP-1). Mise à jour précédente : 2026-12-17, sur `main` à `7ace6ec` (DISJ-1). Mise à jour précédente : 2026-12-16, sur `main` à `a2a5228` (DATA-4r). Mise à jour précédente : 2026-12-16, sur `main` à `bb79dae` (DATA-4a). Mise à jour précédente : 2026-12-16, sur `main` à `445fa07` (EV-CONTENU-a). Mise à jour précédente : 2026-12-16, sur `main` à `8e6b619` (EV-PAGES). Mise à jour précédente : 2026-12-13, sur `main` à `875f826` (SEO-8, SRC-5, CONF-1b, CONF-1, puis BOT-1b, SURVEILLANCE-1, SEO-5b, EXP-2, SEUIL-1, DOC-1, STRUCT-1, CI-1 et BOT-1a : voir « Derniers lots livrés »). Mise à jour précédente : 2026-12-02, sur `main` à `d695dd6`. Rattrape les lots SEO des 22 et
23/11 : entités HTML des titres décodées (0023/0024), expiration automatique des deals publiés,
taxonomie v3 et reclassement de « Autre » (0026), **pages hub SEO livrées** (`/categorie`,
`/bons-plans`, maillage, sitemap découpé), une seule navigation par catégorie (SEO-3b), puis
**fraîcheur des deals** (`vu_le`, trace par source, 0027/0028 — SEO-2e et SEO-2e-bis) et
**publication automatique** des deals scrapés (0029 — SEO-2g, réinsertion — SEO-2h), et
**un produit, une fiche** (0030 — SEO-2i, fusion des doublons 0031/0032/0033 — SEO-2j et
SEO-2k, portée des rejets admin — SEO-2k, promos terminées à la source ignorées, 0034 — SEO-2l, une Purge ne bloque pas — SEO-2m),
les **pages événement** (EV-0, 30/11), le **jour marocain à décalage fixe** (0035 — TZ-1, 01/12)
et les **titres et données structurées** des fiches et enseignes (SEO-4a, 01/12),
puis le **déclenchement à heure fixe** par pg_cron (0036/0037 — CRON-1, 01/12)
et l'**expiration automatique des deals disparus** (0038 — SEO-2f, 01/12)
— voir §1 et « Derniers lots livrés ». La section
« Chiffres réels » date toujours du 05/08 et n'a pas été remesurée.*

Ce document est le **point d'entrée pour reprendre le travail sans contexte préalable**. Il dit
ce qui tourne, ce qui reste ouvert, et par quoi continuer. Il ne remplace aucun autre document :
il y renvoie.

> **Ce document se périme à chaque fusion.** Sa version précédente datait de `1428ba9` et
> affirmait encore, la veille, que Telegram n'était pas éprouvé et que Discord restait
> entier — alors que deux PR l'avaient livré. Un état à date qui retarde fait arbitrer sur un
> monde qui n'existe plus ; **la relecture de ce fichier fait partie de la fusion**, pas du
> ménage d'après.
>
> **La règle ne s'était pas appliquée à elle-même.** La PR #75 a livré la priorité 2 de ce
> document *sans le mettre à jour* : trois heures plus tard, il annonçait encore comme
> chantier à trancher quelque chose qui tournait déjà en production. Une règle qui ne vit que
> dans le fichier qu'elle protège n'est lue qu'après coup — elle est donc désormais **portée
> par le gabarit de PR** (`.github/pull_request_template.md`), c'est-à-dire posée sous les
> yeux au moment où le geste se fait, pas dans le document qu'on a oublié d'ouvrir.

---

## 0 — Où lire quoi

| Document | Ce qu'on y trouve |
|---|---|
| `docs/CONTRAT-V1.md` | **La référence.** Modèle de domaine, liste fermée des endpoints, design tokens, sécurité. Toute décision se vérifie contre lui. Les écarts y sont consignés comme « amendements conscients », numérotés. |
| `docs/fidwastafid-plan-v2.md` | Le plan par phases dont ce dépôt est l'exécution. |
| `docs/IDEES.md` | Le parking. Tout ce qui a été **décidé de ne pas faire maintenant**, avec le motif et le déclencheur de réexamen. À lire avant de proposer une idée : elle y est peut-être déjà, refusée pour une raison. |
| `docs/INCIDENTS.md` | Les pannes réelles et leur diagnostic. Plusieurs règles du contrat viennent de là. |
| `docs/AUDIT-V1.md` | L'état de la v1 dont la v2 est la reprise. |
| `docs/RUNBOOK-*.md`, `docs/runbooks/` | Procédures d'exploitation : données, restauration, sécurité, e-mails. |
| `docs/SPIKE-SOURCES.md` | Étude des sources scrapables. |

**Règle permanente de Kamel (25/12/2026)** : « Une source coupée ou dégradée est un problème, jamais un état normal. Elle est diagnostiquée le jour même et toutes les solutions permises sont essayées avant toute mise à l'écart. Vaut pour les sources actuelles et futures. »

**Convention de travail** : une branche par lot, PR relue, jamais de push direct sur `main`.
La liste de contrôle avant fusion vit dans `.github/pull_request_template.md` (créé le
03/08/2026) — mise à jour de ce document, quatre checks bloquants, amendements du contrat,
migrations, chiffres sourcés, absence de repli silencieux, et **ce que la PR n'a pas vérifié**.

**Protection de branche — relevé le 2026-08-03 par l'API GitHub, pas de mémoire.** `main` exige
une PR et **quatre** checks bloquants : `quality`, `docker`, `openapi-check`, **`Vercel`**.
`enforce_admins` est actif. `integration` et `migrations-check` sont **consultatifs** — ils sont
rouges sur toute PR Dependabot faute de secrets, les rendre bloquants paralyserait le dépôt
(`docs/INCIDENTS.md`, 27/07/2026). *La version précédente de ce document annonçait « cinq jobs
bloquants » en y comptant `integration` et `migrations-check` : c'était faux, et c'est
exactement le genre d'erreur qui fait croire qu'un garde-fou existe.* Un échec réel sur un job
consultatif reste un échec réel.

---

## 1 — Ce qui tourne en production

**https://fidwastafid.com** — déployé depuis `main` par Vercel à chaque fusion. Dernier
déploiement de production : `187ccdd`, check `Vercel` **`success`**, 2026-08-14
(relevé par l'API GitHub, pas de mémoire). Le run CI du même SHA est vert.

### Chiffres réels au 2026-08-05

Relevés en base par le connecteur Supabase en lecture seule, pas estimés :

| Mesure | Valeur | (au 2026-08-03) |
|---|---|---|
| Deals `publie` | **113** | 113 |
| Deals toutes lignes confondues | **1 592** | 1 553 |
| Deals `auto_draft` (file de curation) | **646** | 645 |
| Deals `en_attente` (soumissions humaines) | **2** | 0 |
| Deals `rejete` | **417** | — |
| Deals `expire` | **414** | — |
| Enseignes curées | **9** | 9 |
| Villes distinctes portant un deal publié | **2** | 2 |
| Comptes membres (`users`) | **4** | 4 |
| Lignes `diffusions` **vivantes** | **0** | 0 |
| Diffusions **historiques** (`pg_stat_user_tables`) | **3 insérées, 3 supprimées** | — |

Les deux `en_attente` sont `gygr5z7qyn` et `c7hwa6eute` (soumission `marwa.com`, objet du
diagnostic du 04/08 — voir `docs/INCIDENTS.md` et le lot « File admin » ci-dessous) :
vérifiées visibles dans l'onglet « En attente » du back-office après déploiement de #83, et
le compte affiché par `GET /api/v1/admin/deals/compte` (**2**) coïncide avec ce `count(*)`
direct.

Ces nombres ne sont plus seulement un relevé : depuis #75, **`/concept` les relit en base à
chaque affichage** au lieu d'afficher les « +50 enseignes / +20 villes » écrits en dur.
Vérifié le 2026-08-03 : plus aucun chiffre d'audience en dur ne subsiste dans
`apps/web/src` — les seules occurrences de `+50`/`+20` restantes sont dans le commentaire de
`concept/page.tsx` qui consigne le fait générateur.

**Migrations** : `packages/db/migrations/` va jusqu'à `0012_diffusions_canal_explicite.sql`,
appliquée en prod le 2026-08-02 19:45 UTC. Repo et prod sont alignés (vérifié dans
`public.schema_migrations`).

### Fonctionnel livré

- **Feed** (`/`) — SSR par requête, pagination par curseur (jamais d'offset), tri
  tendance/score/récent. Filtres : catégorie, ville, « où acheter », recherche, tous portés par
  l'URL (partage et retour arrière fonctionnels).
  - Desktop (≥ md) : colonne latérale collante à gauche portant marque, lien concept, tri,
    catégories, ville, où acheter, réinitialisation et CTA de soumission.
  - Mobile : bloc collant recherche + bouton « Filtrer » unique, ouvrant une feuille modale
    (`<dialog>`, focus piégé, Échap, appui hors panneau).
  - Règle métier notable : **filtrer sur une ville renvoie cette ville + les deals nationaux +
    les deals disponibles en ligne** — un deal en ligne est achetable de partout.
- **Page deal** (`/deal/[slug]-[public_id]`) — résolution sur le `public_id` seul, 301 si le slug
  diverge, données structurées, partage, votes, commentaires.
- **Pages enseigne** (`/enseigne/[slug]`), charte, confidentialité, contact. `/confidentialite`
  décrit désormais le réel mesuré (#79) : cookie de session et brouillon local, Vercel
  Analytics et Turnstile d'après leurs politiques publiques, hébergement Supabase+Vercel
  (Irlande, UE), droits étendus au RGPD pour les résidents UE. Un repère explicite (non
  rempli) y marque l'identité juridique manquante du responsable de traitement — voir
  « Ce qui reste ouvert ».
- **Consentement** — bandeau minimal (#80, #82) : Vercel Analytics ne se monte plus
  inconditionnellement, seulement après acceptation explicite (`Consentement.tsx`, lecture
  paresseuse du `localStorage` dès l'hydratation — aucune requête avant le choix, vérifié en
  conditions réelles sur `fidwastafid.com`). Titre « Cookies », texte neutre (aucun nom de
  prestataire), Accepter/Refuser de même poids visuel, choix révocable depuis le pied de
  page. Structure de données ouverte (`finalites: Record<string, boolean>`) : une
  personnalisation future s'ajoute sans réécriture, la version stockée permet de redemander
  le choix le jour venu.
- **Page concept** (`/concept`) — SSR par requête (`force-dynamic`). Ses deux statistiques
  chiffrées viennent de `GET /api/v1/deals/compte` et `GET /api/v1/enseignes`, handlers
  appelés directement comme le fait le feed. Un comptage en échec **masque sa tuile** et
  journalise ; il n'affiche jamais `0`. La tuile « Villes » a été retirée plutôt que branchée
  (une seule ville réelle porte des deals publiés — « 1 ville » n'est pas une statistique).
- **Soumission communautaire** (`/soumettre`) — authentifiée, Turnstile, photo optionnelle,
  toujours créée en `en_attente`.
- **Espace membre** (`/compte`) — identité, couleur d'avatar, compteurs, « mes deals » avec motif
  de rejet visible, export/suppression de compte (loi 09-08).
- **Back-office** (`/admin`) — pipeline de curation, édition complète d'un deal, actions
  groupées, récupération et upload d'image, motif de rejet obligatoire, **boutons de diffusion
  Telegram et Discord** (voir §3.2). Chaque onglet filtre désormais **en base** par son statut
  et pagine par curseur (#83) — plus de chargement de la table entière tranché côté client ;
  les compteurs d'onglet viennent d'un `count(*)` par statut (`GET /api/v1/admin/deals/compte`),
  jamais de la longueur d'une liste. Vérifié après déploiement : badges cohérents avec un
  `count(*)` direct, pagination de l'onglet `publie` (113 lignes, 4 pages) intégralement
  parcourue sans doublon.
- **Pipeline quotidien** (`apps/pipeline`) — **sept sources** : bringo, inwi,
  universparadiscount, decathlon, kiabi, bestmark et **carrefour.ma** (ajoutée le 14/08 par
  #134, vraie API JSON `/api/products`, pas un scraping HTML — voir `docs/SPIKE-SOURCES.md`
  §11-12). **En parallèle de bringo, pas en remplacement** : l'API est apparue le 13/08, sa
  stabilité n'est pas prouvée, et bringo reste la première source en volume. Recoupement
  mesuré à blanc le 13/08 : **0 doublon exact** (prédicat titre+enseigne+prix, contre les
  deals `carrefour` déjà en base) — à re-mesurer sur plusieurs jours réels de cron avant de
  trancher garder-les-deux vs basculer (voir §2, priorité ajoutée). `carrefour.mjs` est aussi
  la première source du pipeline à poser une **vraie `date_fin`** (`promotionEndDate`, 178/187
  produits mesurés lors du spike) plutôt que `null` systématique — le repli sur `null` reste
  journalisé, jamais silencieux. Insertion directe en base, expiration des `auto_draft`
  de plus de 14 jours, revalidation du cache déclenchée par GitHub Actions.
  - **Seuil de remise unique à 30 %** (`apps/pipeline/remise.mjs`, `SEUIL_REMISE_MIN_PCT`),
    appliqué dans `insert-deals.mjs` — le seul point de passage commun à toutes les sources.
    Avant le 02/08, aucun seuil n'existait : un produit à −2 % entrait comme un produit à
    −70 %. Le chiffre est délibérément **uniforme**, jamais par enseigne — motif et effet
    mesuré par source dans `docs/IDEES.md`.
  - **Expiration des deals publiés** (lot SEO-2b, 22/11/2026) : `expirer-publies.mjs`
    (requête dans `_lib/expirerPublies.mjs`, jour calculé par Postgres, testée en intégration),
    étape du cron juste après `expirer-auto-draft`. Passe en `expire` tout deal `publie`
    dont la `date_fin` (type `date`) est strictement antérieure au **jour
    marocain** (`public.jour_maroc()`, décalage fixe depuis TZ-1). Le jour de fin reste publié. Avant ce lot, aucun code ne faisait
    cette transition : 18 deals Carrefour restaient affichés comme actifs, certains depuis
    avril. Un deal expiré ainsi reste dans le sitemap, sans `noindex` (`deals_protection`
    le garde protégé par son historique de publication, CONTRAT-V1 §1). Toute erreur fait
    échouer le job.
  - **Fraîcheur** (lots SEO-2e #197 et SEO-2e-bis #199, 23/11/2026 — vingt-troisième
    amendement) : `deals.vu_le` date la dernière fois qu'un scraper a retrouvé le deal **à la
    source**.
    - Chaque scraper transmet dans sa trace (`<archive>.trace.json`, `_lib/traceScraper.mjs`)
      **tout ce qu'il lit avec un prix**, remisé ou non (`releves`).
    - `insert-deals` met à jour `vu_le` **avant tout filtre**, en **une seule requête groupée
      par source et par run** (`marquerReleves`, `_lib/vuLe.mjs`). Clé : titre sans casse +
      enseigne + prix promo, sur les deals non expirés et non supprimés. Seule `vu_le` change.
      Un deal sous le seuil de remise reste donc « revu » ; un prix différent ne l'est pas. Les
      filtres ne décident que de l'insertion.
    - Chaque run enregistre par source `elements_lus`, `plafond_atteint`, `interrompu` et `vus`
      dans `pipeline_runs`. `vus` compte tous les statuts non expirés, pas seulement les publiés.
    - Les règles d'expiration par absence **ne sont pas actives** (lot SEO-2f, après
      observation). 0028 a expiré Decathlon (23), Lemobilier (2) et 8 soumissions : 259 deals
      publiés actifs.
    - **Dernier run mesuré (45244628205) : 76 des 259 revus** (54 avant SEO-2e-bis). Les autres
      sont absents de la source, ou leur prix ou titre a changé : la clé ne distingue pas ces
      cas. Bringo et Kiabi atteignent leur plafond de pages. Univers Para Discount : 0 sur 24.
  - **Publication automatique** (lot SEO-2g, #201, 23/11/2026 — vingt-quatrième amendement) :
    `publier-auto.mjs` (règles dans `_lib/publicationAuto.mjs`, version `2026-11-23.1`), étape
    du cron après toutes les insertions et avant `expirer-auto-draft`, qui n'ouvre donc plus le
    run. **Active** : variable de dépôt `AUTO_PUBLICATION=on` ; toute autre valeur n'écrit rien.
    - Un `auto_draft` scrapé est publié si : source du cron (hors bestmark), `vu_le` de moins de
      48 h, prix d'origine supérieur au prix promo, remise de 20 à 80 %, catégorie autre que
      `Autre`, image, titre d'au moins 10 caractères, date de fin absente ou non passée, et
      empreinte non rejetée par l'admin. Plafond : 30 par source et par run (plus fortes remises).
    - Les soumissions communautaires restent en modération manuelle. Les brouillons écartés
      gardent leurs motifs (`deals.motifs_publication_auto`, 0029), affichés dans l'admin.
    - Trace : `update_deal` dans `journal_audit`, utilisateur système, acteur `publication-auto`.
    - **Premier run (45251162089) : 11 publiés sur 12 brouillons**, tous Univers Para Discount ;
      1 écarté (Aswak Assalam, `Autre`). 270 deals publiés ; Black Friday passe de 9 à 20 deals.
    - **Réinsertion** (lot SEO-2h, #203) : seul un rejet admin bloque le retour d'un produit
      (`memoire_curation`, ou ligne `rejete` de même titre + enseigne + prix). Run 45254521446 :
      147 lignes insérées, 96 publiées. Comportement remplacé par « un produit, une fiche ».
  - **Un produit, une fiche** (lot SEO-2i, #205, 23/11/2026 — vingt-cinquième amendement,
    `_lib/ficheProduit.mjs`) : plus aucune nouvelle ligne pour un produit (empreinte) qui a déjà
    une fiche non rejetée.
    - Ligne expirée non rejetée : réactivée (même `public_id`), en `auto_draft`, puis publication
      automatique. Plusieurs lignes : celle déjà publiée, sinon la plus récente.
    - Ligne publiée à un autre prix : mise à jour si la remise reste entre 20 et 80 %, sinon
      expirée. Au-delà de 25 % des deals actifs d'une source : aucune expiration sur ce run.
    - Image conservée si l'URL source n'a pas changé (`deals.image_source`, 0030).
    - Rejet admin définitif ; soumissions communautaires jamais modifiées.
    - `expirer-auto-draft` et `purger-lignes` jugent un brouillon sur `vu_le`.
    - `/bons-plans/black-friday` : deals publiés actifs revus sous 48 h, remise ≥ 20 %, 60 max
      (remise plafonnée à 80 % depuis EV-0).
      **Jusqu'au 25/11 vers 18:40 UTC**, la période de grâce de 0027 compte encore comme « revus »
      des deals que les scrapers n'ont pas retrouvés.
    - **Run 45260098523** : 0 inséré, 0 réactivé, 4 prix mis à jour, 13 expirés (prix hors
      critères), 43 publiés automatiquement, 358 bloqués par un rejet admin. 396 deals publiés.
  - **Fusion des doublons** (lot SEO-2j, #207, 23/11/2026 — vingt-sixième amendement) : 0032 a
    fusionné **173 fiches** (12 publiées, 161 expirées) dans **164 fiches conservées** : la publiée
    active au `vu_le` le plus récent, à égalité la plus anciennement publiée. 384 deals publiés.
    - Une fiche fusionnée (`deals.fusionne_dans`, 0031) redirige en permanence vers la fiche
      conservée (**308** émis par Next.js, équivalent du 301), sort du sitemap et n'est jamais
      réactivée ni republiée (contrainte en base, refus dans l'admin).
  - **Portée des rejets admin** (lot SEO-2k, #209, 23/11/2026 — vingt-cinquième amendement
    complété) : un rejet ne bloque un produit que si **aucune de ses fiches n'a jamais été publiée**.
    Sinon c'est le rejet d'un doublon : le produit met à jour ou réactive sa fiche conservée, jamais
    une fiche rejetée ou fusionnée. Si la seule fiche publiée a elle-même été rejetée, le produit
    reste bloqué (2 cas, des fiches de test).
    - 0033 a fusionné les 7 groupes écartés de 0032 : **180 fiches fusionnées** au total, **0 produit
      avec plusieurs fiches publiées actives**.
    - Diffusions : une fiche conservée et ses fiches fusionnées comptent comme un même produit
      (refus, état affiché, annulation).
    - **Run 45265729769** : 14 réactivés, 14 prix mis à jour, 4 expirés (prix hors critères),
      0 inséré, 8 publiés automatiquement ; 316 bloqués (produit jamais publié), 42 rejets de
      doublon levés. 387 deals publiés.
    - **Points ouverts** :
      - revue de jeudi : **49 deals publiés** portent encore une empreinte rejetée par l'admin
        (54 avant ce lot, les autres ont été fusionnés ou expirés) ;
      - 9 produits n'avaient qu'un brouillon actif et une ancienne fiche expirée au moment de la
        fusion : hors règle (pas de fiche publiée à conserver) ;
      - 4 produits ne sont plus lus à la source (vélo d'appartement, glacière, set d'outils,
        jogging) : leur fiche conservée garde un prix non vérifiable. Le vélo répond 404 chez
        Aswak Assalam.
  - **Promo terminée à la source** (lot SEO-2l, #211, 23/11/2026) : `insert-deals` écarte, avant
    toute autre étape, un élément dont la date de fin est strictement antérieure au jour de
    Casablanca (calculé par Postgres) : pas de `vu_le`, pas de réactivation, pas de mise à jour,
    pas d'insertion. Le jour de fin reste traité normalement.
    - Le nombre d'ignorés par source figure dans le journal du run et `RESUME_JSON`
      (`ignoresDateFinPassee`), pas dans `pipeline_runs`.
    - 0034 : les 13 fiches Carrefour réactivées à tort sont repassées en `expire`. La fiche publiée
      `qmsayqve6t` (date passée) a été expirée par le job automatique.
    - **Run 45269130209** : **282 éléments ignorés sur 290 lus chez Carrefour**, 0 ailleurs ;
      0 deal publié avec une date de fin passée, 386 deals publiés.
  - **Une Purge ne bloque pas** (lot SEO-2m, #213, 23/11/2026 — vingt-cinquième amendement complété) :
    « Purge » est un motif saisi à la main lors des rejets en masse de l'admin (1 918 rejets, écrits
    « Purge » ou « purge »). C'est un nettoyage : il ne bloque plus ni la réinsertion ni la publication
    automatique. Seul un autre motif, sur un produit jamais publié, bloque à vie. Un rejet **sans
    motif** n'est pas une Purge et continue de bloquer. Une Purge ne permet jamais une seconde fiche
    publiée du même produit.
    - Sur les 316 blocages du run 45265729769 : 269 Purge seule, 47 autre motif ou sans motif
      (42 sans motif, 4 « Hors sujet », 1 « Test »).
    - **Run 45272141806** : 118 réactivés, 126 insérés, 64 publiés automatiquement, 47 refus réels.
      **450 deals publiés**, 0 produit avec plusieurs fiches publiées actives.
    - **182 brouillons** : 154 au plafond de 30 par source (Bringo, publiés au fil des prochains
      runs), 27 en catégorie « Autre », 1 remise hors bornes.
    - **Point ouvert** : les 42 blocages sans motif datent de juillet, avant que le motif soit
      obligatoire. Ils restent bloqués tant que l'admin ne lève pas ces rejets.
- **Pages hub SEO** (lots SEO-3 #193 et SEO-3b #195, 22/11/2026 — CONTRAT-V1 §3,
  vingt-deuxième amendement) :
  - `/categorie/[slug]` : 13 slugs fixes (`apps/web/content/hubs.ts`), « autre » → 404. Même
    feed et même filtre que l'accueil (SEO-3b), catégorie courante active ; tri, ville, où
    acheter et recherche en paramètres d'URL, canonical sans paramètre. Bloc darija
    `lang="ar-MA" dir="rtl"`. Une page sous 8 deals passe en `noindex, follow` et sort du
    sitemap.
  - **Une seule navigation par catégorie** (SEO-3b) : dans le filtre (colonne desktop, feuille
    mobile), chaque catégorie est un lien `/categorie/[slug]` rendu serveur, « Toutes » → `/`.
    Seules les catégories ayant au moins 1 deal actif sont listées. **Aucun lien interne ne
    porte de paramètre** : les choix actifs ne suivent qu'au clic, côté client
    (`components/LienFiltre.tsx`).
  - `/bons-plans/[evenement]` : liste fermée de six événements. Black Friday 2026 (01–30/11) :
    60 deals max. Hors fenêtre : 200, 12 max. Événements sans édition
    configurée (ramadan, aid, rentree, soldes-ete, soldes-hiver) : `noindex, follow`.
  - **Pages événement** (lot EV-0, #215, livré le 30/11/2026 — vingt-septième amendement) : même
    sélection en et hors saison (actifs, vus sous 48 h, remise de 20 à 80 % incluse) ; cartes sans
    description, âge depuis `vu_le` ; textes Black Friday à années calculées. Les meilleurs deals de
    l'édition précédente sont reportés au lot EV-2.
  - `/enseigne/[slug]` : même seuil de 8 deals (en `noindex` au 22/11 : Bim, Lemobilier).
  - Maillage : entrée Black Friday dans le filtre de l'accueil (en saison seulement ; le bloc
    « Catégories » de SEO-3 a été retiré par SEO-3b), catégories indexables et Black Friday au
    pied de page, fil d'Ariane avec BreadcrumbList sur les hubs et la fiche deal.
  - Sitemap : `/sitemap.xml` est un index vers `/sitemap-hubs.xml` et `/sitemap-deals.xml`.
  - `/guides/[slug]` reste acté, non construit.
- **API** (`/api/v1/*`) — liste fermée, documentée au CONTRAT-V1 §4, spec générée
  (`apps/web/public/openapi.json`) et vérifiée en CI par `openapi-check`.

### Opérations

- Jeton github_dispatch_token (fine-grained, Actions RW, dépôt fidwastafid) : expire le 30/11/2027, à renouveler avant le 01/11/2027.
- CRON-1 (#220, 0036) en service le 01/12/2026 : sauvegarde à 03:07 UTC et pipeline à 05:07 UTC par pg_cron, contrôle à 06:00 UTC avec alerte Discord. Premier contrôle le 02/12/2026.
- CRON-1 (#222, 0037) : pg_net remplacée le 01/12/2026 par `http` dans le schéma privé `http_prive` (motif : secrets lisibles par tout rôle LOGIN dans la file pg_net, droits pg_net et http non révocables sur Supabase ; verrou par USAGE sur le schéma).
- Crons GitHub (STAB-1, 03/12/2026) : celui de `pipeline-quotidien.yml` est retiré, pg_cron seul ; celui de `db-backup.yml` est gardé en secours à 10:07 UTC, avec un verrou. Premier run du pipeline sans secours : 04/12 à 05:07. Ce run doit réinsérer les deux deals écartés à tort le 03/12 (taie « Lie de Vin », lot Dindy) s'ils sont toujours en promotion.

### Derniers lots livrés

| Lot | PR | Fusionné | Contenu |
|---|---|---|---|
| TEXTES-1 — bande défilante et bloc d’accueil : une langue à la fois ; bouton « شوف العرض » ; titre caché de l’accueil aligné sur le bloc | #462 | 31/12 | Amendement 79, en vigueur. Site seulement : aucune migration, aucun `fws-appliquer`, rien au pipeline. Essai de navigateur : `test:navigateur:accueil`. **Retour arrière** : annulation de la fusion, après accord de Kamel. |
| SOLDES-2 — soldes d’hiver surveillées sur l’accueil des enseignes ; page du robot : finalité de recherche | #457 | 31/12 | Amendements 75 et 82, en vigueur. Heures de Paris. Fusion `45c9cedd` (09:26), aucune migration, aucun `fws-appliquer`. CI de main : seul `migrations-check` rouge, pour les 0054, 0055 et 0056 (Supabase figé) ; « Image web » rouge à la seule étape PRIVE-1 ; site sur ce commit à 09:48, pages en 200, les deux textes de `/robot` en ligne. `--base` et `--site` 0 échec, 61 migrations. `EVENEMENTS_MARQUAGE` non posé. **Reste à prouver le 01/01** : première collecte avec les accueils, à 06:07. |
| RATTRAPAGE-1 — source muette relue le jour même depuis une autre machine GitHub (AWS ou Azure), Gobébé ralenti | #459 | 30/12 | Amendement 77, en vigueur. Heures de Paris. Fusion `1f560e1f` (11:13), aucune migration, aucun `fws-appliquer`. CI de main : `migrations-check` rouge, pour les 0054, 0055 et 0056 (Supabase figé), et essai Caddy rouge au premier passage : port 443 pris par `outbound-proxy`, programme de GitHub (CI-443). Site non déployé, resté sain. **Relance unique, avec l’accord de Kamel, à 13:26 : verte** ; « Image web » rouge à la seule étape PRIVE-1 ; site sur ce commit à 13:35, page `/robot` à jour, pages en 200. `RATTRAPAGE` non posé. Paris (Scaleway) : robots.txt des quatre sites lus, tâche supprimée. **Reste à prouver le 31/12** : première collecte avec le rattrapage, à 06:07. |
| OFFRES-1 — Yves Rocher complet, rayons et titres corrigés, attente du verrou des paquets ; limites des jobs et contrôle du jour | #444 | 30/12 | Heures de Paris. Fusion `a5b5d723` (09:45). CI de main : seul `migrations-check` rouge, pour les 0054, 0055 et 0056 (Supabase figé) ; « Image web » rouge à la seule étape PRIVE-1 ; site déployé seul vers 10:07. Sauvegarde à 10:07 (`dump-20261230T090716Z`), restaurée et contrôlée. **`fws-appliquer` de 10:07:41 à 10:08:40, code 0**, attente du verrou des paquets comprise : 2 migrations, 21 titres Mobilia et 85 rayons corrigés, base non redémarrée ; 1 mesure en échec sur 79 (521). Ensuite `--base` et `--site` 0 échec, 61 migrations. Limites : `pipeline` 85 min, `nouvelles-enseignes` 45. Contrôle du jour à 06:45 UTC ; il est aussi parti une fois à 10:08:14, au changement d’horaire. |
| REPRISE-1 — seconde tentative du robots.txt, cause des refus, offres gardées si le site est injoignable ou refuse, King Jouet par tranches | #456 | 29/12 | Amendement 76, en vigueur. Heures de Paris. Fusion `9d48ab10` (13:52), aucune migration, aucun `fws-appliquer`. CI de main : seul `migrations-check` rouge, pour les 0054, 0055 et 0056 (Supabase figé) ; « Image web » rouge à la seule étape PRIVE-1 ; site sur ce commit à 14:15, page `/robot` à jour. King Jouet en simulation depuis GitHub : 18 pages sur 71, 58 fiches lues, 54 offres en stock publiables, 903 s ; 111 candidates non lues, budget de 15 min épuisé. |
| SRC-8 — De'Longhi, Skechers, Puma, Dolidol, King Jouet et Gobébé ; message de fin de collecte dans son propre job | #440 | 28/12 | Amendement 69, en vigueur. Heures de Paris. Fusion `a12e9bb1` (20:06). CI de main : seul `migrations-check` rouge, pour les 0054, 0055 et 0056 (Supabase figé) ; « Image web » rouge à la seule étape PRIVE-1 ; site déployé seul à 20:27, coupure de 4 s au plus (un 502). Sauvegarde à 20:28 (`dump-20261228T192813Z`), restaurée et contrôlée. Verrou des paquets libre. **`fws-appliquer` de 20:28:35 à 20:29:35, code 0** : 1 migration appliquée, rôles et droits appliqués, base non redémarrée ; une mesure en échec (521) sur une sonde d’environ une par seconde. Ensuite `--base` 40 preuves, 0 échec, **59 migrations** ; `--site` 30, 0 échec ; pages en 200. `SOURCES_COUPEES` non posé. **Reste à prouver le 29/12** : première collecte à 29 sources, à 06:07. |
| SRC-6 — Decathlon, iStyle, Playstore, Le Mobilier et Mojaa ; filtres « neuf » et « piraté » | #430 | 27/12 | Amendement 65, en vigueur. Heures de Paris. Fusion `aabb8afb` (09:26). CI de main : seul `migrations-check` rouge, pour les 0054 et 0055 (Supabase figé) ; « Image web » rouge à la seule étape PRIVE-1 ; site déployé seul vers 09:45. Sauvegarde à 09:45 (`dump-20261227T084546Z`), restaurée et contrôlée. **Premier `fws-appliquer` à 09:46 arrêté, code 100** : verrou des paquets tenu par `apt-daily` (09:46:30 à 09:46:35), migration non appliquée, aucune requête en échec sur 84. **Relance unique, avec l’accord de Kamel, de 09:56:01 à 09:56:54, code 0** : 1 migration appliquée, rôles et droits appliqués, base non redémarrée ; 2 requêtes en échec sur 130 (521, même seconde), coupure de deux secondes au plus. Ensuite `--base` 40 preuves, 0 échec, 58 migrations ; `--site` 30, 0 échec ; pages en 200. **Reste à prouver le 28/12** : première collecte à 23 sources, à 06:07. |
| EV-MARQUAGE — les vraies offres de soldes en premier | #428 | 26/12 | Amendement 63, en vigueur. Heures de Paris. Fusion `49f319ae` (09:35). CI de main : seul `migrations-check` rouge, pour la 0054 (Supabase figé) ; « Image web » rouge à la seule étape PRIVE-1 ; site déployé seul vers 09:55. Sauvegarde à 09:55 (`dump-20261226T085550Z`), restaurée et contrôlée. **`fws-appliquer` de 09:56 à 09:57, code 0** : 1 migration appliquée, rôles et droits appliqués, image PostgreSQL inchangée, base non redémarrée. Caddy redémarré une fois : 1 requête en échec sur 139 (521), coupure d’une seconde au plus. Ensuite `--base` 40 preuves, 0 échec, 57 migrations ; `--site` 30, 0 échec ; pages en 200 ; aucune erreur nouvelle de lecture des éditions. Alertes acceptées par Kamel ce jour : « aucune nouvelle offre » pour ambiance-design (ticket 441) et yves-rocher (ticket 442). **Prouvé le 27/12** : première collecte marquée à 06:07 (run 52060674636), lignes « 🏷️ » pour Mobilia et Kiabi, aucune enseigne en soldes. |
| SEO-9 — trois pages prix (`/prix/air-fryer`, `/prix/lave-vaisselle`, `/prix/machine-a-laver`) | #435 | 25/12 | Amendement 66, en vigueur. En ligne le 25/12, contrôle visuel de Kamel fait le 24/12. Un seul modèle ; ajouter un produit = une entrée dans `content/prixLiens.ts`, `content/prix.ts`, `REGLES` (`lib/pagesPrix.ts`) et un dessin (`components/prix/Dessins.tsx`). Règles testées sur les titres réels du 24/12 : 56, 46 et 97 offres. Une offre à moins du quart de la médiane de la page est retirée et signalée au journal du site (« [prix] »). Sous 5 offres : `noindex`, hors sitemap, bloc « Combien prévoir ? » masqué. |
| BIOU-2 — photos de Biougnach, alerte « aucune nouveauté » | #437 | 25/12 | Aucun amendement. Cause : BOT-2 avait durci la règle de robots.txt, un code 400 n’y valait plus « fichier absent » ; le stockage Azure des photos répond 400. Lectures de preuve : 400 `OutOfRangeInput` (run 51765909138), puis 401 avec un en-tête `x-ms-version` que le robot n’envoie jamais (run 51766365919). Correction : 400 vaut de nouveau « absent », comme 404 et 410 ; phrase de /robot mise à jour ; un essai fige la liste complète des codes. Alerte : une source lue sans nouvelle offre n’est plus annoncée « en échec ». Essai de démarrage de MAJ-AUTO-2 fiabilisé. **Reste à prouver le 26/12** : photos lues et brouillons Biougnach rattrapés. |
| MAJ-AUTO-2 — boucle de démarrage du pare-feu et tâches bloquées | #434 | 25/12 | Aucun amendement. Fusion `7ba9037c` (09:47, Paris), CI de main verte, aucune image republiée. Cause : `fws-nftables.service` créait une boucle au démarrage, systemd supprimait une étape ; depuis le 20/12, cloud-init et les tâches apt restaient bloqués. **`fws-appliquer` de 09:48 à 09:49, code 0** : image PostgreSQL inchangée, base non redémarrée. Avant le redémarrage : `demarrage_sans_boucle` et `pare_feu_actif` OK. **Un seul redémarrage, à 10:03** : SSH revenu à 10:03:22, coupure du site d’environ 16 s. Après : système `running` (avant : `starting`), aucune tâche bloquée (avant : 5), cloud-init terminé sans erreur, nom et fichier réseau inchangés. **Passage réel des mises à jour à 10:41:32**, aucun paquet à installer ; ensuite `--base` 0 échec, `--site` 30, 0 échec. **Reste à prouver** : l’installation réelle d’un paquet par ce mécanisme ; le passage du 26/12 vers 06:05 (Paris). |
| BOT-2 — robot strictement signé, arrêt au premier refus, page /robot | #431 | 24/12 | Amendement 64, en vigueur. Fusion `b277768` (20:00, Paris), CI de main verte ; « Image web » et « Image Caddy » rouges à la seule étape PRIVE-1, images publiées et signées sous l’ancien nom ; site déployé avant 20:07. `fws-appliquer` de 20:07 à 20:08, code 0 : image PostgreSQL inchangée, base non redémarrée, Caddy redémarré une fois, 1 requête en échec sur 155 (521). `robot-cle.ps1` lancé une fois à 20:09, code 0 : nouvelle clé posée sur le serveur et dans GitHub, empreinte publique `Xh3Kn21D…` (avant : `IWkMkHw0…`). Contrôles : `--site` 30, 0 échec, répertoire signé à chaque lecture, `no-store`, hors cache ; 4 883 deals avant et après ; textes de /robot et /confidentialite conformes en ligne. Route d’admin image-depuis-lien retirée (BOT-1c sans objet). Première collecte avec la nouvelle clé le 25/12 à 06:07 (Paris) : réussie, contrôle de la clé réussi, aucune erreur de signature (run 51729333733). Le contrôle GitHub `caddy` a échoué une fois sur `cd9e35f` (Caddy muet 30 s), cause inconnue ; réussi sur `d81d0ae`, un diagnostic a été ajouté à l’essai. Demande à Cloudflare non faite. |
| PG-RETOUR — changement d’image PostgreSQL essayé, sauvegardé, contrôlé, avec retour automatique | #427 | 24/12 | Aucun amendement. Fusion `7d00d1d` (09:51, Paris), CI de main verte. Avant l’installation : essai « passage » sur le PC avec les deux vraies images (`ac24bbbd…` vers `c9fb3ed4…`), réussi. **`fws-appliquer` de 09:56 à 09:58, code 0** : sauvegarde complète déposée puis restaurée (38 tables, 289 136 lignes), nouvelle image PostgreSQL `c9fb3ed4…` en service et contrôlée en 14 s, précédente `ac24bbbd…` gardée ; aucun retour automatique, donc non vécu en production. Coupure : base 1,3 s de silence, aucune requête en échec ; Caddy redémarré une fois, 2 requêtes en échec sur 639, 0,8 s. Après : `--base` et `--site` 0 échec, 6 tâches internes, 11 minuteries, WAL archivé, 4 805 deals avant et après ; vague de 13:00 publiée (4 844), 187 lectures sans échec entre 09:59 et 13:06. |
| PRIVE-1 — lecture du dépôt et des images avec une clé ; nouveaux paquets | #423 | 24/12 | Aucun amendement. Fusion `0c650c3` (09:42, Paris), CI de main verte, image du site déployée ; scripts installés avec la PR #427. **Le dépôt reste public, le serveur lit encore les anciens paquets, aucune clé n’est posée** (`--secrets` signale `depot-lecture` et `images-lecture` absentes : attendu). **Constat : `fws-web`, `fws-caddy` et `fws-postgres` sont nés publics.** Le verrou a joué : ils ne contiennent qu’une image vide (étiquette `naissance`). Décision de Kamel du 24/12 : ils restent ainsi jusqu’à la fermeture du dépôt, rien n’y est envoyé, rien n’est supprimé. D’ici là, « Image web », « Image Caddy » et « Image PostgreSQL » finissent en rouge sur main à la seule étape « PRIVE-1 : nouveau paquet non privé ou illisible », après publication et signature sous l’ancien nom ; tout autre échec est anormal. |
| RECH-1 — recherche par mots et liste d’équivalents | #397 | 23/12 | Amendement 61, en vigueur. **En service le 23/12 à 10:02 (Paris)** : fusion `6731cf3` (09:56), CI de main verte, image signée installée par le serveur, 0 échec sur 115 requêtes de santé. Site public, avant puis après : frigo 1 puis 119, samsung tv 0 puis 47, airfryer 0 puis 55, machine à laver 81 puis 95, tv 156 puis 142, téléphone 17 puis 33, vide 4 602 et 4 602 ; 46 à 61 ms, 443 ms pour la toute première requête ; mémoire du conteneur web 120,8 puis 120,5 Mio. Contrôle visuel de Kamel sur téléphone : bon. Mots entiers, équivalents français/arabe/darija (132 groupes, `apps/web/src/lib/recherche/`), puis début de mot, puis faute de frappe, décidés par une seule fonction ; le curseur porte le niveau. Aucune migration, aucune écriture, aucun texte visible. CI complète verte, suite d’intégration comprise. RECH-1b : les titres sont comparés en mémoire (corpus des offres publiées relu au plus toutes les 60 s, 30 000 offres au plus, erreur explicite au-delà) ; la liste et le total reçoivent les identifiants trouvés, les conditions de statut, ville, rayon et type restent en SQL. Aucun index, aucune migration. Recette (63d3898) : tv 17 ms (liste) et 8 ms (total) contre 35 et 26 ms avant RECH-1 ; base jetable à 20 000 offres : 2 à 31 ms (liste) pour les six recherches mesurées. Correctif trouvé sur la recette : une enseigne écrite en un mot (« Monjouet.ma ») est trouvée par « mon jouet ». |
| APRES-BASCULE-1 — mode « api » exigé, sonde du site, déclenchements GitHub par le serveur | #422 | 23/12 | Aucun amendement nouveau (trois passages du contrat mis à jour, textes validés le 22/12). Fusion `6784226` (09:32, Paris), CI de main verte, essai « coupure » compris ; `fws-appliquer` 09:43 ; secret `hc-site` posé par Kamel ; activation 09:49 : 6 tâches internes et 11 minuteries, aucun pipeline lancé. Contrôles de 09:55 : `--site` 29, `--base` 34, `--secrets` 4, 0 échec ; sonde « ok », signal reçu par Healthchecks.io. **Déclenchement par le serveur** : prouvé le 23/12 : `fws-taches@securite` à 10:17:00 (Paris), `securite-quotidienne.yml` démarré à 10:17:01 en `workflow_dispatch`, réussi (run 51295857856) ; `surveillance-site.yml` pas encore constaté. **Constats** : la PR touchait `apps/` et `ops/vps/ci/caddy-*`, donc sa fusion a aussi publié une image du site (installée seule à 09:38, 0 échec sur 127 requêtes) et une image Caddy, non installée (déployeur en code 1 à 09:41 ; refus attendu, correctif dans la PR #414 non fusionnée ; motif non lu, journal illisible pour `kamel`). `fws-appliquer` a **redémarré Caddy** (09:43, une réponse 521 relevée), accepté après coup par Kamel |
| BASCULE — base, authentification, images et tâches planifiées sur le serveur ; Supabase figé | #419, #420 | 22/12 | Aucun amendement. Maintenance de 13:30 à 14:39 (Paris). Données : 30 tables, 0 écart, 8 249 deals, 174 416 relevés ; images : 8 236 sur 8 236. `/api/sante` : base « serveur », `auth_mode` local, images « disque ». 6 tâches pg_cron et 8 minuteries actives sur le serveur, 0 sur 10 chez Supabase. `ingestion-essai.yml` depuis GitHub : 200. Compte administrateur recréé. `fws-verifier --site`, `--base`, `--secrets` : 0 échec. **#419** (`4836826`) : `--admin production` et `--ingestion essai-production`. **#420** (`0bf00cd`, fusionnée et installée pendant la bascule, par exception de Kamel) : l’activation des tâches échouait (`role "fws_taches" can not log in`), car `base-roles.sql` ne posait les options qu’à la création des rôles ; `fws_taches` et `fws_proprietaire` remis au niveau, essai de CI partant des rôles du 16/12, contrôle ajouté à `fws-verifier --base`. **Plus de retour à Supabase** ; `INGESTION_MODE=base` ne doit plus être utilisé. `db-backup` désactivé. Rien n’est supprimé : ni Supabase, ni Vercel, ni la clé `recette_repetition`. **BASCULE contrôlée le 23/12** : collecte lancée par le serveur à 06:07 (Paris), réussie en 18 min (run 51253105822, 250 deals programmés) ; vague de 22:00 du 22/12 : 60 deals ; sauvegardes de la nuit réussies (base 00:35 et 06:35, images 02:40) ; double authentification et accès à `/admin` par Tailscale confirmés par Kamel le 22/12 vers 14:46 ; empreinte `c63aaabca433` des scripts du NAS confirmée par capture à 14:48. |
| FUSION-399 — SEC-AUTO-1 (correctifs de sécurité automatiques, amendement 62) fusionné et installé ; **notre image Caddy NON installée** | #399, #413 (#414 ouverte, non fusionnée) | 21/12 | Aucun pipeline, `INGESTION_MODE`, sudoers ni PR 397/400 touchés. **#399** : commit de fusion `0b2c470` (16:09), CI complète verte (Trivy bloquant) ; conflits `caddy-essai.yml`, `ops-vps.yml`, `provision.sh` résolus en gardant tout main ; raccord : `site_valider_caddy` valide avec l’image portée par `fws-caddy:actuel` (ou l’image d’amorçage), `fws-verifier` lit cette étiquette et accepte l’image officielle d’amorçage tant que la nôtre n’est pas installée. **Installation** : `fws-appliquer` 16:10 (un seul recréé de Caddy), `--site` 27 OK 0 KO, `--base` 31 OK, `--secrets` 3 OK ; minuterie `fws-caddy-deployer` active ; 70 requêtes à environ 2 s d’écart pendant l’installation, toutes 200 (coupure inférieure au pas de mesure). **#413** (`e20834d`, installée 16:30) : `caddy-image.yml` ne démarrait pas (« workflow file issue » : nom d’étape avec « : » sans guillemets), corrigé ; contrôle PyYAML + actionlint en CI ; les deux déployeurs ne font rien pendant la maintenance ou une bascule (journal seul, sans alerte). **Image publiée et signée** par `caddy-image.yml` sur main (2ᵉ tentative, 16:36 ; digest `bcc9db04…`, v2.11.9). **Non installée** : au passage de 16:40 le déployeur a refusé l’image à la validation : `docker run --cap-drop ALL` sans `--cap-add NET_BIND_SERVICE` ne peut pas exécuter notre binaire (`setcap`) : `exec /usr/bin/caddy: operation not permitted` (reproduit en local) ; les essais CI simulaient docker et ne pouvaient pas le voir. **#414** (correctif + exécution réelle dans `caddy-image.yml`, journal du déployeur dans `--logs-site`) : CI verte, **fusion refusée par Kamel, laissée ouverte en brouillon, à reprendre après la bascule avec l’étude des échecs du job « coupure »** (2 à 7 requêtes en échec pendant la validation d’une configuration invalide, sur plusieurs runs depuis 15:09, passé après relances). **En service : Caddy officiel 2.11.9, condensat `003a9780…6836f0`.** `securite-quotidienne.yml` non lancé (premier passage prévu à 09:17 UTC le 22/12). **Non prouvé** : installation et retour arrière automatique de notre image (jamais exécutés), message Discord du refus et marqueur d’échec du digest (journal du déployeur illisible pour `kamel`), état du job `coupure` hors des runs observés. Le digest refusé ne sera pas retenté : une nouvelle publication est nécessaire |
| SECRETS-1 — `fws-verifier --secrets [--github]` : contrôle en lecture seule des secrets d'envoi | #411 | 21/12 | Aucun amendement, ni pipeline, ni sudoers. `--secrets` : pour `github-dispatch`, `discord-alerte` et `resend-api-key`, présence, droits root 0600 et forme (`github_pat_` ; webhook Discord `discord.com` ou `discordapp.com` ; `re_`), sans afficher aucune valeur, ni début, ni longueur. `--secrets --github` : un seul GET (liste des workflows du dépôt) avec le jeton, code HTTP affiché ; aucun POST, aucun dispatch. Essai de CI `ops/vps/ci/verifier-secrets-test.sh` (verdicts, sortie exacte sans valeur, fichiers inchangés, 200/401/403/404/500/réseau, un seul GET, aucun POST). **Fusionnée le 21/12, commit de fusion `9215aa6`, installée avec `fws-appliquer`.** **État sur le serveur (21/12, 15:5x Paris)** : les trois secrets présents, root 0600, forme conforme ; GET GitHub **HTTP 200** (lecture d'Actions accordée, `pipeline-quotidien.yml` active ; l'écriture, nécessaire au dispatch, n'est pas éprouvée sans POST). NAS : dernière récupération le 21/12 à 14:16 UTC ; les `GET /recu?…` et `GET /controle?…` en 404 sont des signaux voulus de `recuperer-base.sh` (seule la ligne du journal de Caddy compte), sans effet sur la rétention, les alertes ni Healthchecks. |
| FUSION-398 — Caddy 2.11.9 en production (CADDY-1, CADDY-2, CADDY-3) | #398, #408, #409 | 21/12 | Aucun amendement, ni pipeline, ni `INGESTION_MODE`, ni sudoers. **Fusions par commit de fusion** : #398 `97e32bf` (Caddy 2.11.9 épinglé par condensat `003a9780…6f0`, essai CI du vrai Caddyfile : 23 essais, 0 écart), #408 `e3f7d54` (CADDY-2 : `provision.sh` fait `docker pull` puis `caddy validate` avec l’image prévue dans un conteneur jetable AVANT d’écrire le moindre fichier ; échec = `provision` s’arrête, fichiers et Caddy en service intacts ; plus de validation tardive qui n’avertissait que ; `restart` seulement si `up -d` n’a pas recréé le conteneur ; essai CI `validation` : valide, valide même image, invalide), #409 `96bb387` (CADDY-3 : `fws-verifier --site` lit l’image, le condensat et `caddy version` du conteneur en service et échoue si le Compose installé dit autre chose ; essai CI `verifier`). **Installation** : `fws-appliquer 96bb387` le 21/12 à 14:44 (Paris), 62 s, code 0 ; validation de la configuration avec 2.11.9 avant la recréation, une seule recréation de Caddy. **Coupure vue de l’extérieur** (une requête environ toutes les 1,3 s sur `https://fidwastafid.com/`) : 67 requêtes, 67 réponses 200, plus long silence 1,41 s (= la cadence de la sonde) : coupure inférieure au pas de mesure (CI : 0,7 s). **Preuves** : accueil 200 ; `www` 308 vers le domaine nu ; `/admin`, `/ADMIN`, `/%61dmin`, `/api/v1/admin` 404 ; `/api/sante` ok ; GET signé de l’API d’ingestion depuis un runner GitHub (`ingestion-essai.yml`) 200 ; recette 8444 : 200 (`/` et `/api/sante`), `fws-verifier --recette` 0 échec ; sauvegardes 8445 : `fws-verifier --base` OK (manifeste servi, écriture refusée) ; `fws-verifier --site` **0 échec**, image `caddy:2.11.9-alpine@sha256:003a9780…6f0`, `caddy version` v2.11.9. Journaux de Caddy sur 11 minutes : aucune erreur de négociation TLS ni de `client_auth` ; une ligne d’erreur au démarrage (`pki.ca.local` : installation du certificat racine de l’AC locale `tls internal` impossible, conteneur en lecture seule) et un avertissement d’interruption de réponse de l’amont de la recette (172.30.10.10, requête venant d’une adresse Tailscale), non comparés à l’ancienne version (journaux perdus à la recréation). Le 8445 n’est pas joignable depuis le poste de Kamel (000), joignable depuis le serveur. **Retour arrière : non utilisé.** **Ancien condensat : `4c6e91c6…` probable, non vérifié** (l’ancien Compose épinglait l’étiquette `caddy:2.10-alpine` sans condensat ; `kamel` n’a pas accès à Docker, lecture impossible avant l’installation). Retour arrière prévu : `fws-appliquer a13298c` (remet l’étiquette 2.10 depuis l’image locale) : **non prouvé**, jamais exécuté. |
| POLICES-1 — polices dans le dépôt (`next/font/local`), plus aucun téléchargement à la construction de l’image web | #406 | 21/12 | Aucun amendement, ni pipeline, ni dépendance. Cause : « Image web » échouait quand `fonts.googleapis.com` ne répondait pas (`next/font/google` télécharge 4 familles à chaque construction). Remède : 25 fichiers woff2 (499 032 octets) de la construction du 21/12 dans `apps/web/src/fonts/`, avec les licences OFL (SIL Open Font License 1.1) et un README (source, versions, SHA-256 de chaque fichier) ; 14 appels `next/font/local` (un par sous-ensemble, mêmes plages Unicode), 33 `@font-face` identiques à l’ancien (graisse, style, display, plage, fichier), mêmes fichiers préchargés (Scheherazade arabe seulement), mêmes polices de repli ajustées. Contrôle de CI `tests/policesLocales.ts` (lancé par `pnpm test`) : échoue si le chargeur Google de `next/font` réapparaît dans le code, si un fichier n’est pas décrit au README avec son SHA-256 exact, si un chemin cité n’existe pas. **Preuves** : image construite avec `fonts.googleapis.com` et `fonts.gstatic.com` bloqués (`docker build --add-host … :127.0.0.1`, blocage vérifié par un témoin) : réussie, alors que la même construction sur `main` échoue (« Failed to fetch … from Google Fonts ») ; sur la recette, 4 pages × 360 et 1280 px, avant (`main` `ec141eb`) et après (`c24c883`) : **0 pixel différent sur les 8 captures**, mêmes fichiers de polices servis (mêmes tailles, 367 328 octets distincts, 11 fichiers), aucune violation de la CSP, aucun hôte extérieur. Mesure : horloge de la page figée (la bannière arabe de l’accueil s’écrit au minuteur, d’où une phase différente d’une capture à l’autre). CI verte, Trivy bloquant passé. Même PR : `bascule-ordre.md` étape A2, durée mesurée 701 s (7 992 images, 290 Mo) au lieu de l’estimation de 6 min. **Fusionnée le 21/12 (13:40 Paris), commit de fusion `8a64328`** ; déployé : `/api/sante` ok, commit `8a64328`. Production : accueil, une fiche et `/ar` servent leurs polices en 200 (4, 4 et 10 fichiers woff2 ; 195 628, 195 628 et 354 220 octets, comme sur la recette), aucune erreur de police, aucune requête vers Google. |
| FIX-DATA4B — clés d’images par SQL, minuteries de purge, requête du vérificateur, `preparer` complet | #404 | 21/12 | Aucun amendement. Quatre défauts constatés sur le vrai serveur après #395. (1) `fws-images copier production --cles supabase` : 404, car le schéma `public` est volontairement retiré de l’API Data de Supabase (INCIDENTS, décisions 0008/0011/0021, canari de `RUNBOOK-securite.md`) : les clés sont lues par la connexion SQL de la production (5432, conteneur jetable, session en lecture seule), aucun réglage Supabase modifié. (2) `fws-purges-images.timer` et `fws-purges-lignes.timer` jamais installées par `provision.sh` (`fws-taches activer` aurait échoué) : installées, inactives, essai ajouté (chaque minuterie de la liste est installée, aucune activée). (3) `verifier.sh` : `SQL_TACHES_ACTIVES` perdait ses guillemets (erreur SQL, lecture « vide » silencieuse) : corrigée, essai sur base jetable. (4) `fws-bascule preparer` s’arrêtait au contrôle des images (zéro clé = erreur) avant `reseau-web` : tous les contrôles sont faits et affichés, sortie en échec s’il y en a un, images « non vérifiable avant l’import » sans donnée ; essai ajouté. Fusion `dbaa71b`, installée sur le serveur le 21/12 à 09:53 (Paris) : `fws-verifier` 0 échec, plus aucune erreur SQL, 8 minuteries installées et inactives |
| FUSION-395 — DATA-4b (tâches du serveur, images sur disque, commande de bascule) fusionné, installé, **non activé** | #395 | 21/12 | Commit de fusion `f73e68b` (08:56 Paris). Déploiement du site : « Image web » en échec une fois (téléchargement d’une police Google par `next/font`), réussi à la relance sans changement (09:10) ; `/api/sante` : `f73e68b`, ok, `base_utilisee` supabase, `auth_mode` supabase, `stockage_images` supabase. Installation serveur (`fws-appliquer`, 09:18) : 2 migrations du serveur (4 au total avec auth), réseau `fws-data` présent (interne), `fws-verifier` 0 échec. **Rien n’est activé** : 0 tâche pg_cron, 8 minuteries inactives (sauvegarde des images comprise), `DATABASE_URL`, `AUTH_MODE`, `STOCKAGE_IMAGES`, `INGESTION_MODE` inchangés. Étape A2 de `bascule-ordre.md` : copie des images, 7 992 attendues, 7 992 copiées, 0 manquante, 0 échec, **701 s**, 290 Mo, 60 Go libres (16 %). Sauvegardes de la base du serveur : WAL de 10:18 déposé, `archivés=38 échecs=0`, aucune archive d’images dans le manifeste. **Non prouvé** : connexion du site à la base du serveur par `fws-data` (ligne `reseau-web` de `preparer` : aucune donnée importée, contrôle impossible avant l’import) ; état Healthchecks (aucun accès depuis la session) ; récupération par le NAS (inchangée par construction, non constatée) |
| FIX-VERIF — refus 400 de `POST /ingestion/verifications` | #402 | 21/12 | Aucun amendement. Run 50732765893 : 37 candidats évalués, HTTP 400, aucune ligne écrite. Causes prouvées par `apps/web/tests/verificationsSchema.ts` (échoue sur main) : `offre.prix` null (rupture), `reponse.erreur` > 500, `reponse.urlFinale` > 2 000, `deal.titre` > 500. Schéma : prix et barre nombres finis ou null ; le pipeline tronque. Refus 400 de l'ingestion : chemin du champ (`verifications[12].offre.prix`), jamais la valeur. Autre route à risque corrigée : détail de source retirée (> 300). Déployé : `fce46dd`. Le workflow du jour n'a pas été relancé |
| SEO-10 et SEO-11 — page en arabe `/ar` et titres | #385 | 20/12 | Amendements 59 et 60 en vigueur. `/ar` en production : 12 photos affichées, `lang="ar"` et `dir="rtl"` sur le bloc de la page, canonical, hreflang dans les deux sens, `/ar` au sitemap des hubs, lien « العربية », 0 bouton coupé, 0 erreur de console ; LCP mobile simulé médian 1,88 s, CLS 0,041. Première image de main en échec (`next/font`), relancée sans changement : succès |
| OPS — règle sur les blocages, renouvellement des secrets d'ingestion, collecte en mode « api » | #394 | 20/12 | Aucun amendement. Règle ajoutée à CLAUDE.md et à la skill (s'arrêter et demander quand une protection bloque). `ingestion-secrets.ps1` corrigé sous PowerShell 5.1 (bannière SSH). Secrets renouvelés le 20/12 à 14:11 (Paris) ; essai signé HTTP 200 ; `INGESTION_MODE=api` posée à 14:15:55 (retour arrière : `base`) ; première utilisation réelle : cron du 21/12 05:07 UTC. |
| MAJ-AUTO — surveillance des mises à jour automatiques | #392 | 20/12 | Aucun amendement. Délai de 30 min sur `apt-daily.service` (aucun sur `apt-daily-upgrade`), anomalies à 48 h (règles REDEM-1), preuves de `fws-verifier` (dernier passage réussi 20/12 à 13:17, prochain 21/12 à 06:42). Cause de l’arrêt du 15 au 20/12 : non prouvée |
| DATA-3b — collecte branchée sur l’API d’ingestion, mode « base » | #384 et #391 | 20/12 | Collecte en mode « base » (INGESTION_MODE absente) ; `fws-appliquer --ingestion essai-recette` et `essai-recette-fin` ; dépôt réel des 18 archives du 20/12 sur la recette : 18 « termine », 401 sans signature, nonce rejoué refusé, 413 par Caddy à 4,1 Mo et par l’application à 5 Mo, production inchangée. **API de production ouverte le 20/12** (`INGESTION_ACTIVE=on`, GET signé depuis un runner GitHub : 200, `INGESTION_MODE` absente). `ingestion-secrets.ps1` échouait sous PowerShell 5.1 (bannière SSH sur stderr) : corrigé au lot suivant |
| DATA-3a — module d’insertion partagé et API d’ingestion, fermée à la livraison puis ouverte le 20/12 | #383 | 20/12 | Cinquante-septième amendement. Code déployé (`b32024b`), **API fermée à la livraison** : aucune variable `INGESTION_*`, routes en 404 ; **ouverte en production le 20/12 après-midi** (`INGESTION_ACTIVE=on`, voir DATA-3b). Migration 0053 appliquée en production Supabase le 20/12 à 10:39 (Paris, port 5432) : 3 tables vides, RLS activée, aucun droit pour `anon`, `authenticated`, `service_role`, purge non exécutable ; appliquée sur la base du serveur par `fws-appliquer`. Limites de corps Caddy (4 Mo sur `/api/v1/ingestion/*`, 12 Mo ailleurs). Parité relancée sur le résultat de la fusion : 0 ligne différente sur les 6 tables (A/B et A/C), 18 dépôts rejoués sans changement. **Non prouvé en production** : les 413 (l’application répond avant de lire le corps tant que l’API est fermée) ; prouvés par un essai local avec les mêmes blocs Caddy |
| IMAGE-1 — correctifs Alpine quotidiens dans l’image web | #388 | 20/12 | Aucun amendement. `apk upgrade --no-cache` dans l’étape finale, argument `CORRECTIFS_DU` (date calculée une fois par exécution, passée à l’analyse et à la publication). Trivy reste bloquant, sans exception. `busybox`, `busybox-binsh`, `ssl_client` : 1.38.0-r9 puis 1.38.0-r13 ; image 342 puis 344 Mo ; utilisateur non root conservé |
| FIX-BOUTON — bouton principal des cartes coupé sur mobile | #386 | 20/12 | Aucun amendement. Fusionné le 20/12 ; l’image n’a été construite qu’après IMAGE-1 (Trivy bloquait). En production à 360, 390 et 1280 px sur `/`, `/categorie/electromenager` et `/enseigne/biougnach` : 0 bouton coupé, 0 débordement, une seule ligne |
| REDEM-1 — redémarrage du serveur, alertes de santé par anomalie | #387 | 20/12 | Aucun amendement. `fws-redemarrer etat|maintenant|si-necessaire` (via `fws-appliquer --redemarrer`), minuterie `fws-redemarrage.timer` à 03:30 (Paris, sans rattrapage), `Automatic-Reboot` désactivé, alertes de santé rappelées une fois par 24 h et fin annoncée. Redémarrage fait le 20/12 : coupure du site d’environ 17 s, `fws-verifier` 120 OK avant et après. Cause du raté du 18/12 : non établie ; mises à jour automatiques : `apt-daily.timer` n’avait pas tourné depuis le 15/12 09:53 et `apt-daily-upgrade` s’est exécuté en rattrapage au démarrage du 20/12 (09:47) : elles ne tournaient plus du 15 au 20/12, cause non prouvée, reprise à confirmer le 21/12 à 06:24 ; aucune mise à jour de sécurité en attente |
| DEP-1 — mise à jour groupée des dépendances du site et de l'outillage | #376 | 17/12 | Aucun amendement, aucune migration, aucun texte visible. `typescript-eslint` ^8.76.0 et dix overrides de dépendances imbriquées (`pnpm-workspace.yaml`). `pnpm audit` : 71 → 30 alertes, critique 1 → 0 ; alertes Dependabot : 63 → 31. Empreinte du pipeline inchangée (113 paquets, avant, après et après fusion). `.gitattributes` : LF forcé pour le code (garde-fou-robot vert sous Windows). `.github/dependabot.yml` : groupes `pipeline` puis `site-et-outillage`. Alertes restantes : undici 7, css-what, sharp 0.35.3, semver 7.8.5 (pipeline) et zod (corrigé en 4.6.6 seulement, déclencheur n° 1 atteint, chantier DATA-3 avec zod-to-openapi 9). Servi en production : `387dcd2`. |
| DISJ-1 — disjoncteur relevé à 20 000, information à 15 000, alerte d’anomalie | #374 | 17/12 | Cinquante-sixième amendement. `DISJONCTEUR = 20000`, `SEUIL_INFORMATION = 15000` (`_lib/plafondInsertion.mjs`) ; ligne « ⚠️ Anomalie » dans le message de fin de run (`signaler-fin-run.mjs`) au-delà de 1 500 insertions, sans arrêt. Aucune migration. Règle de remise, plafond de 100, vagues et vérification d’expiration inchangés. Le disjoncteur à 3 000 avait arrêté les nouveautés le 17/12 (2 982 publiés + 13 programmés, 8 insertions au dernier run). Premier run avec les nouvelles valeurs : le cron du 18/12 à 05:07 UTC ; environ 1 800 deals retenus en attente, l’alerte d’anomalie peut donc partir ce jour-là sans être une panne. |
| DATA-4r — restauration de la base du serveur depuis une archive déchiffrée sur le poste | #372 | 16/12 | Aucun amendement, ni pipeline, ni workflow, ni dépendance, ni base Supabase. Production web inchangée (`auth_mode=supabase`). `ops/poste/restaurer.ps1` (clé jamais sur le serveur) et `fws-appliquer --base-restaurer` (production, recette ou essai ; instant donné ; `--remplacer` avec sauvegarde préalable ; retour arrière en cas d’échec), `--base vider`. Exercices sur le serveur : dump de 263 lignes restauré à l’identique (23 s), état à un instant donné vérifié en base jetable, base remise vide, `fws-verifier` sans échec. Recette et `--remplacer` exercés en CI seulement. DEX § 12.5, DAT § 12.14. |
| SEO-H — titres des cartes en `h3` sous les sections des pages événement | #370 | 16/12 | Aucun amendement, ni pipeline, ni base, ni dépendance, ni texte visible. Accueil, recherche, catégorie et enseigne gardent `h2` : aucun titre de section, un `h3` créerait un saut. Fiche et calendrier déjà corrects. Test `planTitres.tsx` (vraies pages, données simulées). Comparaison avant/après en local : 16 paires (ordinateur, mobile), 0 pixel différent ; capture automatisée de la recette non faite (certificat interne). **K1** faite par Kamel sur la recette. Fusion `784f7da`, production vérifiée à ce commit (8 pages en 200), CI et Trivy verts. **Clos le 16/12.** |
| DATA-4a — base PostgreSQL du serveur (vide), droits et sauvegardes chiffrées | #366 à #368 | 16/12 | Aucun amendement, ni pipeline, ni dépendance, ni base Supabase. Production web inchangée (`auth_mode=supabase`). Sur le serveur : PostgreSQL 17 + pg_cron signée, réseau interne sans port publié, rôles par service (584 essais de droits en CI, `base-donnees.yml`), 53 migrations rejouées, schéma identique à la recette. Sauvegardes : dump 6 h et base physique hebdomadaire restaurés puis chiffrés, WAL toutes les 15 min, battements Healthchecks.io, alerte Discord ; le NAS les récupère par Tailscale (liste de contrôle en place). `fws-verifier` : 0 échec. Déchiffrement essayé par Kamel avec sa clé. Procédures au DEX § 12, architecture au DAT § 12.13 |
| EV-CONTENU-a — soldes d’hiver : questions fréquentes et lien au pied de page | #364 | 16/12 | Aucun amendement, ni pipeline, ni base, ni dépendance. Bloc « Questions fréquentes » sous la liste de `/bons-plans/soldes-hiver` (configuré par événement, `faq` dans `content/hubs.ts`, `null` ailleurs), sans données structurées ; lien « Soldes d’hiver » au pied de page (K1). Textes validés par Kamel le 16/12, réponses 2 et 3 révisées avant la recette. K2 faite sur la recette. Production vérifiée au commit `445fa07` : 200, indexable, au sitemap, bloc et lien présents. Revue SEO : rien de bloquant ; remarques : titres des cartes en `h2`, au même niveau que « Questions fréquentes » ; aucune offre de soldes dans la liste avant EV-MARQUAGE ; title hors saison sans année (texte validé). **Clos le 16/12.** |
| EV-PAGES — pages événement à deux blocs, soldes d’hiver indexable | #361 | 16/12 | Amendements 54 (et complément du contrôle K1) et 55. Site seulement : ni pipeline, ni base. Mise en page des pages événement inchangée ; frise et bandeau : offres rattachées d’abord, complétées par les meilleures du moment ; liste : « Offres annoncées par les enseignes » par pages de 24, puis « Autres bons plans du moment » jusqu’à 24, tous rayons avec les filtres ; repère « promos en cours » = offres de la page ; croissant et lanterne réservés au Ramadan et à l’Aïd, étoile neutre pour les soldes et la rentrée ; règle de remise SEUIL-1. `/bons-plans/soldes-hiver` indexable et au sitemap. `GET /api/v1/deals?evenement=`. Aucune offre rattachée tant qu’EV-MARQUAGE n’est pas livré. Production vérifiée au commit `8e6b619`. Amendement 55 validé par Kamel le 16/12. **Clos le 16/12.** |
| DATA-2b — authentification locale, partie 2 | #356, #357 | 16/12 | Aucun amendement. Production inchangée (`AUTH_MODE` absent = Supabase ; `/api/sante` au commit `34e6a10`, `auth_mode=supabase` ; aucune table `auth_app` chez Supabase). Mode local (recette) : mot de passe oublié (lien 1 h, usage unique, sessions fermées), suppression de compte, admin avec TOTP, 10 codes de secours et session de 8 h, limitations, Turnstile à l’inscription et à l’oubli, message « adresse e-mail pas encore confirmée », variables des e-mails échappées ; `fws-appliquer --recette-admin` et `--admin-totp-reinit`. **K1** (textes validés, retouche « Vérification… ») et **K2** (contrôle sur la recette) faites par Kamel le 16/12. SPF et DKIM présents ; DMARC `p=none` ajouté par Kamel, vérifié. `fws-verifier` complet : 89 preuves, 0 échec. DAT 1.17, DEX 1.19. Connexion et vote en production contrôlés par Kamel (16/12). Relecture du TOTP (PR fix-totp-admin) : code comparé en temps constant, essai réservé avant vérification (une rafale simultanée dépassait la limite de 5), vecteurs de la RFC 6238 dans les tests. Limitations (PR fix-limitations-atomiques) : la connexion lisait le compteur avant de compter (20 mots de passe vérifiés en rafale au lieu de 5) ; essai désormais compté avant vérification. Les autres limites étaient déjà atomiques ; chacune a son test de rafale. À la BASCULE : recréer le compte admin de Kamel avec TOTP. |
| EV-AUDIT — audit en lecture seule des pages et marquages d’événements chez les enseignes | #352 à #354 | 16/12 | Aucun amendement, ni pipeline, ni base, ni site. Deux runs sur runner (49760643287, 49763135690 ; 289 requêtes, 0 hors domaine, 0 refus robots), 18 sources classées. Pages d’événement (S1) : guzelhome, kiabi, mobilia, monjouet ; bringo à confirmer (rayons listés, non lus). Libellés produits (S2) : guzelhome, monjouet, kiabi, universparadiscount. Faux positifs : vincicosmetique, ab-maroc (« soldé » seul n’est pas un signal). yves-rocher : page soldes en 403, non collectable. **Clos le 16/12.** Pour EV-MARQUAGE : « White Friday » équivaut à « Black Friday » (décision de Kamel), badges d’excellence à revérifier. Au second passage, 37 requêtes (ab-maroc, ambiance-design) envoyées par une fonction du script : robot déclaré, signées, robots.txt respecté. Rapport : `docs/audits/ev-audit/rapport.md`. |
| DATA-2a — authentification auto-hébergée (Better Auth) derrière `packages/auth`, interrupteur `AUTH_MODE` | #346, #347, #349 | 16/12 | Aucun amendement. Production inchangée (`AUTH_MODE` absent = Supabase ; `/api/sante` annonce `auth_mode=supabase` ; aucune table `auth_app` chez Supabase). Recette en `AUTH_MODE=local` : schéma `auth_app` (migrations séparées, refusées sur Supabase), inscription, confirmation, connexion, session, Bearer, déconnexion ; e-mails Resend, expéditeur et deux modèles validés par Kamel le 16/12 (liens 24 h et 1 h), destinataires en liste fermée. Session locale des membres : 30 jours glissants, renouvelée à la visite, au plus une fois par jour (#349 ; session admin 8 h avec TOTP en DATA-2b). **Défaut connu en production** : en mode Supabase un membre est déconnecté au bout d'1 h (jeton jamais renouvelé par le site) ; il disparaîtra avec la BASCULE, pas de correctif côté Supabase (décision du 16/12). **K1 à K3 faites.** `fws-verifier` complet : 89 preuves, 0 échec. Connexion et vote en production contrôlés par Kamel (16/12). **DATA-2b** : mot de passe oublié, modification et suppression du compte, TOTP admin (sessions 8 h), limitation des tentatives et des inscriptions répétées, contrôle du pseudo repris dans l'e-mail. Commits de fusion : `90b72e7`, `df0d1f6`, `e1b2572`, `9e606d3`, `70b01c8`. Production contrôlée à `9e606d3` (`auth_mode=supabase`). **Lot clos le 16/12/2026.** |
| REC-1 — recette sur le serveur OVH (pile séparée, copie anonymisée, déploiement d'une branche) | #340 à #343 | 15/12 | Aucun amendement. Image `ghcr.io/flakpak/fidwastafid-postgres` (PostgreSQL 17 + pg_cron, base épinglée par condensat, gosu recompilé, correctifs Debian, Trivy sans alerte, signée sans clé). Pile Compose `fws-recette` (réseau `data` interne sans Internet, aucun port publié, mémoire et CPU plafonnés), données sous `/srv/fidwastafid-recette`, base `fidwastafid_recette`, rôles `_recette`, secrets générés sur le serveur (root 0600). Servie par Caddy sur l'adresse Tailscale, **port 8444** (`https://fws-app.tail8dc3a2.ts.net:8444`, même certificat interne que 8443), 8444 ouvert sur `tailscale0` seulement. `fws-appliquer --recette-charger` : pg_dump lecture seule des schémas `public` et `analytique` (mémoire seulement), restauration, anonymisation (pseudos `membre-<n>`, admins, journal_audit, rate_limits, declenchements vidées, e-mails hors `@recette.invalid` : 0, tâches pg_cron : 0 active), relancé trois fois : résultat identique, comptages identiques à la production hors tables vidées. `--recette-deployer <branche>` : image `recette-<branche>-<commit>` construite et signée par `recette-image.yml` (Trivy bloquant, clés Turnstile de test de Cloudflare), signature vérifiée avant déploiement, `/api/sante` au bon commit, retour à l'image précédente en cas d'échec ; démonstration avec une branche jetable (supprimée), retour à `main`. Écarts de portabilité : `docs/migration/ecarts-portabilite.md` (1 erreur de restauration bénigne ; 8 au premier essai, corrigées ; extensions http et Vault : 0 erreur mais 3 fonctions et 10 tâches pg_cron à traiter en DATA-4). Pages comparées : identiques, hors `robots.txt`, `sitemap.xml` (adresse du site) et images (404, bucket non public). Limites assumées jusqu'à DATA-2 : authentification et stockage encore chez Supabase (aucune clé en recette), collecte et envois désactivés. Un changement sans effet en production (`dealImageStorage.ts`, repli sans clé) a redéployé la production automatiquement au commit `61f9fed`. Scan externe : 8444 fermé. Mesures : mémoire utilisée 753 → 1 002 Mo sur 7 757 ; disque 3,5 → 4,5 Go sur 74 ; temps de réponse de la production (médiane) 55 ms avant, 61 ms pendant un chargement, 55 ms après. Commits de fusion : `edc0b11`, `61f9fed`, `226c19a`, `21ff9ac`. DAT 1.15, DEX 1.17. **K1 faite** : Kamel a ouvert la recette (15/12/2026) et confirmé qu'elle s'affiche. **Lot clos le 15/12/2026.** |
| SITE-1 — site fidwastafid.com servi par le serveur OVH (Supabase conservé), Cloudflare en proxy, Vercel arrêté | #309 à #321 | 15/12 | 49e amendement **en vigueur** (15/12/2026). Bascule DNS le 15/12 à 10:50 (Paris), après un essai interrompu au bout de quelques secondes (520 : Authenticated Origin Pulls n'était pas activé : réglage `tls_client_auth` de la zone). Image `ghcr.io/flakpak/fidwastafid-web` (Node 24, non root, lecture seule), construite et analysée par Trivy (zéro alerte bloquante après mise à jour de Next 15.5.29 et de sharp), signée cosign sans clé ; `fws-deployer` (2 min) vérifie la signature avant de déployer et revient seul à l'image précédente en cas d'échec de santé (démontré). Caddy en réseau hôte : 443 exige le certificat client Cloudflare, `/admin` et `/api/v1/admin` y sont en 404, administration sur l'adresse Tailscale (8443), `fws-maintenance on/off`. Unités de supervision durcies. Surveillance externe toutes les 15 min (`surveillance-site.yml`). `/api/sante` ajoutée ; `APP_ENV` remplace `VERCEL_ENV` ; Vercel Analytics retiré (bandeau cookies et deux sections de `/confidentialite` masqués en attente de validation). Vercel : projet et déploiements conservés pour le retour arrière. |
| MESURE-1 — mesure d'audience sans cookie (Cloudflare Web Analytics) | #331 à #337 | 15/12 | **Amendement 53 validé par Kamel le 15/12/2026 et en vigueur** : « Mesure d'audience sans cookie » (la règle « Consentement » est remplacée ; tout autre outil de mesure exigera un nouvel amendement). Balise `beacon.min.js` (un seul exemplaire par page, nonce CSP, `defer`, absente si le jeton public est vide) ; CSP = l'ancienne plus exactement deux ajouts (`script-src` + `static.cloudflareinsights.com`, `connect-src` + `cloudflareinsights.com`), comparée avant et après en production ; console sans violation sur accueil, fiche deal, `/soumettre` (Turnstile chargé) ; requête de mesure partie (204). `/confidentialite` : section « Mesure d'audience » (texte validé, comparé à l'identique en production). **K1 faite** (Cloudflare, jeton de balise) ; **K2 faite** (jeton d'API Analytics en lecture seule, expire le 15/12/2027 : rotation à prévoir avant). Historique : `fws-audience` (minuterie quotidienne 03:20 UTC, unité durcie, jeton par `LoadCredential`) écrit un JSON par jour dans `/srv/fidwastafid/audience/` (root 0640, agrégats seulement), idempotent (relance identique démontrée), rattrapage depuis le 15/12 ; échec : alerte Discord #infra (démontrée avec l'API volontairement injoignable, jeton intact) ; `fws-verifier` contrôle le fichier de la veille. Premier relevé du 15/12 : 15 visites, 20 pages vues. Rétention constatée chez Cloudflare : 26 semaines et 2 jours. Deux écarts corrigés en route : l'API ne liste pas les comptes avec ce jeton (`ACCOUNT_TAG` renseigné) et l'identifiant de site de l'API diffère du jeton de la balise (`SITE_TAG`). Dossier `/srv/fidwastafid/audience/` **à inclure dans les sauvegardes** ; reprise en base prévue au lot DATA-4. Commit de fusion final : `9d13eae`. Jeton Cloudflare du lot SITE-1 (`fidwastafid-site1-migration`) **révoqué le 15/12/2026** (constaté par Kamel : la liste des jetons ne contient plus que le jeton Analytics). DAT 1.14, DEX 1.16.1. Reste : confirmation de Kamel que les premières visites apparaissent au tableau de bord Web Analytics. |
| SITE-1b — finitions après la sortie de Vercel | #324, #325 | 15/12 | Amendement 53 : réécrit et validé au lot MESURE-1 (15/12/2026). `/confidentialite` : section hébergement réaffichée (texte validé le 15/12), section « Mesure d'audience » supprimée ; bouton « Cookies » et code de consentement supprimés. Node 24 : `engines`, CI web ; `/api/sante` expose la version de Node (v24 en production). Vercel en veille : `apps/web/vercel.json` (seul `main` déploie ; `*.vercel.app` → 308 vers fidwastafid.com, vérifié depuis un runner GitHub) ; contrôle « Vercel » retiré de la protection de `main`. `fws-appliquer --variable` (liste fermée) pour TELEGRAM_CHAT_ID. **Lot clos le 15/12/2026.** K1 faite par Kamel (Bot Fight Mode désactivé, AI Crawl Control : tous les robots en « Allow », Crawler Hints activé) ; effets contrôlés depuis un runner GitHub : neuf agents (dont GPTBot, ClaudeBot, CCBot, Bytespider, PerplexityBot, Googlebot) reçoivent 200, sans défi ; le réglage Crawler Hints n'est pas observable de l'extérieur. K2 faite par Kamel (TELEGRAM_CHAT_ID transmis) : **preuve serveur `site_telegram_chat_id` relue le 15/12/2026 : OK** (présente dans `app-env` et dans le conteneur web, valeur non affichée). Pipeline et autres workflows laissés en Node 22. |
| SOCLE-1 — socle sécurisé du serveur OVH (Debian 13, Allemagne) | #304, #305, #306, #307 | 14/12 | 49e amendement adopté (en vigueur à la fin de SITE-1). `ops/vps/` : `provision.sh` idempotent, `fws-appliquer` et `fws-verifier` (sudo de `kamel` limité à ces deux commandes), table nftables `inet fws` (22 sur `tailscale0` seulement, 443 depuis les plages Cloudflare, ports publiés par Docker refusés), SSH par Tailscale, Docker durci, supervision Discord (santé 15 min, dérive et plages Cloudflare hebdomadaires). Preuves : 48 sur 48, Lynis 84, scan externe (22, 443 hors Cloudflare, port de conteneur : fermés), redémarrage d'essai réussi. Commits de fusion : `c1e1fc8`, `3d63485`, `28bd9d5`, `0118dfc`. Site, pipeline, base et DNS inchangés. Suite : SITE-1. |
| SEO-8 — JSON-LD, og:image par défaut, H1 du concept (option B) | #301 | 13/12 | Aucun amendement. CSP à nonce conservé, donc aucun cache HTML ; middleware et en-têtes inchangés. JSON-LD Organization sur l'accueil et BreadcrumbList sur `/enseigne/[slug]` (avec nonce), og:image par défaut sur les gabarits qui n'en avaient pas, titre du hero de `/concept` en h1. `sitemap-hubs.xml` déjà conforme (lastmod réels). Commit de fusion `875f826`. Réduction du CPU : migration OVH, ou Vercel Pro un mois si le compteur atteint 90 % avant la bascule ; piste future : CSP par empreintes si le cache devient nécessaire. |
| SRC-5 — Crawl-delay et dix enseignes | #299 | 13/12 | Cinquante-deuxième amendement en vigueur, commit de fusion `9a1e3a2`. Lecture sous Crawl-delay avec budget de 15 minutes par source (cause `partiel_crawl_delay`), dix sources et dix enseignes créées en prod le 13/12 (`ajouter-enseigne`, port 5432), migration 0052 appliquée en prod le 13/12 (port 5432) avant la fusion pour `migrations-check`. Premier run réel : cron du 14/12 à 05:07 UTC. |
| CONF-1b — sources retirées : contrôle quotidien, alerte au retour seulement | #295 | 12/12 | Cinquante et unième amendement en vigueur, commit de fusion `79eccdf`, migration 0051 (`sources_retirees_etat`, RLS) appliquée en prod le 12/12 (port 5432) avant la fusion pour `migrations-check`. Liste de référence unique des sources retirées (`_lib/sourcesRetirees.mjs` : bestmark, decathlon) ; elles n'émettent plus d'alerte de série ; étape isolée du run quotidien : robots.txt puis une page de référence (2 requêtes par source et par jour), état mémorisé ; un message Discord au seul passage inaccessible → accessible. Réexamen hebdomadaire `sources-retirees-reexamen.yml` supprimé. DAT 1.8, DEX 1.10 |
| CONF-1 — isolement des sources, alertes fiables, contrôle de 06:00 par source | #293 | 12/12 | Cinquantième amendement en vigueur (le 49 est réservé à l'hébergement VPS, SOCLE-1), commit de fusion `f0e574b`, migration 0050 appliquée en prod le 12/12 (port 5432) avant la fusion pour `migrations-check`. Cause : certificat de www.bringo.ma expiré chez l'enseigne (11/12 08:03 GMT) ; Bringo, sur la chaîne principale, a fait sauter les 7 autres sources du run du 12/12. Sources isolées (`continue-on-error`), étapes aval sous `!cancelled()` ; robots.txt injoignable = domaine abandonné pour le run (une tentative, compté une fois) ; message Discord unique de fin de run (complet / partiel / échoué) ; `bringo` aligné sur `bringo-casablanca` ; contrôle de 06:00 par source (`http_prive.sources_attendues()` = `SOURCES_ATTENDUES`, test de cohérence) ; `alerte-sources` avec `always()` (l'alerte Decathlon partira). Tests : `apps/pipeline/tests/conf-1.test.mjs`, `integration.ts`, actionlint. Attendu au run du 13/12 : message « PARTIEL », Bringo en ÉCHEC, 7 sources collectées. Incident : `docs/INCIDENTS.md` du 12/12. |
| CPU-1 — middleware limité aux pages HTML, données publiques en cache | #291 | 09/12 | Aucun amendement (option A). Matcher du middleware : pages HTML seulement (plus de CSP ni de redirection sur `/img`, `/api`, `/_next`, sitemaps, icônes, RSC). Données publiques en cache par tags (`deal:`, `enseigne:`, `categorie:`, `accueil`, `sitemap`), 15 min pour flux et compteurs, 1 h pour fiches et enseignes. Sitemaps 1 h au CDN. `/api/revalidate` par tags. Écritures admin, votes, commentaires : invalidation du deal touché. Le nonce CSP empêche l'ISR : les pages HTML restent dynamiques. Baisse du CPU à confirmer sur le graphique Vercel ; mesure des robots par User-Agent non faite (journaux Vercel sans User-Agent). |
| BOT-1b — robot signé, délai d'une seconde par site, garde-fou en CI | #271 | 08/12 | Quarante-cinquième amendement en vigueur, commit de fusion `45f23aa`. Client unique partagé `packages/robot` (pipeline, scripts d'essai et d'audit, site) : User-Agent « FidwastafidBot/1.0 (+https://fidwastafid.com/robot) », robots.txt avant toute requête et à chaque redirection, une seconde au moins entre deux requêtes vers un même site (délais plus longs des sources conservés), requêtes signées Web Bot Auth (secret `WEB_BOT_AUTH_PRIVATE_KEY`, aussi passé à `src-ht-essai`). Route d'admin image-depuis-lien conforme : User-Agent de navigateur retiré, robots.txt, une seconde par site, arrêt au premier blocage (403, 429, page de défi), messages d'erreur inchangés ; **pas encore signée** (aucune clé sur Vercel, BOT-1c). Garde-fou en CI (`garde-fou-robot.test.mjs`) : ancien User-Agent ou User-Agent de navigateur interdit, secret présent dans tout workflow de collecte ou d'essai, aucune requête externe hors client commun (exceptions commentées : Anthropic, Supabase, Discord, Telegram, Cloudflare Turnstile). **Premier run signé : cron de 05:07 UTC le 09/12**, environ 35 s de plus attendues. |
| SURVEILLANCE-1 (BACKUP-1, PR B) — surveillance de toutes les tâches planifiées | #286 | 08/12 | Quarante-septième amendement, migration 0049 (appliquée en prod le 08/12 à 10:51 UTC, port 5432). Le contrôle de 06:00 vérifie, en plus des déclenchements du jour, les 10 tâches `fws-*` actives sur 24 h (échec, bloquée plus d’une heure, occurrence attendue sans exécution) et envoie un seul message Discord groupé, aucun si tout va bien. Appel manuel unique le 08/12 : 0 écart. `migrations-check` vert sur `main`. Copie chiffrée de la sauvegarde récupérée chaque nuit par le NAS, en service depuis le 07/12 (BACKUP-1, PR A, #285). |
| SEO-5b — encadré « Historique du prix » | #287 | 07/12 | Quarante-huitième amendement. Sous le prix de la fiche deal (active et expirée) : prix le plus bas relevé et sa date, début du suivi, badge « Prix le plus bas depuis n jours » si n ≥ 30 (jamais sur une fiche expirée). Affiché à partir de 3 relevés sur 14 jours ; seuls les relevés non suspects à partir du 03/12 comptent (reprise du 02/12 exclue), n compté jusqu’au dernier relevé. Une lecture par fiche sur des index existants, aucune migration. **0 fiche concernée au 07/12, premiers encadrés attendus le 17/12** (contrôle au DEX). Données structurées, title et meta description inchangés. |
| EXP-2 — fiches de deals expirés et doublons | #280 | 07/12 | Quarante-sixième amendement. Fiche d'un deal publié puis expiré : 200 et indexable, bandeau « Ce bon plan est expiré » conservé, plus aucun lien ni mention de disponibilité chez l'enseigne, un seul bloc de suggestions « Promos en cours dans la même catégorie » (6 au plus, remise décroissante, bouton « Voir les promos » vers la catégorie ; l'ancien bloc « Autres bons plans… » masqué sur ces fiches, décision de Kamel au contrôle de la preview). **225 deals expirés sortis du sitemap** (1 254 URL de fiches avant, 1 029 après, toutes publiées). Doublon rejeté dont la fiche du même produit est publiée : redirection permanente (0 cas au 07/12 ; sv8suxyc64 reste en 404, aucune fiche publiée du même produit). Jamais publié (200 noindex) et exclu (404) inchangés. Aucun changement du pipeline ni de la base. EXP-1 (90 jours puis 410) arrêté au constat, rien poussé. |
| SEUIL-1 — règle de remise unique, disjoncteur 3 000, journal des écartés | #268 | 07/12 | Quarante-quatrième amendement, migration 0048 (appliquée en prod le 07/12 à 20:18 UTC). Un deal est retenu si sa remise atteint 30 %, ou 10 % avec une économie d'au moins 50 DH, ou, en High-Tech et Électroménager, une baisse réelle avec une économie d'au moins 100 DH (remise plafonnée à 80 %) ; même règle (`evaluerRemise`, `remise.mjs`) à l'insertion, à la publication automatique et à la vérification d'expiration. Disjoncteur à 3 000 publiés actifs, information Discord à 2 500, plafond de 100 par enseigne et par run maintenu. Journal `public.pipeline_ecartes` (motif, 30 jours, RLS sans politique, aucune lecture anonyme), ligne « écartés » dans le rapport du run, section « Écartés de la semaine » dans le résumé du lundi. Simulation (phase 1) : critères d'arrêt A1, A2 et A3 non atteints (2 032 publiés actifs projetés à 7 jours). Premier run au cron de 05:07 UTC le 08/12. |
| DOC-1, STRUCT-1, CI-1 — documentation et structure du dépôt, CI limitée à `main` | #276, #277, #278 | 07/12 | DOC-1 : index des amendements `docs/decisions/INDEX.md`, règle de mise à jour du DAT et du DEX (tenus hors dépôt) dans la skill et `CLAUDE.md`. STRUCT-1 : README, CONTRIBUTING, LICENSE, `.env.example`, retrait du dossier `public/` racine inutilisé. CI-1 : `ci.yml` déclenché sur push et PR vers `main` seulement, permissions en lecture ; cron de 04:20 et déclenchement manuel gardés. |
| BOT-1a — répertoire de clés du robot, page /robot | #272 | 06/12 | Commit de fusion `684e10e`. Répertoire `/.well-known/http-message-signatures-directory` et page `/robot`, préalables aux requêtes signées. BOT-1b (#271, quarante-cinquième amendement) reste ouverte : fusion après le contrôle du premier run de SEUIL-1 (08/12). |
| BIOU-1 — images reconnues par leurs premiers octets, rattrapage des brouillons image_absente | #265 | 06/12 | Quarante-troisième amendement (texte remplacé le 06/12 : ni taille ni poids ne sont des critères de refus). Cause : run du 06/12, 74 images Biougnach servies en `application/octet-stream`, refusées sur leur Content-Type. Le pipeline reconnaît JPEG, PNG et WebP par leurs premiers octets (`sniffImageMime` partagée avec l’admin, `packages/schemas`), refus nommés `image_format_inconnu` et `image_illisible`, images de moins de 200 px comptées sans refus ; `obtenirImage`, chemin unique (originale, vignette en repli). Rattrapage toutes sources : brouillon au seul motif `image_absente` revu dans l’extraction → image, dans le plafond par enseigne, puis publication automatique. Résumé Discord : images rattrapées, refus, échecs, petites. Essai à blanc depuis un runner sur le chemin réel (run 47620467633) : 74/74 brouillons, 93/93 concordants avec l’ancien code, 1,05 s minimum entre deux requêtes. Premier passage au cron de 05:07 UTC le 07/12. |
| SRC-HT-1 — source Biougnach, règles « épuisé » et « prix barré gonflé » | #256 | 05/12 | Quarante-deuxième amendement. Essai depuis les runners (#254, #255, workflow `src-ht-essai`) : Duga, UltraPC et Marjane Mall répondent 403 dès robots.txt, non activées ; Biougnach activée (API JSON, 55 sous-rayons high-tech et électroménager, enseigne `biougnach` créée en prod le 05/12). `rupture_insertion` (produit épuisé jamais inséré) et `prix_barre_gonfle` (barré > 2 × le prix actuel le plus bas ailleurs, par EAN ou référence fabricant) pour toutes les sources. Simulation Biougnach : 3 701 lus, 79 retenus, 218 épuisés, 298 sous 30 %, 0 % « Autre ». Premier run réel au cron de 05:07 UTC le 06/12. |
| EV-1b — refonte visuelle des pages événement et du calendrier | #251 | 03/12 | Quarante-et-unième amendement. Une seule mise en page pendant et hors édition (en-tête thématique, bandeau des remises, textes existants) pour /bons-plans/[evenement] et /bons-plans. Livré le 03/12/2026. |
| EV-1b — carte d'accueil pendant un événement | #251 | 03/12 | Pendant la période d'un événement, une carte d'événement remplace le bloc d'explication en 3 étapes de l'accueil ; hors période, le bloc reste. |
| EV-1b — ligne défilante des meilleures promos | #251 | 03/12 | 12 meilleures remises au plus (rien sous 4), défilement CSS continu en pause au survol et au focus, grille statique de 4 sous mouvement réduit. |
| EV-1b — filtres derrière un bouton | #251 | 03/12 | Bouton « Filtres » (panneau de l'accueil) dans la ligne de titre collante de la liste : Toutes, Meilleures promos, Moins de 100 DH, catégories ; n'agit que sur la liste, canonical sans paramètre. |
| EV-1b — chaîne WhatsApp | #251 | 03/12 | Lien de la chaîne WhatsApp sur /bons-plans et encart permanent sur la page Ramadan. |
| DATA-1b — fiabilité des indicateurs | #249 | 03/12 | Quarantième amendement, migration 0047 (appliquée en prod le 03/12, indicateurs recalculés). Hypothèse confirmée : relevés tous « reprise » du 25/11 au 02/12 (2 à 552 produits par jour), premier jour de scraping le 03/12 (3 869 produits suivis). « Expirés » = deals passés au statut expiré avec motif (03/12 : 5, contre 69 avant) ; nouveau « non revus » (03/12 : 69, dont 63 Univers Para) ; colonne `fiable`, repère `premier_jour_fiable` = 03/12/2026. Résumé hebdomadaire et vues d'évolution sur jours fiables seulement (moins de 3 : pas de comparaison). Run doublon de 04:38 écarté de la qualité des sources. Droits et RLS inchangés. |
| STAB-1 — verrous de run quotidien, exceptions d'exclusion | #247 | 03/12 | Trente-neuvième amendement, migration 0046 (appliquée en prod le 03/12). Cron GitHub du pipeline retiré (le secours de 04:38 était parti avant pg_cron le 03/12 : double run) ; secours de la sauvegarde décalé à 10:07 UTC. Verrous quotidiens : le pipeline s'arrête si `pipeline_runs` contient déjà un run complet réussi du jour marocain, la sauvegarde s'arrête si un backup a déjà réussi ce jour-là ; `forcer=true` passe outre. Run 47036712395 déclaré doublon, sans suppression, et retiré des séries d'échecs (ab-maroc 15 → 14). Contenu exclu : « lie de vin » admis, Dindy et Koutoubia en exceptions de la charcuterie. Contrôle : aucun deal publié ou programmé exclu. |
| DATA-1 — couche de consultation des données | #245 | 02/12 | Trente-huitième amendement, migration 0045 (appliquée en prod le 02/12) : schéma `analytique` non exposé (PostgREST : `graphql_public` seul), sans droit anon/authenticated/service_role, rôle `lecture_analytique` NOLOGIN. Vues produits, évolution, baisses, fausses promos, fraîcheur et qualité des sources ; indicateurs quotidiens idempotents (job `fws-indicateurs` 06:30 UTC, calcul rétroactif depuis le 15/07) ; recherche plein texte et trigrammes (`rechercher_produits`) ; export admin `GET /api/v1/admin/export` (CSV, plafond 100 000 lignes, tracé) ; résumé hebdomadaire sur le Discord privé (job `fws-resume-hebdo`, lundi 07:17 UTC) ; dictionnaire `docs/DONNEES.md`. Consultation < 160 ms en projection à 12 mois. |
| SEO-5a — produits et historique des prix | #243 | 02/12 | Trente-septième amendement, migration 0044 (appliquée en prod le 02/12) : `produits`, `releves_prix` (un relevé par produit lu et par jour, sans requête supplémentaire), `releves_prix_mensuels`, `runs_qualite`, `deals.produit_id` ; RLS sans policy, aucun droit anon/authenticated/service_role ; rétention 13 mois puis résumé mensuel, purge à 18 mois (job `fws-retention-releves`, 1er du mois 02:17 UTC). Reprise : 3 066 produits (36 « exclu »), 4 188 relevés, 4 208 deals sur 4 270 rattachés (7 inwi sans identité). Simulation : ≈ 3 900 relevés par run, ≈ 1 s ajoutée, 0 rejet ; prix barrés incohérents (Kiabi 47, Carrefour 7) et produits sans identité (inwi 6) comptés à part. **EAN absent des listes lues** (0 % sur toutes les sources) : disponible seulement par les vérifications SEO-2f (fiche Univers Para). |
| CLS-2 réduit — règle « à champagne » | #241 | 02/12 | Trente-sixième amendement, migration 0043 : « à champagne » toujours exclu (seau, flûte, coupe, verre, refroidisseur) ; « champagne » seul exclu seulement en Alimentaire. Aucun deal publié ou programmé concerné. « Autre » Aswak anciens (97, août à octobre, expirés ou rejetés, invisibles) non reclassés : décision de Kamel du 02/12 (63 absents de l'API, 3 sans catégorie). |
| Nettoyage du 02/12 | #239 | 02/12 | Trente-cinquième amendement, migration 0042. Pipeline : aucun deal exclu (alcool, porc) inséré ni réactivé, compté dans le log. « champagne » seul n'exclut qu'en Alimentaire ; « Oiseau sur Pince Champagne Koopman » remis en file (vague du 02/12 à 21:00, journalisé). SEO-2f : date d'effet retirée ; carrefour.ma absent de l'API → expiré si l'API trouve 3 témoins sur 5, inconclusif sinon. Logs CLS-1 : chaque « Autre » inséré cité avec sa source et son origine. |
| Contrôle du premier run (02/12) | — | 02/12 | Conforme : 129 expirations SEO-2f (≈128 attendues), CRON-1 à l'heure (03:07 et 05:07, écart nul). Note : run de secours GitHub du 01/12 à 23:28 (cas unique, aucun déclenchement pg_cron ce jour-là), d'où 200 insertions Bringo au lieu de 100. |
| EV-1a bis — règle d'exclusion ajustée | #237 | 01/12 | Migration 0041 : « mousseux » seul n'exclut plus (aucun deal concerné) ; shaker ou verre(s) avec « cocktail » excluent. 1 deal publié de plus rejeté (31 au total). |
| EV-1a — calendrier des promos, exclusion alcool et porc | #235 | 01/12 | Trente-quatrième amendement, migration 0040. Page `/bons-plans`, lien dynamique (ligne mobile de 44 px, en-tête dès 1024 px), carte d'événement sur l'accueil, fil d'Ariane par le calendrier. Bandeau cookies corrigé (un refus est durable). Exclusion alcool et porc sur tout le site (`contenuExclu.ts`, `public.contenu_exclu`) : 30 deals rejetés (24 expirés, 5 publiés, 1 programmé), fiches en 404. |
| FIX-CARREFOUR — liens produit carrefour.ma | #233 | 01/12 | `/produits/<slug>` (404) remplacé par `/produit/?produit=<slug>`. Période concernée : du 13/08/2026 (`187ccdd`) au 01/12/2026, 25 deals publiés avec un lien cassé. 16 deals corrigés (6 publiés, 10 programmés), 0 laissé à SEO-2f. Une fiche expirée à l'ancien lien reste reconnue. La page répondant toujours 200, SEO-2f ne s'appuie plus que sur l'API pour cette source, et son garde-fou par témoins n'y vaut rien. |
| CLS-1 — classement automatique des « Autre » | #231 | 01/12 | Table unique des catégories d'origine (`_lib/categories-origine.mjs`, carrefour.ma, Bringo, Aswak), mots-clés du titre complétés, origines inconnues dans le log du run et le résumé Discord du dimanche (au-delà de 10). Simulation Bringo : 314 « Autre » → 5 (accessoires pour chiens). 27 brouillons reclassés et programmés le 01/12. |
| SRC-2 — rayons Bringo, plafond et vagues | #228 | 01/12 | Trente-troisième amendement, migration 0039 appliquée. Bringo : première page de 60 rayons (530 inventoriés, 331 en promotion), 678 promotions par run, inventaire le dimanche à 09:00 UTC (`bringo-inventaire.yml`). 100 nouveaux deals par enseigne et par run, disjoncteur à 1 500 actifs, pré-alerte à 1 200, résumé Discord. Statut `programme`, publication en 4 vagues mélangées (08, 12, 17, 21 h UTC, pg_cron). Index `journal_audit`, `commentaires`, `deals(statut, categorie)`. `/img` limitée aux publiés et expirés. Diffusion inchangée : manuelle. Aucun run réel lancé. |
| SRC-1 — conformité de la collecte | #226 | 01/12 | Trente-deuxième amendement ; robots.txt vérifié avant chaque requête, User-Agent `FidwastafidBot/1.0` déclaré, Bringo sans paramètre (2 rayons, 9 promotions au lieu de 582 ; les 46 pages promotions du sitemap sont vides), garde-fou 5 témoins / 3 échecs, incidents signalés sur Discord. Décision de Kamel du 01/12 : collecte maintenue pour toutes les sources malgré les clauses de Bringo, carrefour.ma et Kiabi, à réexaminer sur demande d'une enseigne. Simulé, aucun run réel lancé. |
| SEO-2f — expiration des deals disparus | #224 | 01/12 | Trente et unième amendement ; chaque deal non revu depuis 3 jours est vérifié chez l'enseigne : disparu, rupture, promo terminée, mise à jour de prix, `vu_le` actualisé sur vérification, 21 jours en dernier recours ; garde-fou à témoins, sans validation humaine (0038). Première application le 02/12 à 05:07 UTC. Motif de rejet déjà obligatoire ; « doublons » Kiabi = produits disparus, traités par la règle. |
| CRON-1 — déclenchement à heure fixe | #220, #222 | 01/12 | Vingt-neuvième et trentième amendements ; pg_cron (0036), http dans `http_prive` à la place de pg_net (0037), garde anti-doublon des crons GitHub, alertes Discord, CI et docker-compose sur `supabase/postgres`. |
| SEO-4a — titres et données structurées | #218 | 01/12 | Titres nettoyés à l'affichage (`nettoyerTitre`), title et descriptions des fiches et enseignes, formateur unique des prix publics (`formatPrix`), pas de Product sur une offre terminée, WebSite sur l'accueil. |
| TZ-1 — jour marocain | #217 | 01/12 | Vingt-huitième amendement ; `public.jour_maroc()` (0035) et `jourMaroc()`, UTC+0 fixe sans tzdata ; garde-fou CI si le décalage légal change. |
| EV-0 — pages événement | #215 | 30/11 | Vingt-septième amendement ; sélection commune en et hors saison, remise de 80 % max, âge depuis `vu_le`, sans description, textes Black Friday à années calculées. |
| SEO-2m — une Purge ne bloque pas | #213 | 23/11 | Seul un autre motif sur un produit jamais publié bloque ; 118 réactivés, 126 insérés, 64 publiés, 47 refus réels ; 450 deals publiés. |
| SEO-2l — promo terminée à la source | #211 | 23/11 | Élément à date de fin passée ignoré avant toute étape ; 0034 expire les 13 fiches Carrefour réactivées à tort ; 282 ignorés chez Carrefour au run de contrôle. |
| SEO-2k — portée des rejets admin | #209 | 23/11 | Un rejet ne bloque que les produits jamais publiés ; 0033 fusionne les 7 derniers groupes ; anti-doublon des diffusions par produit. |
| SEO-2j — fusion des doublons | #207 | 23/11 | Vingt-sixième amendement ; 173 fiches fusionnées dans 164 fiches conservées (0031, 0032), redirection permanente, sortie du sitemap. |
| SEO-2i — un produit, une fiche | #205 | 23/11 | Vingt-cinquième amendement ; réactivation sur la même URL, prix mis à jour ou expiré, image conservée (0030), Black Friday sur les deals revus sous 48 h. |
| SEO-2h — réinsertion des expirés | #203 | 23/11 | Seul un rejet admin bloque le retour d'un produit ; un deal expiré ne bloque plus. Premier run : 147 insérés, 96 publiés automatiquement. |
| SEO-2g — publication automatique | #201 | 23/11 | Vingt-quatrième amendement ; `publier-auto.mjs`, interrupteur `AUTO_PUBLICATION`, plafond de 30 par source, motifs des brouillons écartés (0029) affichés dans l'admin. |
| SEO-2e-bis — revu = présent à la source | #199 | 23/11 | Scrapers qui transmettent tout ce qu'ils lisent ; `vu_le` mis à jour avant tout filtre, en une requête groupée par source et par run. |
| SEO-2e — fraîcheur des deals | #197 | 23/11 | Vingt-troisième amendement ; `vu_le` et trace par source (0027) ; expiration de Decathlon, Lemobilier et des soumissions anciennes (0028). Règles d'expiration par absence actées, activation au lot SEO-2f. |
| SEO-3b — navigation par catégorie | #195 | 22/11 | Filtre en liens `/categorie/[slug]` rendus serveur, sans paramètre (choix reportés au clic) ; même filtre sur les pages catégorie ; bloc « Catégories » retiré ; Black Friday dans le filtre en saison. |
| SEO-3 — pages hub | #193 | 22/11 | `/categorie/[slug]`, `/bons-plans/[evenement]`, seuil d'indexation de 8 deals (catégories et enseignes), maillage, fil d'Ariane, sitemap découpé (index + hubs + deals). |
| SEO-2c — taxonomie v3 | #191, #192 | 22/11 | Vingt-deuxième amendement ; catégories `Fournitures scolaires` et `Enfants & Jouets` ; repli « Autre » compté à chaque run ; 0026 reclasse les 49 deals « Autre ». |
| SEO-2b — expiration des publiés | #190 | 22/11 | `expirer-publies.mjs` (jour de Casablanca calculé par Postgres) ; CI sur `postgres:17` ; 0024. |
| SEO-2 — entités HTML | #188, #189 | 22/11 | Décodage `entities` dans `insert-deals.mjs` ; 0023 corrige 29 titres. |
| Cron de fraîcheur du SUIVI, remis en état | #152 | 15/08 | `.github/workflows/suivi-perime.yml` (#86, 05/08) échouait sur CHAQUE run planifié depuis sa création : l'en-tête de ce document n'a jamais porté le format `sur \`main\` à \`<sha>\`.` attendu par le `sed` du workflow — un seul run réel (10/08), conclusion `failure`, jamais remarqué (un run planifié en échec ne notifie personne). Corrigé en donnant à l'en-tête ci-dessus le format attendu ; éprouvé réellement (`workflow_dispatch`, seuil forcé à 0) — issue créée puis refermée, voir `docs/INCIDENTS.md`. |
| Fixes du jour (11 lots) | #142–#151 | 15/08 | Filtre source (domaine du lien, distingue bringo/carrefour.ma) ; diffusion en masse Telegram/Discord (migration 0021, sélection manuelle, étalement côté client) ; RLS `memoire_curation` + garde-fou CI `check-migrations-rls` (migration 0022) ; ordre migration/fusion documenté ; « tout sélectionner » deux niveaux sur les cinq onglets de statut + Supprimés (`verbesAutorises`, restauration groupée) ; étude WhatsApp/Facebook/Instagram gratuits (conclusion fermée, aucune voie sans compte Meta) ; frictions de filtre corrigées (application au changement, pas de reload brutal, retrait local sur action filtrée) ; partage WhatsApp manuel (texte prêt à coller, `whatsapp_message_genere`) ; cache `og:image` versionné dans le chemin (`[version]/og.jpg`, immuable) ; incident cache négatif Meta consigné. Détail : `docs/CONTRAT-V1.md` (vingtième et vingt-et-unième amendements), `docs/INCIDENTS.md`, `docs/IDEES.md`. |
| Scraper carrefour.ma | #134 | 14/08 | Septième source, API JSON `/api/products`, en parallèle de bringo (voir « Fonctionnel livré » ci-dessus). `date_fin` réelle via `promotionEndDate`. |
| Spike carrefour.ma | #133 | 14/08 | `docs/SPIKE-SOURCES.md` §11-12 : correction du faux négatif initial (vitrine crue statique), API JSON confirmée, recoupement bringo mesuré à blanc (0 doublon), prospectus PDF non comparé faute d'outillage (`pdftoppm`/clé Vision absents ici). |
| File admin — filtre serveur | #83 | 05/08 | `GET /api/v1/admin/deals` : `statut` requis, filtre en base, pagination par curseur (neuvième amendement conscient, CONTRAT-V1 §4) — corrige le défaut diagnostiqué le 04/08 (`docs/INCIDENTS.md`) : une soumission `en_attente` invisible derrière un `LIMIT` global tranché côté client. `en_attente` trie `created_at` croissant ; nouvel endpoint `GET /api/v1/admin/deals/compte` pour les badges. Vérifié en production (ci-dessus). |
| Bandeau de consentement — texte neutre | #82 | 04/08 | Retire toute mention de prestataire et la catégorie « personnalisation » (inactive) de l'interface du bandeau — détail technique déplacé vers `/confidentialite`, seule censée être exhaustive. Enregistrement généralisé (`finalites: Record<string, boolean>`), version passée à 2. |
| Consentement — Analytics gaté | #80 | 04/08 | Vercel Analytics ne se charge qu'après consentement explicite (voir « Fonctionnel livré »). |
| `/confidentialite` — réalité mesurée | #79 | 04/08 | Page réécrite pour décrire le réel constaté, puis mise à jour pour l'état d'arrivée post-#80 (voir « Fonctionnel livré »). |
| Retrait mention CNDP non attestée | #78 | 04/08 | « Déclaré auprès de la CNDP » retiré sans remplacement de deux gabarits e-mail et deux maquettes — aucune preuve d'une déclaration réelle dans le dépôt. Consigné dans `docs/INCIDENTS.md` : ne se rétablit que sur numéro et date. |
| Chiffres de `/concept` | #75 | 03/08 | Les trois statistiques en dur remplacées par deux comptages réels (endpoints existants, **aucun amendement** de la liste fermée §4) et une constante assumée (« 100% Gratuit », qui est le modèle économique, pas une mesure). Aucun arrondi flatteur, aucun repli sur `0`. Au passage, `decrireErreur()` : `err.message` seul journalisait « indisponible — . » parce que `pg` remonte un `AggregateError` au message vide. |
| Diffusion Discord | #73 | 02/08 | Second canal, **et le canal passe DANS le chemin** (`/diffuser/discord`, `/diffuser/telegram`). Gardes et ordre des opérations factorisés dans `_lib/diffusion.ts`. Migration `0012` : `telegram_message_id` → `external_message_id` (`text`, les snowflakes Discord ne survivent pas à un `Number` JS). |
| Diffusion Telegram | #72 | 02/08 | Migration `0011` (`diffusions`, `unique (deal_id, canal)`), endpoints POST/DELETE, bouton dans l'admin, UTM sur le lien diffusé, code d'erreur `CONFLICT` (409). |
| Alerte backup assignée | #70 | 02/08 | L'issue d'échec de backup est **assignée** et porte le label `urgent` — une issue sans assigné ne notifie personne. |
| Kiabi et Bestmark | #71 | 02/08 | Deux sources de plus par API publique (Shopify `products.json`, GraphQL Magento), plus le seuil de remise ci-dessus. |
| Lot 7 — filtres du feed | #59 | 02/08 | Recherche serveur, `type` lu en disponibilité, curseur signé par ses filtres, `GET /api/v1/deals/compte`. |

---

## 2 — Ce qui reste ouvert

### Pull requests

**Au 08/12/2026 :** aucune PR de lot ouverte ; #271 (BOT-1b) fusionnée le 08/12.

**Aucune PR ouverte au 15/08/2026** (hors celle-ci, en cours) — #142 à #151 (onze lots, voir
tableau ci-dessus) fusionnées ce jour, #133 et #134 (spike + scraper carrefour.ma) la veille.
Aucune PR Dependabot en attente de tri à date.
Un délai de refroidissement de 2 jours reste configuré (`.github/dependabot.yml`), aligné sur la
politique pnpm `minimumReleaseAge` de 24 h — les mises à jour de **sécurité** en sont exemptées et
ne sont jamais retardées.

### Décision en attente — carrefour.ma garder-les-deux vs basculer *(priorité 0, ajoutée 14/08/2026)*

**Mesure à blanc uniquement pour l'instant** (0 doublon exact, `docs/SPIKE-SOURCES.md` §12) — le
cron n'a pas encore tourné avec carrefour.ma en production au moment de cette mise à jour
(fusionné après le run du 14/08, prochain run réel le 15/08 ~05h UTC). **Ce qui décide** :
insérés nets par source (`pipeline_runs`), taux de doublons réel sur plusieurs jours de cron
(le dédoublonnage porte sur titre+enseigne+prix, jamais sur le lien — un même produit sous deux
libellés passerait deux fois), et proportion de deals carrefour portant une vraie `date_fin`
(`promotionEndDate`) contre repli `null`. À rapporter après le premier run réel, pas avant.

### Aucun cron de péremption du SUIVI n'existe *(diagnostiqué le 05/08/2026)*

**La question posée avait une prémisse fausse : il n'y a pas de cron à réparer, il n'y en a
jamais eu.** Recherche exhaustive : les trois workflows du dépôt
(`.github/workflows/ci.yml`, `db-backup.yml`, `pipeline-quotidien.yml`) ne mentionnent ni
« SUIVI » ni « péremption » ; aucun autre fichier de ce dépôt n'implémente de vérification
automatisée de fraîcheur de ce document. Le seul mécanisme réel est le **gabarit de PR**
(`.github/pull_request_template.md`, créé le 03/08) : une case à cocher humaine, « `docs/SUIVI.md`
est à jour », lue au moment de la fusion — jamais un job CI, jamais bloquante.

Ce mécanisme a fonctionné exactement comme un gabarit fonctionne : les cinq PR de ce lot
(#78, #79, #80, #82, #83) ont chacune **honnêtement laissé la case décochée** et signalé
« non fait » dans leur section « Ce que cette PR ne vérifie pas ». Rien n'a menti — et rien
n'a non plus empêché le retard de s'accumuler sur cinq fusions, parce qu'une case décochée
n'est pas un `quality`/`docker`/`openapi-check`/`Vercel` rouge : elle ne bloque rien, elle
ne notifie personne, elle attend d'être lue.

**Leçon, du même ordre que celle du 27/07/2026** (`docs/INCIDENTS.md` : « un garde-fou qu'on
contourne par lassitude n'en est pas un ») : un gabarit décrit une intention, il ne
l'applique pas. Un vrai garde-fou serait un check CI comparant les fichiers touchés par une
PR à la présence de `docs/SUIVI.md` dans ce même diff — non construit ici (diagnostic
demandé, pas de correctif). *Il n'a pas été demandé d'en construire un ; consigné pour que
la question ne se repose pas sans réponse la prochaine fois.*

### Conformité de la collecte — suite du 04/08/2026

**Toujours bloqué sur Kamel** : l'identité juridique du responsable de traitement
(raison sociale, forme, adresse) est absente de `/confidentialite` — un repère explicite
marque l'emplacement dans le code (section Contact), volontairement non rempli plutôt
qu'inventé.

**Limites acceptées, pas des blocages** : le lieu de traitement exact des serveurs Vercel
Analytics et la durée de conservation des signaux Turnstile côté Cloudflare ne sont pas
précisés par les politiques publiques des deux fournisseurs — rien n'est affirmé sur la
page à ce sujet. La personnalisation du feed reste une finalité déclarée
(`apps/web/src/lib/consentement.ts`), pas construite.

### Suppression administrative des deals — état du dispositif : cinq lots livrés, désarmé *(05/08/2026)*

**Les cinq lots sont livrés.** Fusionnés et appliqués en production : suppression douce
(`deals.supprime_le`, #87, migration 0013), mémoire de curation (`memoire_curation`, empreinte sans
prix, #88, migration 0014), critère de protection (`deals_protection`, trace de publication au
journal d'audit, #89, migration 0015), purge d'images (`deals.image_purgee_le`, #90, migration 0016,
DELETE Storage durci et éprouvé pour de vrai, #91), **purge automatique des lignes (lot 5, #92,
mode à blanc hebdomadaire armé)**. Les cinq lots sont fusionnés.

**Le dispositif entier reste désarmé.** Les deux jobs de purge (`purge-images.yml`, `purge-lignes.yml`)
tournent chaque semaine (dimanche 04:00/04:30 UTC) en **mode à blanc uniquement** — ils rapportent, ils
n'écrivent rien. `actif` (armement réel) n'est atteignable QUE par `workflow_dispatch`, un geste manuel
explicite ; structurellement impossible sur le déclenchement hebdomadaire (condition
`github.event_name == 'workflow_dispatch'` dans les deux workflows, pas seulement l'absence implicite
d'`inputs`). Le rapport hebdomadaire est dupliqué dans le résumé du run (`$GITHUB_STEP_SUMMARY`) pour
rester visible sans ouvrir les logs ; un rapport à blanc qui plante déclenche l'alerte existante
(`.github/actions/alerte-issue`) au même titre qu'un échec de purge réelle — un job muet qui échoue ne
prouve rien.

**Seuils retenus** — deux délais distincts, pas le même partout :
- **Lignes (lot 5)** : 60 jours de dormance depuis `created_at`. Réversible (suppression douce), donc
  un seuil plus court que celui des images est défendable.
- **Images (lot 4)** : 90 jours après `supprime_le`, largement au-delà des 30 jours de l'artefact de
  backup GitHub — purger plus tôt créerait une fenêtre où une restauration serait incomplète et
  silencieuse (le deal revient, son image non). Irréversible, donc le seuil le plus prudent des deux.

**Périmètre — inclus et exclus, avec leur raison :**
- **Inclus (lot 5)** : `rejete` et `auto_draft` jamais publiés (`deals_protection.protege = false`).
- **`expire` EXCLU par décision explicite**, pas une omission : CONTRAT-V1 **§1** grave « URL vivante à
  vie, jamais de suppression » pour un deal expiré — un actif SEO indexé. Un admin peut déjà le
  supprimer à la main (lot 1) ; l'automatiser à l'échelle contredirait l'esprit de cette règle gravée.
- **`en_attente` EXCLU par décision explicite** : file de modération humaine active — le supprimer
  automatiquement ferait disparaître une soumission jamais jugée par un admin. 2 lignes aujourd'hui ;
  exclu par principe, pas par volume.
- Le lot 5 porte donc sur un sous-ensemble strict des 1490 purgeables de la classification lot 3, pas
  sur leur totalité.

**Chiffre à délai simulé nul (05/08/2026, lecture seule)** — ce qui décide de l'armement, pas le 0 du
délai réel d'aujourd'hui :

| | Images (délai 0j) | Lignes (délai 0j) |
|---|---|---|
| Candidats | 0 (aucune ligne actuellement en suppression douce) | **1057** (642 `auto_draft` + 415 `rejete`) |

Le 0 des images est structurel (rien n'est encore soft-supprimé) ; le 1057 des lignes est le bassin
qui s'accumulera progressivement — c'est ce nombre-là qu'il faut regarder évoluer semaine après
semaine via le rapport à blanc automatique, pas le 0 du délai réel (60j, rien d'assez dormant avant
fin septembre 2026 — projet créé le 12/07/2026).

**⚠️ Suppression douce — vérifiée en base et en test, pas par le chemin applicatif réel.** Les tests
d'intégration appellent les handlers de route directement (même pattern que le reste de la suite) ; la
vérification « en production » du 05/08 a écrit directement via la connexion de migration, faute de
session admin HTTP authentifiée disponible ici (seul compte admin : Flakpak). **Le bouton
Supprimer/Restaurer du back-office (`/admin`, onglet Supprimés) n'a jamais été cliqué réellement** — à
vérifier depuis l'interface avant de considérer le lot 1 pleinement éprouvé.

### Phase 0 rouverte — le backup n'a qu'une seule copie *(02/08/2026)*

La case « 0 — Protéger l'existant » de `docs/fidwastafid-plan-v2.md` était cochée **☑ fait**
sur la foi de l'intention affichée par le workflow (« stocké hors Supabase »). Mesuré le
2026-08-02 : l'étape d'envoi vers Cloudflare R2 de `db-backup.yml` est conditionnée à
`R2_ACCOUNT_ID`/`R2_BUCKET`, **absents des secrets** — elle n'a jamais tourné, aucun objet
n'a jamais été écrit. La seule copie existante est l'**artefact GitHub, 30 jours**, et le
plan Supabase **Free** n'offre ni backup managé ni PITR : c'est une ligne de défense
unique. `RUNBOOK-restauration.md` décrivait par ailleurs une récupération « depuis R2 »
qui n'aurait rien trouvé — corrigée le même jour.

Ce qui est fait : dump + test de restauration à chaque run + gzip, et **l'alerte d'échec
notifie désormais réellement** (issue assignée + label `urgent`, #70). Le run du 2026-08-03
06:25 UTC est vert.

Ce qui reste : une copie hors GitHub. Le compte Cloudflare existe déjà (Turnstile, DNS du
domaine) — il manque un bucket R2 et quatre secrets, pas un fournisseur.

### Dette assumée, consignée ailleurs

- **Quatre montées majeures parquées** (`zod`, `typescript`, `eslint` + `@eslint/js`,
  `@types/node`, plus `@asteasolutions/zod-to-openapi` qui suit le sort de zod 4) — motifs et
  déclencheurs de réexamen dans `docs/IDEES.md`, section « Dépendances ». **Ces règles `ignore`
  sont une dette différée, pas une décision** : elles rendent le sujet invisible.
- **Cause du cache Vercel non élucidée** — `docs/INCIDENTS.md`. Le check Vercel est le seul
  garde-fou réel sur ce chemin ; il est bloquant.
- **`leaked password protection`** différée au passage Supabase Pro — `docs/IDEES.md`.
- **`/auth/confirm` ne distingue pas « jeton refusé » de « succès sans session »** — contrainte
  consignée le 02/08 dans `docs/INCIDENTS.md`. Latente : aucun e-mail n'emprunte ce chemin
  aujourd'hui. À traiter **avant** tout câblage du changement d'e-mail, pas après.
- **Catégorie « Animaux »** (01/12/2026) — option écartée pour le moment (5 deals Bringo sur 314 en
  simulation) ; à réexaminer si le volume augmente avec le lot SRC-3.
- **Éditions Ramadan et Aïd** (EV-2/EV-3) — à faire avant le 18/01/2027 (J-21 de Ramadan).
- **Rotation des produits revisités** (01/12/2026) : Kiabi atteint son plafond à chaque run ; Bringo
  n'est lu que sur la première page de 60 rayons (robots.txt), le reste n'est jamais revu.
- **Format des prix dans les messages de diffusion** (SEO-4a, 01/12/2026) — à faire :
  `diffusionMessage.ts` et `discord.ts` affichent encore le prix brut, hors de `formatPrix`.
- **Titre nettoyé dans le bouton Partager** (SEO-4a, 01/12/2026) — à faire : `ShareButton` transmet
  encore le titre brut.
- **Biougnach absente de la liste des sources du filtre admin** (`apps/web/src/lib/sourcesAdmin.ts`) : ses deals y apparaissent en source inconnue. Non traité dans SRC-HT-1 (aucune interface touchée).
- **Un avertissement eslint** préexistant dans `apps/web/src/app/soumettre/SoumettreForm.tsx:137`
  (directive `eslint-disable` devenue inutile). Sans conséquence, jamais traité.
- **CLS de l'accueil à 0,184 (préexistant), à traiter avec SEO-4.**
- **Lien du groupe WhatsApp encore présent dans docs/IDEES.md (note interne).**

---

## 3 — File de travail, par ordre de priorité

Chaque entrée dit : le constat, où ça vit, et par quoi commencer.

### À faire — suites de la BASCULE (22/12)

- ~~Contrôler l’empreinte des scripts du NAS, la vague et le pipeline déclenché par le serveur~~ (fait le 23/12, voir la ligne BASCULE).
- ~~`purge-images.yml` et `purge-lignes.yml` visent encore Supabase~~ (supprimés par la PR #422).
- `provision.sh` redémarre Caddy à chaque `fws-appliquer` : il ne devrait le faire que si l’image, le Compose ou le Caddyfile a changé (constaté le 23/12). **En attente** : CADDY-4, PR #426, non fusionnée ; échec du 24/12 sur GitHub expliqué et corrigé (le 443 était jugé au code de sortie d’openssl au lieu du certificat reçu), passage complet vert sur `53a4016`, relecture attendue. Caddy officiel 2.11.9 reste en service, la PR #414 reste ouverte.
- **Fermeture du dépôt (PRIVE-1)** : clés de lecture à créer et poser par Kamel, puis ordre de fermeture ; aucune étape sans nouveau prompt.
- **Décision de Kamel du 22/12 : GitHub Pro**, 4 $ par mois, dépassement plafonné à 10 $ ; exception à la règle « zéro frais » limitée à ce point, sans amendement.
- Décider du sort de Supabase après 30 jours (21/01/2027) ; rien n’est supprimé avant.

### À faire — suites de DATA-4a

- ~~**DATA-4b (après DATA-3)**~~ (fait, en service depuis la BASCULE du 22/12) : images sur disque et leur sauvegarde ; supprimer les stubs `http_prive` et Vault et les fonctions qui en dépendent ; tâches pg_cron internes (`publier_vague`, `analytique.travaux_quotidiens`, `retention_releves`).
- ~~**Avant la BASCULE**~~ (fait) : répétition du chargement des données avec la commande de restauration (DATA-4r) ; arrêter le site en maintenance avant de restaurer sur la base en service.
- Contrôler le 17/12 après 07:00 (Paris) la première récupération planifiée du NAS (Healthchecks `fws-nas`) et, le 20/12, la première sauvegarde de base planifiée (`fws-base`).

### À faire — suites de SOLDES-2 (PR #457, amendement 75, en service depuis le 31/12)

- Contrôler la collecte du 01/01 à 06:07 (Paris), première avec les accueils. Détail et preuves : `docs/audits/SOLDES-2.md`.
- **Retour arrière** : variable de dépôt `EVENEMENTS_MARQUAGE` à `off`.
- Une enseigne dont le libellé est déjà là à la première lecture reste « à confirmer » : elle n’est marquée que si ses prix baissent.
- Second essai des accueils depuis GitHub, 29/12 : 26 lus sur 27 demandés. Inwi et Biougnach n’ont pas d’accueil lisible.
- Une source rattrapée a son accueil lu une fois, sur la machine du rattrapage, 60 s au plus par job. Skechers demande 60 s d’attente : si une autre source est rattrapée avant elle, son accueil attend le lendemain.
- Collecte la plus longue possible : fin à 08:29 à Paris, rattrapage compris, avant la vague de 09:00.

### À faire — suites d’OFFRES-1 (PR #444, en service depuis le 30/12)

- Contrôler la collecte du 31/12 à 06:07 (Paris) : « 28 ou 29 lue(s) sur 57 annoncée(s) » pour Yves Rocher si le site répond, durée des jobs, titres Mobilia inchangés, contrôle du jour reçu à 07:45.
- Le titre du message du contrôle dit encore « contrôle de 06:00 » : ce texte vient de la base, à changer par une migration. Le contrat (amendement 29) dit aussi 06:00 UTC : texte à valider par Kamel.
- Les règles de REPRISE-1 s’appliquent aux pages d’Yves Rocher et à la seconde lecture de Decathlon (essais dans `reprise-1.test.mjs`). Une page de campagne disparue (404, 410) est signalée comme disparue, jamais comme un refus.
- Collecte du 30/12 à 06:07 : 26 sources sur 29. Yves Rocher, AB Maroc et Ambiance Design muets deux fois ; suite dans un autre lot (RATTRAPAGE-1).
- Decathlon : page 16 sur 53 ignorée le 28/12 (run 52229036824), cause non prouvée. Le journal dit le signe trouvé depuis la mise en ligne.

### À faire — suites de SRC-8 (PR #440, amendement 69, en service depuis le 28/12)

- Contrôler la collecte du 29/12 à 06:07 (Paris) : un seul message de fin, 29 sources ; 100 nouvelles offres au plus par enseigne, 7 au plus pour Skechers ; jobs `pipeline` sous 60 min, `nouvelles-enseignes` sous 35, `skechers` sous 15, `message-fin` vert. Le contrôle de 07:00 peut signaler à tort une source pas encore déposée si la collecte dépasse 53 min.
- Une enseigne pose problème : la couper avec la variable GitHub `SOURCES_COUPEES`.

### À faire — suites de SRC-6 (PR #430, amendement 65, en service depuis le 27/12)

- Contrôler la collecte du 28/12 à 06:07 (Paris) : 23 lignes au message, 100 nouvelles offres au plus par enseigne, job `pipeline` sous 60 min (limite 70), job `verification-disparus` vert et sous 20 min. Le contrôle de 07:00 peut signaler à tort une source pas encore déposée si la collecte dépasse 53 min.
- **`provision.sh` doit attendre le verrou des paquets au lieu d’échouer aussitôt** (constaté le 27/12, rien n’est codé). Proposition :
  - une fonction unique d’attente, appelée avant chaque `apt-get` de `provision.sh` : `apt-daily` et `apt-daily-upgrade` inactifs, verrous libres ; un message par minute, 10 minutes au plus, puis échec clair nommant la tâche qui tient le verrou ;
  - `DPkg::Lock::Timeout` en complément seulement : vérifier d’abord s’il couvre `/var/lib/apt/lists/lock`, le verrou en cause ici ;
  - un essai dans `ops/vps/ci` : verrou tenu puis libéré (le script continue), verrou jamais libéré (échec clair, délai raccourci pour l’essai).

### À faire — suites d’EV-MARQUAGE (PR #428, en service depuis le 26/12)

- ~~Contrôler la collecte du 27/12 à 06:07 (Paris)~~ (fait, voir la ligne EV-MARQUAGE). Une édition ne s’ouvre que si les enseignes sont vraiment en soldes.

Demandes d’origine, livrées par la PR #428 :

- Marquer à la collecte les offres que l’enseigne rattache elle-même à un événement (audit `docs/audits/ev-audit/rapport.md`) ; elles alimentent `fetchDealsAnnonces`, aujourd’hui vide.
- Bloc « Enseignes qui proposent des soldes » de la page des soldes d’hiver : calculé à partir du marquage, livré avec EV-MARQUAGE (texte à faire valider par Kamel).
- Les offres rattachées ne s’affichent que pendant une édition déclarée (`content/hubs.ts`) : les soldes d’hiver n’en ont aucune.
- Distinguer dans la frise et le bandeau les offres rattachées à l’événement des offres du moment qui les complètent (badge ; texte à faire valider par Kamel).

### À faire — suites de SOURCES-2 (PR #438 `fbb2876`, amendement 67, en service depuis le 25/12)

Preuves du 25/12 (requêtes signées, run 51802812335, puis pages publiques ouvertes par Kamel à 16:40) :

| Source | Constat | Décision |
|---|---|---|
| biougnach | Fiche à stock 0 (QA65S85FAEXMV) : « En rupture du stock », sans bouton d’achat ; fiche à stock 1 : bouton présent | La règle « stock 0 = épuisé » est juste, rien à changer |
| carrefour | Page Promotions : 12 promos, toutes valables jusqu’au 06/01/2027, aucune échue | Règle des dates gardée |
| inwi | Catalogue smartphones avec remises, mais 4 fiches sur 5 ouvertes en rupture (A06, Tab A9, S23, S24) ; une seule en stock (A25, 2 499 DH au lieu de 3 490, seul ou avec SIM) ; mention « Pour récompenser votre fidélité » | Téléphones non ajoutés maintenant |
| kiabi | Page 6 du catalogue vide | Catalogue déjà lu en entier, code inchangé |
| ab-maroc | Produit le plus récent : 24/11 | Aucun ajout depuis un mois |
| aswakassalam | Produit le plus récent : 23/12 | Boutique active |
| yves-rocher | Plan du site : 1 019 adresses, dont 5 pages « soldes-beaute » | À étudier |

- Après la fusion : durée réelle de Bringo (estimée à 6 min 15), alerte de repli de la liste jusqu’au premier inventaire du dimanche, photo AVIF de lematelas publiée.
- L’amendement 68 est réservé à RECH-2.

### À faire — suites de RATTRAPAGE-1 (PR #459, amendement 77, en service depuis le 30/12)

Une source dont le robots.txt n'a répondu à aucune des deux tentatives est relue une fois, après la collecte, depuis une machine d'un autre fournisseur (AWS ou Azure). Gobébé : deux secondes entre deux requêtes, 60 nouvelles offres par passage. Aucune migration. Page `/robot` : une phrase, validée mot pour mot. Détail, mesures et pires durées : `docs/audits/RATTRAPAGE-1.md`.

- **Paris (Scaleway)** : essai unique du 30/12, robots.txt des quatre sites lus (HTTP 200), tâche supprimée. Solution durable possible, à décider.
- **Première collecte** : lire « Machines : … » et « rattrapée depuis une autre machine » dans le message de fin de collecte.
- **Contrôle du matin** : le passer de 06:45 à 07:15 UTC (décidé par Kamel le 30/12, à faire avec le prochain lot qui touche le serveur).
- **Retour arrière** : variable de dépôt `RATTRAPAGE` à `off`.

### À faire — suites de REPRISE-1 (PR #456, amendement 76, en service depuis le 29/12)

Un robots.txt sans réponse est redemandé une fois, deux minutes plus tard. Chaque refus garde sa cause, dite sur Discord. King Jouet lit la page 1 puis 17 pages par jour. Détail et mesures : `docs/audits/REPRISE-1.md`.

- Première collecte après la fusion (30/12, 06:07) : lire dans le message la ligne de King Jouet et les mentions « répondu à la seconde tentative » ou « injoignable deux fois ».
- Vérifier que les ETIMEDOUT en moins d'une seconde ont disparu : chaque adresse d'un site a maintenant 2,5 s pour répondre, au lieu de 250 ms.
- Bestmark, retirée le 13/08, répond de nouveau (contrôle du 29/12) : à décider.

### À faire — suites de BIOU-2

- Contrôler la collecte du 26/12 : photos de Biougnach lues, aucun incident sur le stockage Azure, brouillons sans photo rattrapés puis publiés.

### À faire — suites de CONF-1

- Contrôler le premier run des dix sources SRC-5 (cron du 14/12, 05:07 UTC) : `pipeline_runs` par source, durée sous le budget de 15 minutes, `partiel_crawl_delay` toléré, aucune modification du pipeline avant ce contrôle.
- Contrôler le run du 13/12 (05:07 UTC) : message Discord « PARTIEL » avec Bringo en échec tant que son certificat n'est pas renouvelé, 7 sources collectées, aucun écart à 06:00 hors Bringo, job `alerte-sources` exécuté.
- Lever l'alerte Bringo quand l'enseigne aura renouvelé son certificat (aucune action de notre côté : pas de contournement TLS).
- ~~Decathlon (retirée) : alerte de série quotidienne~~ — clos par CONF-1b (51e amendement) : contrôle quotidien, alerte au retour seulement.
- Contrôler le run du 13/12 : l'étape « Contrôle des sources retirées » a vu bestmark et decathlon (`select * from public.sources_retirees_etat;`, `verifie_le` du jour), aucune alerte Decathlon.

### À faire — suites de CPU-1

- Corriger `/icon` : `apps/web/public/brand/mark-16.svg` est introuvable en production (ENOENT à chaque régénération, du CPU gaspillé).
- Mettre à jour la phrase du contrat sur `/api/revalidate` (« revalide le feed, chaque page enseigne et le sitemap ») : elle ne revalide plus que les enseignes touchées. Amendement à numéroter.
- Confirmer la baisse du CPU sur le graphique Vercel (2 jours) et vérifier en production la vague de 12:00 UTC (home, fiche et sitemap à jour).

### ~~À faire — BOT-1c : signature côté site~~ (sans objet)

La route d'admin image-depuis-lien a été retirée par BOT-2 (PR #431, 24/12) : le site n'envoie plus aucune requête du robot.

### À faire — suites de MAJ-AUTO-2

- ~~Vérifier le passage des mises à jour du 26/12 vers 06:05 (Paris)~~ (fait : réussi à 06:05:53, aucun paquet à installer).
- Constater l’installation réelle d’un paquet : les passages du 25/12, du 26/12 et du 27/12 (06:10) n’avaient rien à installer. Pas de redémarrage le 27/12 à 03:30 : aucun n’était nécessaire.

### À faire — suites de BOT-2

- ~~Contrôler la première collecte signée avec la nouvelle clé~~ (fait le 25/12, voir la ligne BOT-2).
- Demande à Cloudflare : seulement sur prompt de Kamel.

### 3.1 — E-mails transactionnels *(priorité 1)*

**Constat, relevé au dashboard Supabase le 2026-08-02.** Deux e-mails seulement sont déclenchés
par l'application — confirmation d'inscription et réinitialisation de mot de passe
(`apps/web/src/lib/authActions.ts`). Leurs gabarits **ne vivent pas dans le dépôt** : ils sont
dans le dashboard Supabase, et aucun déploiement ne les met à jour.

| Gabarit | Déclenché par | Lien | État |
|---|---|---|---|
| Confirm sign up | `signUp()` | `/auth/confirm?token_hash={{ .TokenHash }}&type=email` | **actif**, personnalisé, français |
| Reset password | `resetPasswordForEmail()` | `/auth/reset?token_hash={{ .TokenHash }}&type=recovery` | **actif**, personnalisé, français |
| Magic link or OTP | rien | `/auth/confirm?…&type=magiclink` | dormant |
| Change email address | rien | `/auth/confirm?…&type=email_change` | dormant |

Les deux gabarits actifs n'ont jamais été ceux par défaut de Supabase : ils sont personnalisés,
rédigés en français, et surtout ils utilisent déjà `token_hash`, le **seul** mécanisme compatible
avec ce dépôt — le client ne fixe jamais `flowType`, qui vaut donc `implicit`
(`@supabase/auth-js`, défaut vérifié dans le paquet installé). Un gabarit par défaut porterait
`{{ .ConfirmationURL }}`, qui suppose PKCE, et casserait les deux parcours. Les deux gabarits
dormants l'ont porté jusqu'au 2026-08-02 — alignés sur le motif `token_hash` ce jour-là pour
qu'ils ne cassent pas le jour où un flux les déclencherait.

**Les routes du dépôt correspondent** (vérifié le 2026-08-03) :
`apps/web/src/app/auth/confirm/route.ts` accepte tout `EmailOtpType` et
`apps/web/src/app/auth/reset/route.ts` n'accepte que `recovery` — les deux appellent `verifyOtp`
puis posent le cookie de session.

**✅ Le runbook est corrigé — les trois divergences relevées le 2026-08-03 sont traitées** dans la
PR de rattrapage du même jour, avant toute application :

| Divergence | Ce qui était écrit | Ce qui est écrit maintenant |
|---|---|---|
| Accent | `#2C5545` (avant l'ajustement chromatique du 26/07) | `#2F6B57` (CONTRAT-V1 §8) |
| Bouton primaire | aplat `ink` `#1A1815` | aplat `accent` `#2F6B57` |
| Type de confirmation | `type=signup` | **`type=email`**, la valeur du gabarit en production |

La troisième était la seule vraiment coûteuse : le runbook dit lui-même que la ligne d'URL est
« la seule erreur vraiment coûteuse » de la procédure, et il divergeait de la production
précisément là. Les deux valeurs existent dans `EmailOtpType`, mais la documentation Supabase
n'emploie que `type=email` (4 occurrences, aucune de `signup`) — et surtout un runbook n'a pas le
droit de prescrire autre chose que ce qui tourne.

**Ce qui reste vrai, et reste à faire** : les **corps** des quatre gabarits ne sont pas en charte
Tadelakt — HTML nu (`<h2>`, `<p>`, lien brut), ni couleur, ni structure, ni sceau. C'est le seul
écart de charte restant, et c'est ce qui justifie encore la priorité 1. **C'est un défaut
esthétique, pas une panne** : les deux parcours fonctionnent.

**Où.** `docs/runbooks/emails-tadelakt.md` — corrigé, applicable tel quel. Limite conservée : il
ne couvre que les **deux gabarits actifs**, pas les deux dormants (`magiclink`, `email_change`).

**Par quoi commencer.** Il ne reste que du geste externe : **coller les corps dans le dashboard
Supabase** (Authentication → Emails), puis envoyer un e-mail de test sur chaque parcours
(§5 du runbook). Aucune PR ne peut porter cette partie — je n'ai pas d'accès en écriture au
dashboard, le connecteur Supabase est en lecture seule (CONTRAT-V1 §7). C'est là qu'est le risque
que ça reste indéfiniment en attente, et il n'est pas technique.

### 3.2 — Diffusion communautaire : Telegram et Discord *(priorité 2)*

**Constat.** Le levier d'audience décidé : au Maroc, les réseaux sont le point d'entrée, le site
la destination.

**Les deux canaux sont LIVRÉS** (#72 puis #73, fusionnés le 02/08/2026) — CONTRAT-V1 §4, huitième
amendement conscient et sa révision du même jour :

| Ce qui existe | Détail |
|---|---|
| Endpoints | `POST`/`DELETE /api/v1/admin/deals/:publicId/diffuser/telegram` et `…/discord` — **le canal est dans le chemin**, les deux canaux se diffusent et s'annulent indépendamment |
| Base | `diffusions` (migration `0011`), `unique (deal_id, canal)` ; `external_message_id` en `text` (migration `0012`) |
| Logique commune | `_lib/diffusion.ts` — gardes, ordre envoi→écriture, traduction des échecs, écrits **une** fois ; les routes ne font que nommer leur canal (`_lib/diffusionCanal.ts`) |
| Back-office | Boutons de diffusion par canal sur les deals publiés |

**Le chemin complet a été éprouvé en envoi réel — six lignes de `journal_audit`, relevées le
2026-08-03.** La table `diffusions` est vide (`count(*)` = 0), mais le journal d'audit garde la
trace complète et nominative des trois allers-retours :

| # | Action | Deal | `canalTest` | Horodatage (UTC) |
|---|---|---|---|---|
| 250 / 251 | `diffuser_telegram` → `annuler_diffusion_telegram` | `wiepwspe2e` | **`false`** | 02/08 19:25 → 19:26 |
| 252 / 253 | `diffuser_telegram` → `annuler_diffusion_telegram` | `stdie4jkhr` | **`false`** | 02/08 19:26 → 19:27 |
| 254 / 255 | `diffuser_discord` → `annuler_diffusion_discord` | `kwm8x4chk9` | **`false`** | 02/08 20:00 → 20:01 |

L'écriture fonctionne, l'anti-double-envoi `unique (deal_id, canal)` a eu de vraies lignes à
protéger, et le `DELETE` a réellement supprimé les messages distants.

> ⚠️ **Un `count(*)` à zéro mesure un ÉTAT, jamais une HISTOIRE.** Une première lecture de ce
> même chiffre avait conclu « jamais exercé une seule fois » — faux. Sur une table où
> l'annulation est une fonctionnalité du produit, le nombre de lignes vivantes ne peut pas servir
> de preuve d'absence. Même famille d'erreur que la valeur de repli ambiguë
> (`docs/INCIDENTS.md`) : une seule observation à qui l'on fait dire deux choses.
>
> **Et la deuxième lecture a reproduit l'erreur d'un cran.** Pour établir le paragraphe
> ci-dessus, la version précédente de ce document est passée par `pg_stat_user_tables` et
> `diffusions_id_seq` — des compteurs qui donnent « 3 insertions, 3 suppressions » sans dire
> **qui**, **quand**, ni **sur quel canal**. Elle en a conclu que rien n'était tracé. Or
> `journal_audit` contenait déjà les six lignes ci-dessus, avec l'admin, l'horodatage,
> l'identifiant du message et la destination. *Chercher la preuve dans une source pauvre puis
> conclure de sa pauvreté à l'absence de preuve : c'est la même faute, commise sur l'outil de
> mesure au lieu de la donnée.*

**Le blocage « tout envoi est définitif » est levé** : `DELETE` existe sur les deux canaux (voie
(2) évoquée le 02/08), et Discord est appelé avec `?wait=true` précisément pour récupérer
l'identifiant du message — sans lui la diffusion serait indélébile. Les trois annulations
ci-dessus le démontrent en production, pas sur le papier.

✅ **La diffusion EST tracée, sur les deux chemins.** `_lib/diffusion.ts` appelle `logAudit()`
après l'envoi (`diffuser_<canal>`) **et** après l'annulation (`annuler_diffusion_<canal>`),
depuis `61d29bb` — le commit même qui a créé le fichier. Chaque entrée porte l'`admin_id`, le
`public_id` du deal, l'identifiant du message distant et le champ `canalTest`. *La version
précédente de ce document affirmait l'inverse ; c'était faux, et corrigé ici sur relevé en base.*

✅ **La trace est désormais transactionnelle** (#77). Les deux chemins passent le `client` de
`withTransaction()` à `logAudit()`, comme la modération (`update_deal`, `bulk_update_statut`) et
comme le demande l'en-tête de `_lib/audit.ts` : « on ne veut pas d'action admin sans sa trace, ni
l'inverse ». Ils enchaînaient auparavant deux requêtes autocommit — une coupure entre les deux
laissait une diffusion sans auteur, et côté annulation ne laissait **rien du tout** (c'est le seul
chemin admin du dépôt où l'action efface sa propre preuve). Ajouté au passage : un envoi abouti
dont l'écriture en base échoue journalise `diffusion_<canal>_orpheline` avec l'identifiant du
message, parce qu'il reste alors **vivant dans le canal** sans que l'API puisse l'annuler.

> ⚠️ **La destination : les trois envois réels sont partis sur le canal PUBLIC.** Les six entrées
> d'audit portent toutes `canalTest: false`. Ce n'est plus une hypothèse — le code lit une
> variable de test qui prime sur la variable publique (`TELEGRAM_CHAT_ID_TEST` sur
> `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL_TEST` sur `DISCORD_WEBHOOK_URL`, jamais un test de
> `NODE_ENV`), et le 02/08 aucune des deux `_TEST` n'était posée. L'état actuel des quatre
> variables **n'a pas été revérifié** et ne se lit que dans le dashboard Vercel, hors de ma
> portée. **À faire avant de cliquer : poser les deux `_TEST` sur un canal jetable, et confirmer
> par le champ `canalTest` de la réponse lequel des deux vient de se produire.**

**Mise à jour 15/08/2026 — diffusion en masse et WhatsApp, tous deux livrés :**

| Ce qui existe | Détail |
|---|---|
| Diffusion en masse | #143 — sélection manuelle de deals publiés, envoi Telegram/Discord étalé côté client (throttle configurable), état fiable en cas d'échec en cours de lot (jamais de faux « diffusé »), reprise sans redoublon (migration `0021`) |
| Partage WhatsApp manuel | #149 — reste semi-manuel par décision (même raison qu'avant : API officielle Meta ne poste pas dans les groupes, bibliothèques non officielles refusées). Bouton sur la fiche deal admin et dans la file pour un deal publié ; génère un texte prêt à coller (`buildLegendeWhatsapp`) et trace `whatsapp_message_genere` dans `journal_audit` sans toucher `deja_diffuse` ni les marqueurs Telegram/Discord. Aperçu de lien vérifié fonctionnel en production (image, titre, prix, enseigne) — voir l'incident de cache négatif Meta, `docs/INCIDENTS.md`. |

**WhatsApp reste entier** pour tout ce qui dépasse le partage manuel : pas de canal officiel
automatisé (diffusion groupée façon Telegram/Discord), pas de sélection multiple (le mode
« récap » envisagé reste une note dans `docs/IDEES.md`, non construit).

**Où.** `docs/IDEES.md`, section « Diffusion communautaire » — liens d'invitation officiels et
architecture. `config/community.ts` reste à créer (liens en clair, ce ne sont pas des secrets).

### 3.3 — Qualité de recherche : accents — LIVRÉ et fusionné le 05/08/2026 (#93)

**Insensibilité aux accents livrée** (extension `unaccent`, migration 0017, quinzième amendement
conscient) : `unaccent()` appliqué aux deux côtés de la comparaison `ilike` (motif ET
titre/enseigne.nom/enseigne.slug) — symétrique par construction. Vérifié sur cas réels de
production : « crêpière » (3 deals `publie`) introuvable en tapant « crepiere » avant le correctif,
trouvé après. **Ne pas remettre ce point dans la file.**

**`pg_trgm` et le classement par pertinence restent explicitement HORS PÉRIMÈTRE — décision produit,
pas un oubli.** À 113 deals publiés, le gain n'est pas mesurable et complexifierait le curseur de
pagination signé par ses filtres (CONTRAT-V1 §4). Constat technique au passage : un index expression
btree sur `unaccent(titre)` n'aurait de toute façon PAS accéléré `ilike '%motif%'` (joker en tête ET
en queue) — seul un index trigramme (`pg_trgm`) le ferait. Aucun index n'a donc été créé par ce lot :
coût d'écriture nul pour le pipeline, vérifié (`\d deals` : jeu d'index inchangé).

### 3.4 — Badge de `/compte` rendu à la main — LIVRÉ et fusionné le 05/08/2026 (#94)

**Décision de charte tranchée** (CONTRAT-V1 §8, décision du 05/08/2026 — pas un amendement, aucun
token/variante nouveau) : `rejete` et `auto_draft` -> `outline`, comme cette entrée l'anticipait déjà.
`publie` → `accent`, `en_attente` → `warn`, `expire` → `cold` confirmés inchangés.

**Rapatriement plus large que prévu — le motif, pas le cas isolé.** L'audit a trouvé DEUX autres
badges de statut rendus à la main, hors `/compte` : la fiche deal publique (badge « Expiré » en
ligne) et `UrgenceCountdown` (badges « Expiré » et « Expire dans Xj » du décompte live). Les trois
rapatriés sur `Badge`. Aucune régression de tokens détectée (`apps/web/tests/primitives.ts`, 108
assertions, toujours vert — la variante `outline` y était déjà illustrée avec le libellé
« Brouillon », elle attendait juste un vrai appelant).

### 3.5 — État voté persistant — LIVRÉ et fusionné le 05/08/2026 (#95)

**`dealSchema` n'a PAS bougé** — contrairement à ce que cette entrée anticipait. Le vote courant de
l'appelant n'est structurellement pas une propriété du deal (il dépend de qui regarde) ; l'ajouter à
`Deal` aurait rendu ce payload dépendant de l'identité de l'appelant. Chemin retenu à la place,
CONTRAT-V1 §4 (seizième amendement conscient) :

- **Fiche deal + page enseigne** (non paginées) : SSR direct, `resolveCurrentUser()` déjà appelé
  pour `SiteHeader` (dédupliqué par requête), zéro appel client, zéro flash.
- **Feed** (paginé, visiteurs anonymes) : `GET /api/v1/deals/mes-votes?ids=...`, endpoint séparé,
  appelé côté client **uniquement si `estConnecte`** (calculé serveur, jamais déduit côté client) —
  un anonyme n'émet AUCUNE requête. `GET /api/v1/deals` reste inchangé, byte pour byte.

**Coût mesuré** (`EXPLAIN ANALYZE`, production, requête réelle) : **0,19 ms**, 20 buffers en cache,
aucun disque touché — la jointure `votes`/`deals` utilise déjà l'index `unique(deal_id, user_id)`
existant, aucun index nouveau créé.

**État optimiste inchangé** : `CardVote` applique le vote serveur UNE seule fois (`useRef`), jamais
après un clic local. Couvre le vote retiré : `votes` ne garde que l'état courant, un retrait
n'appelle simplement plus de clé dans la réponse — testé explicitement (vote, retrait, revote,
retrait à nouveau).

**Bug découvert par ce lot, corrigé séparément** *(#98, fusionnée — retrait vérifié en préversion
par Kamel, trois transitions conformes)* : recliquer une flèche déjà active laissait l'état
rempli — recliquer n'a **jamais** retiré un vote, sur `main` comme sur ce lot (diagnostic :
`DELETE /api/v1/deals/:publicId/votes` existait déjà et fonctionne, jamais appelé côté client —
fonctionnalité absente, pas une régression de ce lot). `CardVote` gagne `onClicVote`/`retirer()` :
reclic sur la flèche déjà active -> `DELETE`, sinon -> `POST` (upsert, couvre aussi voté -> sens
opposé, déjà fonctionnel, non cassé). Retrait redondant (vote déjà inexistant) testé
explicitement : `200`, jamais une erreur visible, aucune ligne fantôme.

### 3.6 — Historique des prix : DATA-1, puis SEO-5b

- **DATA-1, livré** (#245) : vues, indicateurs, recherche, export, résumé hebdomadaire, dictionnaire (`docs/DONNEES.md`). Premier résumé hebdomadaire le lundi 07/12 à 07:17 UTC.
- **SEO-5b** (affichage de valeurs calculées, jamais des relevés bruts) : seulement quand l'historique couvre **au moins 14 jours** de relevés (premier relevé de scraping attendu au run du 03/12).

---

## 4 — Ce qu'il faut savoir avant de toucher au code

- **Aucune collecte chez un concurrent** (bch7al.ma, Dealabs, Hmizate et tout autre) : ni scraping, ni lecture automatisée, même ponctuelle (trente-septième amendement).

- **Les identifiants publics** (`public_id`) sont des nanoid de 10 caractères sur un alphabet
  restreint **sans `0`, `1`, `l` ni `o`** (anti-confusion). Une contrainte `CHECK` en base le fait
  respecter. Toute fixture écrite à la main doit passer `publicIdSchema` — un test hors ligne le
  vérifie (`apps/web/tests/fixtures.ts`, `packages/db/src/seedFixtures.ts`), après une régression
  réelle du 28/07/2026.
- **Les primitives de charte se conservent sans appelant** (CONTRAT-V1 §8 règle 6). `Chip` n'en a
  plus depuis le lot 7 : elle est gardée, et `apps/web/tests/primitives.ts` la rattache aux tokens
  courants. La supprimer est un amendement du contrat, jamais un nettoyage.
- **Le pipeline écrit directement en base**, hors `/api/v1` — exception documentée, pas une
  entorse au principe « toutes les écritures utilisateur passent par l'API ».
- **Les tests unitaires sont hors ligne** : ni réseau ni base. Ce qui exige un vrai Postgres vit
  dans `apps/web/tests/integration.ts`, job CI séparé — non bloquant parce que Dependabot n'a pas
  les secrets, **pas** pour laisser passer une régression.
- **Les migrations s'exécutent sur le port 5432** (Session pooler) exclusivement, sur confirmation
  explicite et par opération (CONTRAT-V1 §7). Le 6543 est réservé à l'app serverless : il n'a pas
  d'advisory lock, une migration y échoue ou s'applique à moitié.
