# CONTRAT V1 — fidwastafid

*Document de référence gravé en Phase 1. Toute décision future se vérifie contre ce contrat.
Le modifier après le début de la Phase 2 a un coût — ce n'est pas interdit, mais ça doit être
une décision consciente, pas une dérive.*

---

## 1 — Identité & slugs des deals

- **`public_id`** : nanoid **10 caractères**, alphabet `[a-z0-9]` (sans caractères ambigus type `0/O`, `1/l/I`).
  Généré à la création, **immuable à vie**. Fait partie du dump (donnée métier, pas un artefact d'infra).
  C'est l'**identité canonique** du deal — utilisée par l'API, le web, le mobile futur, le B2B.
- **URL web** : `/deal/[slug]-[public_id]`. Le serveur **résout uniquement sur `public_id`**
  (dernier segment après le dernier `-`). Le slug est cosmétique.
- **Slug** : dérivé à la volée depuis le titre courant (`slugify(titre)`, ASCII/minuscules/tirets,
  ~60 car max). **Pas stocké en base.** Si le slug de l'URL entrante diffère du slug canonique
  calculé, 301 vers l'URL canonique (même `public_id`) — gère nativement le cas d'un titre édité.
- **id séquentiel interne (`bigint`)** : jamais exposé, nulle part (URL, API, payload, deep link).
- **Deals expirés** : URL vivante à vie, HTTP 200, affichage d'un état « expiré » + deals similaires.
  Jamais de 404/410 sur un deal expiré — c'est un actif SEO, pas une suppression. **Précisé le
  12/08/2026, dix-huitième amendement conscient, voir ci-dessous** : cette garantie protège un deal
  **ayant été publié**. Un `auto_draft` jamais validé, expiré automatiquement sans être passé par
  `publie`, reste tout aussi vivant (200, jamais supprimé) mais n'est pas un actif SEO — il n'a
  jamais été montré à personne.
- **Prix retiré du slug** (divergence vs plan initial) : un deal est éphémère, son URL est éternelle ;
  le prix vit dans le contenu de la page et les données structurées `Offer` (Phase 5), pas dans l'URL.

**Amendement du 12/08/2026 — indexabilité des deals expirés conditionnée à une publication réelle
(dix-huitième amendement conscient).** Fait générateur : état des lieux SEO du 08/08/2026 puis mesure
en production le 12/08/2026 — 681 des 802 URLs de deals que le sitemap déclarait n'avaient **jamais**
été publiées (`auto_draft` expirés automatiquement après 14 jours, `expirer-auto-draft.mjs`, sans
jamais passer par `publie`). La garantie « URL vivante à vie » ci-dessus protège un actif SEO réel —
une page qui a existé publiquement, potentiellement partagée — pas un brouillon jamais validé.

- **`HTTP 200` et absence de suppression restent universels** : un `expire` jamais publié reste
  accessible à vie, exactement comme avant cet amendement. Rien ne change côté accessibilité —
  seule l'**indexabilité** (balise `robots`) se précise.
- **Critère unique de publication réelle : `deals_protection`** (migration 0015, lot 3) —
  `protege = true` dès qu'une trace d'audit prouve une transition vers `publie` (ou une diffusion
  communautaire, preuve indépendante). Un seul critère, partagé par le sitemap
  (`apps/web/src/app/sitemap.xml/route.ts`) et la balise `robots` de la fiche deal
  (`estActifSeo(statut, protege)`, `_lib/deals.ts`) — deux définitions de « jamais publié »
  dériveraient un jour, exactement le défaut que `deals_protection` existe déjà pour éviter côté
  purge (lot 3/5).
- **`publie` reste toujours indexable** — il l'est par construction : passer en `publie` EST la
  transition que `deals_protection` détecte, `protege` y est donc toujours vrai.
- **`expire` protégé (a été publié) reste toujours indexable** — c'est exactement l'actif SEO que
  cette règle protège depuis l'origine.
- **`expire` non protégé (jamais publié) devient `noindex`** — `{ index: false, follow: false }`,
  même convention que les autres routes non indexables (§2). La page reste servie normalement, le
  maillage interne (fiche → enseigne, fiche → deals liés) ne pointe jamais vers un deal dans cet
  état — ces deux chemins ne surfacent que des `publie` par construction (`fetchDealsLies`,
  `enseigne/[slug]`), jamais un `expire`.

## 2 — Arborescence d'URLs

```
/                              feed (français par défaut, jamais préfixé)
/deal/[slug]-[public_id]       page deal
/enseigne/[slug]               page enseigne   (slug humain stable, curé à la main)
/ville/[slug]                  page ville      (réservé, non actif en v1)
/categorie/[slug]              page catégorie  (actif depuis le lot SEO-3 — 13 slugs fixes,
                               indexable dès 8 deals publiés actifs, sinon noindex, follow ;
                               §3 vingt-deuxième amendement ; « Autre » sans page → 404)
/categorie/[slug]/[sous-slug]  sous-catégorie  (réservé, non actif — amendement ultérieur sur
                               données Search Console)
/bons-plans                    calendrier des promos (indexable ; §3 trente-quatrième amendement)
/bons-plans/[evenement]        page événement  (actif depuis le lot SEO-3 — liste fermée :
                               black-friday, ramadan, aid, rentree, soldes-ete, soldes-hiver ;
                               URL sans année, 200 hors saison ; noindex tant qu'aucune
                               édition n'est configurée)
/guides/[slug]                 guide           (acté le 22/11/2026, non construit — rédigé ou
                               relu par un humain)
/sitemap.xml                   index de sitemaps (actif depuis le lot SEO-3 — renvoie vers
                               les deux suivants ; robots.txt pointe ici)
/sitemap-hubs.xml              sitemap hubs    (actif depuis le lot SEO-3 — accueil,
                               catégories indexables, événements indexables, enseignes,
                               pages statiques ; guides à leur construction)
/sitemap-deals.xml             sitemap deals   (actif depuis le lot SEO-3 — règles de
                               l'ancien sitemap unique, inchangées)
/membre/[pseudo]-[public_id]   profil public   (réservé, PAS construit en v1)
/soumettre                     soumission communautaire (noindex)
/connexion  /inscription       auth (noindex)
/auth/confirm                  callback confirmation email Supabase (noindex) — ajouté en Phase 6
/admin/*                       back-office (noindex, protégé requireAdmin)
/api/v1/*                      API — porte d'entrée unique
/ar/...                        réservé si besoin futur — le français ne bouge jamais
```

**Règles transverses** :
- Minuscules partout (301 depuis toute variante en majuscule).
- Pas de trailing slash (301 depuis la version avec `/`).
- **Pas de facettes croisées** (`/enseigne/x/ville/y`) en v1 — activées plus tard, pilotées par les
  données réelles de Search Console, jamais spéculativement.
- Aucun mapping de redirection 301 depuis la v1 : le routing v1 est un hash routing client
  (`#deal-{id}`), jamais indexé par Google, jamais résolu côté serveur. La v2 démarre propre.

## 3 — Modèle de domaine

**Renommages / ajouts vs schéma actuel** (migrations Phase 2) :

| Table | Changement |
|---|---|
| `deals` | `+public_id` (nanoid10) · `magasin`→`enseigne_id` (FK) · `photo_url`→`image_key` (chemin interne, URL publique dérivée `/img/deals/[public_id]`) · `statut` passe en enum contraint DB · `+type` enum `physique\|en_ligne\|les_deux` · `whatsapp_contact` marqué admin-only |
| `users` | `+public_id` (nanoid10) — même principe, l'uuid auth ne sort jamais |
| `enseignes` | **nouvelle table** (`id`, `slug`, `nom`) — remplace le texte libre `magasin` |
| `votes` | `type`→`sens` (valeurs `chaud`\|`froid`) · contrainte unique `(deal_id, user_id)` · ligne mutable (un seul vote courant par utilisateur/deal) |
| `commentaires` | inchangé |
| `admins` | inchangé — table marqueur, alimente `requireAdmin()` |
| `stats_demographics` | **hors modèle de domaine** — instantané de reporting interne, pas une entité partagée. Problème noté pour `IDEES.md` : absence de dimension temporelle (chaque écriture écrase la précédente, pas d'historique pour des rapports hebdo). |

**Règles de validation zod issues de la distinction physique/en_ligne** :
- `ville` pertinente si `type ∈ {physique, les_deux}`, sans objet si `en_ligne`.
- `lien` attendu si `type ∈ {en_ligne, les_deux}`, sans objet si `physique` pur.

**Ville et catégorie** : enum zod fermé (liste fixe), pas de table dédiée en v1 — upgradable sans
casse si le SEO local le justifie plus tard.

**Convention de nommage** : toute nouvelle valeur d'enum en français (`chaud`/`froid`,
`physique`/`en_ligne`/`les_deux`). `auto_draft` (déjà en prod, câblé pipeline + admin) est conservé
tel quel comme exception historique documentée — pas un précédent pour de futures valeurs.

**Vigilance conformité (à traiter avant Phase 6)** : les champs démographiques d'`users`
(genre, tranche d'âge, situation familiale, nb enfants) alimentent le modèle de revenus B2B data.
Au Maroc, la collecte de données personnelles à fin de revente est encadrée par la CNDP (loi 09-08) —
généralement consentement explicite + déclaration requis. À vérifier avant la bascule prod.

**`enseigne_id` nullable** — un deal peut ne pas avoir d'enseigne (commerces indépendants, hanouts).
Décision produit du 2026-07-14, remplace l'obligation implicite initiale. Pas de valeur placeholder
type "Autre" (rejeté explicitement — page `/enseigne/autre` absurde, données polluées) : un deal sans
enseigne a `enseigne_id`/`enseigneSlug` réellement absents, partout (API, affichage, recherche).

**Amendement du 18/07/2026 — soumission terrain** : `deals` gagne quatre colonnes, pour les
commerces informels marocains (hanout, marché, boutique sans enseigne curée) :
- **`nom_vendeur`** (texte libre, optionnel) — nom du commerce quand ce n'est pas une enseigne curée.
  Les enseignes restent la table curée (`enseignes`, slug administré à la main) ; `nom_vendeur` est un
  texte libre saisi par le soumetteur et **ne génère jamais de page `/enseigne`** — pas de croisement
  entre les deux mécanismes, pas de pollution de la table curée par du texte non vérifié.
- **`adresse`** (texte libre, optionnel) — adresse du commerce.
- **`lien_maps`** (URL, optionnel) — lien Google Maps. Validation stricte à la soumission (liste
  blanche de host + chemin, voir `packages/schemas`) : jamais une URL arbitraire stockée comme lien
  de carte, pour éviter qu'un lien de phishing ou de redirection tierce se fasse passer pour une
  adresse Maps.
- **`motif_rejet`** (texte, **admin uniquement en écriture**) — raison d'un rejet, saisie
  par le curateur, visible par le soumetteur dans son espace membre (`GET /api/v1/me`) : la
  communauté doit comprendre pourquoi son deal n'a pas été publié, pas juste constater le rejet.

  **Amendement du 2026-07-27 — le motif n'est plus optionnel.** Fait générateur : au premier
  rejet réel en production (deal `iih7fmypny`), `motif_rejet` est resté `NULL`. Le champ
  existait et fonctionnait ; il vivait au fond du panneau « Éditer le deal », replié, alors que
  le bouton « Rejeter » était en haut de la carte — on pouvait rejeter sans jamais le voir.
  Un droit du soumetteur ne peut pas dépendre de l'agencement d'un formulaire, ni du zèle du
  curateur : *un champ justifié par le droit de comprendre ne peut pas être facultatif.*
  - **Contrainte applicative, pas DB** : la colonne reste `null`-able. Les lignes historiques ont
    légitimement `NULL` (129 deals rejetés avant cette date) et une contrainte `NOT NULL`
    obligerait à leur inventer un motif — exactement le genre de mensonge que ce contrat refuse
    ailleurs (§« jamais de prix deviné »). Aucune migration pour ce lot.
  - **Vérifiée sur l'état RÉSULTANT**, comme la cohérence physique/en_ligne : rejeter exige un
    motif, mais éditer un deal déjà rejeté et déjà motivé n'a pas à le renvoyer
    (`motifRejetManquant`, `packages/schemas`).
  - **Les deux chemins d'écriture** sont couverts : `PATCH /api/v1/admin/deals/:publicId` **et**
    `POST /api/v1/admin/deals/bulk` (motif commun au lot). Une garantie qui ne tient que sur un
    chemin sur deux n'est pas une garantie.
  - **Raccourcis obligatoires côté back-office** : six motifs préenregistrés en un clic + champ
    libre. Un champ obligatoire sans raccourci se remplit de « x » — l'obligation seule déplace
    le problème au lieu de le régler.

**Amendement du 19/07/2026 — édition curateur complète + récupération d'image (troisième
amendement conscient de la liste fermée, voir §4 ci-dessous)** : `PATCH /api/v1/admin/deals/:publicId`
s'étend de la simple mise à jour de statut à l'édition complète des champs métier du deal
(titre, description, prixPromo, prixNormal, categorie, type, ville, dateFin, lien, enseigneSlug),
en plus des champs terrain déjà éditables (amendement du 18/07/2026 ci-dessus). Toujours
JAMAIS éditables via ce endpoint : `public_id`, `score`, `submitter_id`, `image_key` (celui-ci
passe exclusivement par la route `image` ci-dessous ; `image-depuis-lien` est retirée, amendement 64). Les mêmes règles de
cohérence physique/en_ligne que `POST /api/v1/deals` (`dealCoherenceIssues`, packages/schemas)
s'appliquent, vérifiées sur l'état RÉSULTANT de la fusion patch + valeurs existantes — un PATCH
partiel qui ne touche pas `type`/`lien` reste validé contre leurs valeurs actuelles en base.
`enseigneSlug` distingue explicitement omis (`undefined`, inchangé) de `null` (déliaison
volontaire, "aucune enseigne") — seul champ de cet amendement à supporter l'effacement, les
autres champs facultatifs restent sur la limite acceptée d'origine (omis = inchangé, pas de
moyen de les vider via ce endpoint).

**Extension du 19/07/2026 — upload manuel de secours** (seule voie depuis l'amendement 64, qui
retire `image-depuis-lien`) : certaines sources bloquent la
récupération serveur d'`image-depuis-lien` (Jumia et similaires renvoient 403 aux IP
datacenter, y compris depuis Vercel en prod — constaté en vérification). `POST
/api/v1/admin/deals/:publicId/image` complète le même amendement : upload manuel
(`multipart/form-data`) depuis le formulaire d'édition, sans dépendre du `lien` du deal ni
d'aucun fetch serveur sortant. Le traitement + stockage (sharp, resize ≤1200px, WebP q80,
upload `deals-images`) est factorisé dans un module partagé
(`apps/web/src/app/api/v1/_lib/dealImage.ts`) commun aux deux endpoints — même résultat, même
convention de clé, quelle que soit la voie d'entrée. Le fichier reçu est d'abord identifié par
ses premiers octets (magic bytes JPEG/PNG/WebP), jamais par son Content-Type déclaré
(falsifiable) ; seul le WebP ré-encodé par sharp est stocké, jamais le fichier original — le
ré-encodage neutralise tout contenu malveillant qui y serait embarqué. Limite 5 Mo, rejet
propre au-delà.

**Amendement du 21/07/2026 — taxonomie v2 (cinquième amendement conscient de la liste
fermée)** : la grille de 8 catégories (`Alimentaire`, `Électroménager`, `High-Tech`, `Mode`,
`Maison`, `Beauté`, `Sport`, `Autre`) s'étend à 12, +4 valeurs alimentables par le futur
pipeline multi-sources : `Téléphonie & Internet`, `Gaming`, `Bricolage & Jardin`, `Voyages`.
Les 8 valeurs existantes sont conservées à l'identique (libellés, casse, valeurs stockées) —
aucun renommage, aucune migration de données. Exactement le cas anticipé plus haut dans cette
section (*« enum zod fermé, pas de table dédiée en v1 — upgradable sans casse »*) : `categorie`
est une colonne `text not null` sans contrainte DB (ni enum PostgreSQL, ni CHECK), contrainte
fermée uniquement côté zod (`packages/schemas`) — aucune migration SQL pour ce lot. La
catégorie reste hors schéma d'URL en v1 (`/categorie/[slug]` demeure réservé, non actif, §2) :
extension purement applicative, zéro impact SEO structurel. Décision produit du 21/07/2026 —
explicitement bornée à ces 4 valeurs, pas de catégorie `Enfants`/`Famille` (pas sans données,
voir `IDEES.md`).

**Amendement du 22/11/2026 — pages hub SEO et taxonomie v3 (vingt-deuxième amendement conscient
de la liste fermée).** Fait générateur : audit SEO du 22/11/2026 (lots SEO-1 à SEO-2c). 49 deals
publiés étaient rangés sous `Autre`, dont 17 fournitures scolaires et 6 jouets ou articles pour
enfants. La réserve du cinquième amendement (« pas de catégorie `Enfants` sans données ») est
levée : ces données existent désormais. **Statut : la taxonomie (enum `categorie`) est en
vigueur dès ce lot. Les routes, les règles d'indexation et le découpage du sitemap ci-dessous
sont actés mais pas encore construits** : chaque point sera livré par un lot dédié, et le §2
les marque « acté, non construit » jusque-là. *Mise à jour (lot SEO-3) : `/categorie/[slug]`,
`/bons-plans/[evenement]` et le sitemap découpé sont actifs ; `/guides/[slug]` reste acté, non
construit.*

- **`/categorie/[slug]` passe en actif.** Slugs fixes : `maison`, `electromenager`, `mode`,
  `sport`, `high-tech`, `beaute`, `bricolage-jardin`, `alimentaire`, `telephonie-internet`,
  `gaming`, `voyages`, `fournitures-scolaires`, `enfants-jouets`. `Autre` n'a pas de page.
- **Indexation conditionnelle.** Une page catégorie est indexable à partir de **8 deals
  publiés actifs**. En dessous : `noindex, follow`, et absente du sitemap. La bascule est
  automatique dans les deux sens.
- **Même seuil pour `/enseigne/[slug]`** : moins de 8 deals publiés actifs → `noindex, follow`
  et exclusion de `sitemap-hubs`, bascule automatique (ajout du 22/11/2026, lot SEO-3).
- **`/categorie/[slug]/[sous-slug]`** : réservé, non actif. Son activation passera par un
  amendement ultérieur, fondé sur les données Search Console.
- **`/bons-plans/[evenement]`** est créé, avec une liste fermée : `black-friday`, `ramadan`,
  `aid`, `rentree`, `soldes-ete`, `soldes-hiver`. L'URL ne porte pas l'année et sert à chaque
  édition. Hors saison : HTTP 200, annonce de la prochaine édition et meilleurs deals de la
  précédente. Jamais de 404.
- **`/guides/[slug]`** est créé : contenu rédigé ou relu par un humain, aucune génération en
  masse.
- **Langue.** Les pages sont en français. Des blocs en darija ou en arabe sont autorisés dans le
  sous-titre, l'introduction et la FAQ des pages hub, avec `lang` et `dir` posés sur le bloc.
  `/ar` reste réservé (§2).
- **Sitemap découpé** en `sitemap-hubs` (accueil, catégories indexables, événements, guides) et
  `sitemap-deals`. `lastmod` = date de la vraie modification du contenu, jamais une date
  recalculée.
- **Enum `categorie`** : ajout de `Fournitures scolaires` et `Enfants & Jouets` (14 valeurs).
  Comme au cinquième amendement, `categorie` est une colonne `text not null` sans contrainte
  DB : seule la liste zod change (`packages/schemas/src/enums.ts`), aucune migration de schéma.
  Ordre imposé : le code qui connaît les nouvelles valeurs est déployé **avant** toute ligne
  qui les porte. `toDeal()` (`_lib/deals.ts`) valide `categorie` par `dealSchema.parse` : une
  valeur inconnue du code déployé ferait échouer la lecture du deal.

**Amendement du 23/11/2026 — fraîcheur des deals (vingt-troisième amendement conscient de la
liste fermée).** Fait générateur : audit de fraîcheur SEO-2d du 22/11/2026. Un deal retrouvé par
un scraper n'était jamais mis à jour, aucune colonne ne datait son dernier passage, et sur 10
liens marchands de deals publiés depuis plus de 90 jours, 4 répondaient 404. **Statut : `vu_le`
et la trace des runs sont en vigueur dès ce lot (SEO-2e). Les règles d'expiration par absence
sont actées mais ne s'activeront qu'au lot SEO-2f, après observation.**

- **Colonne `deals.vu_le`** : dernière fois qu'un scraper a retrouvé le deal à la source.
  Renseignée à l'insertion, mise à jour à chaque passage. Elle ne touche ni le prix ni
  `updated_at`.
- **Run « complet ».** Un run de source est complet s'il réussit, n'atteint pas son plafond de
  pages et lit au moins 50 % de la médiane des éléments lus lors de ses 7 derniers runs réussis.
- **Règles d'expiration (activation au lot SEO-2f).**
  - Source complète, non revu depuis 3 jours et au moins 2 runs complets depuis → expiré.
  - Source partielle, non revu depuis 21 jours → expiré.
  - Source hors cron → expiré.
  - Soumission manuelle sans date de fin → expirée 30 jours après sa publication.
- **Garde-fou.** Un run ne fait jamais expirer plus de 25 % des deals actifs d'une source ;
  au-delà, aucune expiration pour cette source et ouverture d'une issue. Une expiration massive
  n'est possible que sur validation humaine d'une liste.
- **URL.** Un deal expiré par ces règles garde son URL, en HTTP 200, avec le bandeau expiré (§1).

**Amendement du 23/11/2026 — publication automatique des deals scrapés (vingt-quatrième
amendement conscient de la liste fermée).** Fait générateur : lot SEO-2g. Un deal `auto_draft`
issu d'un scraper passe automatiquement en `publie` s'il remplit **tous** les critères :

- source active du cron (liste fermée dans `apps/pipeline/_lib/publicationAuto.mjs` : les sources
  de `pipeline-quotidien.yml`, hors bestmark) ;
- `vu_le` dans les 48 dernières heures ;
- prix d'origine présent et strictement supérieur au prix promo ;
- remise entre 20 % et 80 % inclus ;
- catégorie différente de `Autre`, image présente, titre d'au moins 10 caractères ;
- date de fin absente ou supérieure ou égale à aujourd'hui (jour marocain, `public.jour_maroc()`, vingt-huitième amendement) ;
- empreinte non rejetée par l'admin (`memoire_curation`) : un rejet humain n'est jamais annulé
  par une règle automatique ;
- au plus 30 publications automatiques par source et par run (les plus fortes remises) ;
  l'excédent reste en brouillon.

Les soumissions communautaires restent soumises à la modération manuelle. Les brouillons écartés
restent en revue manuelle avec leur motif (`deals.motifs_publication_auto`, migration 0029).
Chaque publication écrit dans `journal_audit` la même trace qu'une publication manuelle
(`update_deal`), attribuée à l'utilisateur système, avec l'acteur `publication-auto` et la version
des règles. Interrupteur : variable de dépôt GitHub `AUTO_PUBLICATION` (`on`/`off`) ; toute autre
valeur que `on` n'écrit rien et le journalise.

**Amendement du 23/11/2026 — un produit, une fiche (vingt-cinquième amendement conscient de la
liste fermée).** Fait générateur : lot SEO-2i. Un produit (empreinte : lien, sinon titre + enseigne)
n'a qu'une fiche, donc une seule URL à vie. Quand un produit revient chez sa source :

- s'il correspond à une **ligne expirée non rejetée par l'admin**, cette ligne est réactivée (même
  `public_id`, même URL) : prix promo, prix d'origine, date de fin et `vu_le` mis à jour, statut
  `auto_draft`, puis passage normal par la publication automatique. Une trace de réactivation est
  écrite dans `journal_audit`. Si plusieurs lignes correspondent, c'est celle qui a déjà été publiée ;
  à défaut, la plus récente ;
- s'il correspond à une **ligne publiée active avec un prix différent**, la ligne est mise à jour si
  la nouvelle remise respecte les critères de publication automatique (20 à 80 %), sinon elle passe
  en `expire`. Garde-fou du vingt-troisième amendement : au-delà de 25 % des deals actifs d'une
  source, aucune expiration sur ce run ;
- l'**image existante est conservée** si l'URL de l'image source n'a pas changé
  (`deals.image_source`, migration 0030) ;
- un **rejet admin** ne bloque un produit (empreinte) que si **aucune fiche de ce produit n'a jamais
  été publiée**. Si le produit a déjà été publié, le rejet est considéré comme le rejet d'un doublon :
  le retour du produit met à jour ou réactive sa fiche conservée, selon les règles ci-dessus, jamais
  une fiche rejetée ou fusionnée. Si la seule fiche publiée a elle-même été rejetée, il n'y a pas de
  fiche à conserver : le produit reste bloqué (complément du lot SEO-2k, même date) ;
- un rejet au motif **« Purge »** (sans distinction de casse) est un nettoyage et **ne bloque jamais
  un produit** : un produit dont le seul rejet est une Purge est traité comme un produit nouveau ou
  réactivable, selon les règles ci-dessus. **Seul un rejet avec un autre motif, sur un produit jamais
  publié, bloque le produit à vie** ; un rejet sans motif n'est pas une Purge (complément du lot
  SEO-2m, même date) ;
- les **soumissions communautaires** ne sont ni modifiées ni réactivées.

Plus aucune nouvelle ligne pour un produit qui a déjà une fiche non rejetée. Conséquences :
`expirer-auto-draft` et `purger-lignes` jugent un brouillon sur `vu_le`, pas sur sa création (une
fiche réactivée a un `created_at` ancien). La page `/bons-plans/black-friday` liste, pendant la
fenêtre, les deals publiés actifs revus à la source dans les 48 dernières heures.

**Amendement du 23/11/2026 — fusion des fiches en double (vingt-sixième amendement conscient de la
liste fermée).** Fait générateur : lot SEO-2j. **Exception au §1** : une fiche fusionnée dans une
autre fiche du même produit répond par une redirection permanente vers la fiche conservée (même
produit, même source). C'est le seul cas où une URL de deal ne répond pas 200 ; la redirection de
slug du §1 reste à part. Techniquement, Next.js émet un **308**, équivalent permanent du 301, comme
pour cette redirection de slug.

- Fiche conservée : la fiche publiée active au `vu_le` le plus récent ; à égalité, la plus
  anciennement publiée.
- Une fiche fusionnée (`deals.fusionne_dans`, migration 0031) reste en `expire`, **sort du sitemap**
  et **n'est jamais réactivée** ni republiée : la réactivation du vingt-cinquième amendement vise la
  fiche conservée.
- Si la fiche conservée est supprimée, la fiche fusionnée redevient servie en 200 plutôt que de
  rediriger vers une page absente.
- Diffusions : une fiche et les fiches fusionnées en elle sont le même produit. Une fiche conservée
  dont une fiche fusionnée a déjà été diffusée sur un canal n'y est pas rediffusée.

**Amendement du 30/11/2026 — pages événement (vingt-septième amendement conscient de la liste
fermée).** Fait générateur : lot EV-0. Modifie les règles de `/bons-plans/[evenement]` fixées par
les vingt-deuxième et vingt-cinquième amendements.

- **Hors saison**, une page événement affiche l'annonce de la prochaine édition et les promos du
  moment, sélectionnées selon les mêmes règles qu'en saison (deals actifs, vus sous 48 h).
  L'affichage des meilleurs deals de l'édition précédente est reporté au lot EV-2 (éditions datées).
- **Sur toutes les pages événement**, en saison et hors saison, les deals dont la remise
  (`1 - prix_promo/prix_normal`) dépasse 80 % sont exclus.
- **Sur les cartes des pages événement** : la description de l'enseigne n'est pas affichée ; l'âge
  affiché est calculé depuis `vu_le`, pas depuis `created_at`.

**Amendement du 30/11/2026 — jour marocain à décalage fixe (vingt-huitième amendement conscient de
la liste fermée).** Fait générateur : lot TZ-1. Le Maroc est en GMT (UTC+0) permanent depuis le
20/09/2026 (décret n° 2.26.530), mais le tzdata du Postgres de production est obsolète et applique
encore UTC+1 à Africa/Casablanca.

- Le jour marocain est calculé à **décalage fixe UTC+0**, via une fonction SQL unique
  (`public.jour_maroc()`, migration 0035) et une fonction TS unique (`jourMaroc()`,
  `packages/schemas/src/jourMaroc.ts`).
- Le nom de fuseau Africa/Casablanca **n'est plus utilisé pour les calculs**. Cette règle remplace
  le calcul du vingt-quatrième amendement et toute mention équivalente.
- La CI compare le décalage fixe à celui du tzdata de Node et échoue en cas d'écart.

**Amendement du 01/12/2026 — déclenchement à heure fixe (vingt-neuvième amendement conscient de la
liste fermée).** Fait générateur : lot CRON-1. En novembre 2026, les crons GitHub sont partis avec
6 h 30 à 13 h de retard.

- **Déclenchement.** La sauvegarde est déclenchée à 03:07 UTC et le pipeline à 05:07 UTC par pg_cron,
  via l'API GitHub `workflow_dispatch` (migration 0036). Le cron GitHub est conservé en secours
  7 jours, avec une garde anti-doublon.
- **Contrôle** à 06:00 UTC, avec alerte explicite sur un webhook Discord privé. Les secrets vivent
  dans Vault, jamais dans le dépôt ; un secret absent lève une exception.
- **Portabilité (modifie le quinzième amendement et le §7).** 0036 exige pg_cron, pg_net et Vault :
  elle ne s'applique pas à un Postgres nu. La CI utilise `supabase/postgres`, à la version de la
  prod. La porte de sortie `pg_dump` reste inchangée pour les données ; sur un autre hébergeur, le
  déclenchement est à remplacer.

**Amendement du 01/12/2026 — appels HTTP sortants de la base (trentième amendement conscient de la
liste fermée).** Fait générateur : lot CRON-1. Modifie le vingt-neuvième amendement : pg_net gardait
les en-têtes en clair dans une file lisible par tout rôle LOGIN, aux droits non révocables sur
Supabase.

- Les appels HTTP sortants de la base passent par l'**extension `http`**, installée dans le schéma
  privé **`http_prive`** (USAGE réservé à `postgres` ; les rôles d'infrastructure Supabase membres de
  `pg_read_all_data` et le superutilisateur y accèdent par nature). Appels **synchrones**, **HTTPS
  uniquement**, vérification des certificats jamais désactivée.
- **pg_net est retirée** (migration 0037) : là où le vingt-neuvième amendement la cite, lire `http`.
- **Aucun secret persisté en base hors Vault.**

**Amendement du 01/12/2026 — expiration automatique des deals disparus (trente et unième amendement
conscient de la liste fermée).** Fait générateur : lot SEO-2f. **Remplace les règles d'expiration et
le garde-fou par validation humaine du vingt-troisième amendement.**

- **Périmètre** : deals publiés actifs issus du scraping. Communauté et catalogue exclus.
- **Candidat** : `vu_le` de plus de 3 jours.
- **Vérification du lien produit** : 404 ou 410, ou redirection finale vers l'accueil ou une page
  catégorie → expiré (`disparu_enseigne`).
- **Vérification de l'offre** : un deal n'est conservé que si la page répond 200, que le produit est
  **en stock** et que le prix affiché est **égal au nôtre** (tolérance 1 %) ; son `vu_le` est alors
  actualisé à l'heure de la vérification ;
  - rupture affichée → expiré (`rupture`) ;
  - prix différent sans prix barré → expiré (`promo_terminee`) ;
  - prix différent avec prix barré → prix et prix d'origine mis à jour, `vu_le` actualisé, si la
    remise reste dans la plage 20-80 % de la fiche produit ; sinon expiré (`promo_terminee`) ;
  - source déclarée sans extraction fiable du prix d'un produit (liste vide à ce jour) → expiré si
    `vu_le` a plus de 7 jours (`non_revu_7j`) ;
  - réponse non concluante → conservé, expiré à 21 jours (`non_revu_21j`).
- **Garde-fou automatique**, sans validation humaine : si les expirations prévues dépassent 25 % des
  publiés actifs d'une source, 3 témoins de la même source vus dans les 48 h sont contrôlés ; si au
  moins 2 ne répondent pas 200, aucune expiration pour cette source dans ce run, et alerte.
- Le garde-fou de 25 % du vingt-cinquième amendement (prix hors critères) est inchangé.
- Le **motif de rejet admin reste obligatoire** (déjà en place, §3). L'**URL en 200 à vie** et le
  traitement des fiches expirées sont inchangés (§1).

**Amendement du 01/12/2026 — conformité de la collecte (trente-deuxième amendement conscient de la
liste fermée).** Fait générateur : lot SRC-1.

- **robots.txt** : toute requête vers une enseigne respecte son `robots.txt`, vérifié avant chaque
  requête.
- **User-Agent** unique et déclaré, « FidwastafidBot/1.0 (+https://fidwastafid.com) », jamais déguisé.
- **Blocage** : une source qui bloque ce robot est suspendue, pas contournée.
- **Maintien de la collecte** malgré les clauses de Bringo, carrefour.ma et Kiabi : décision prise par
  Kamel le 01/12/2026, à réexaminer sur demande d'une enseigne.

**Amendement du 06/12/2026 — robot signé (quarante-cinquième amendement conscient de la liste
fermée).** Fait générateur : lots P-GEN-0 (Atacadao, Acima, Electroplanet et Kitea bloquent le robot
via Cloudflare) et BOT-1. Modifie le trente-deuxième (User-Agent) et fixe un délai minimal par site.

45ᵉ amendement — Robot signé. Toutes les requêtes du robot sont signées selon le protocole Web Bot Auth, avec une clé dont la partie publique est publiée sur fidwastafid.com et la partie privée conservée comme secret. Le robot s'identifie par le User-Agent « FidwastafidBot/1.0 (+https://fidwastafid.com/robot) » ; la page /robot décrit publiquement son comportement. Le client commun impose un délai minimal d'une seconde entre deux requêtes vers un même site, sans réduire les délais plus longs déjà fixés pour une source. La signature ne sert qu'à identifier le robot : elle ne modifie ni le respect du robots.txt, ni l'interdiction de contourner un blocage.

**Amendement du 01/12/2026 — plafond d'insertion et publication par vagues (trente-troisième
amendement conscient de la liste fermée).** Fait générateur : lot SRC-2. Modifie le vingt-quatrième.

- **Plafond unique** : 100 nouveaux deals par enseigne et par run (insertions et réactivations),
  choisis par remise décroissante. Les non retenus sont repris au run suivant s'ils sont toujours en
  promotion. Plafond atteint : signalé dans le résumé Discord. Un deal actif déjà en base (`vu_le`,
  prix) ne compte pas.
- **Plafonds supprimés** : 30 publications par source et par jour, et tout plafond justifié par la
  modération manuelle. Tout deal inséré qui satisfait les règles de publication automatique est publié
  dans la journée.
- **Disjoncteur** : voir l'amendement du 17/12/2026 (56ᵉ amendement) pour les seuils en vigueur ; au-delà du seuil, plus aucune insertion
  ni réactivation, et alerte Discord.
- **Vagues** : statut `programme` et `publication_prevue` ; publication à 08:00, 12:00, 17:00 et
  21:00 UTC (heure marocaine) par pg_cron (`public.publier_vague()`). Deals répartis à tour de rôle
  entre enseignes, par remise décroissante dans chaque enseigne. Date de publication affichée = heure
  réelle de la vague (`created_at` réécrit, ancienne valeur dans `journal_audit`).
- **Non exposé** : un deal non publié (brouillon, programmé, rejeté) n'est exposé nulle part, images
  comprises. `/img` ne sert que les deals publiés ou expirés ; l'aperçu de modération passe par
  `GET /api/v1/admin/deals/:publicId/image` (admin).
- **« Autre »** : inséré en brouillon (dans le plafond), jamais dans la file de modération, en attente
  du classement automatique (lot CLS-1).

**Amendement du 01/12/2026 — calendrier des promos (trente-quatrième amendement conscient de la liste
fermée).** Fait générateur : lot EV-1a.

- **Date du jour J** par événement, avec un indicateur « date lunaire » (`content/hubs.ts`). Distincte
  des éditions : elle n'ouvre ni période, ni page indexable. Un hub peut en porter plusieurs, chacune
  avec son nom (les deux Aïd, hub `aid`).
- **`/bons-plans`** : page « Calendrier des promos », indexable, au sitemap, JSON-LD `BreadcrumbList`
  seul. Rubriques « En ce moment » et « Prochainement », masquées si vides. Title « Calendrier des
  promos au Maroc {année} : Ramadan, Aïd, Black Friday » ; H1 « Calendrier des promos {année} » ; meta
  description « Les dates des grands moments de promos au Maroc, Ramadan, Aïd, soldes, Black Friday, et
  les offres repérées pour chacun. » ; {année} = année du prochain événement listé.
- **Fenêtres** : « en cours » = édition en cours ; « bientôt » = date de début (édition, sinon jour J)
  dans 21 jours ou moins. Priorité à « en cours », puis au plus proche.
- **Lien dynamique** (ligne de navigation de 44 px sous l'en-tête en mobile, non collante ; en-tête en
  desktop) : nom de l'événement en cours ou bientôt, sinon « Calendrier des promos ». Présent aussi au
  pied de page (« Calendrier des promos »). Aucun autre élément de menu.
- **Carte d'événement** sur l'accueil : « {Événement} commence vers le {jour mois} » (lunaire),
  « {Événement} commence le {jour mois} » (fixe) ou « {Événement} : {n} promos en ce moment », bouton
  « Voir les promos ». Aucune carte hors de ces fenêtres.
- **Fil d'Ariane** des pages événement : Accueil › Calendrier des promos › {Événement}.
- **Consentement** *(remplacé par l'amendement 53)* : un refus est mémorisé et respecté aussi durablement qu'une acceptation ; le bandeau
  ne revient pas, et aucune mesure ne part après un refus. Aucun clic n'est mesuré.
- **Contenu exclu** (décision de Kamel du 01/12/2026) : aucun produit lié à l'alcool ou au porc n'est
  publié, sur aucune page. Règle fermée sur le titre et la catégorie d'origine, jamais la description
  (`packages/schemas/src/contenuExclu.ts` et `public.contenu_exclu`, migration 0040, mêmes cas de
  test). Appliquée à la publication (`public.publier_vague()` rejette au lieu de publier) et
  rétroactivement, expirés compris : statut `rejete`, motif « contenu exclu ». **Exception au §1** : la
  fiche d'un deal rejeté pour ce motif répond 404, même si elle a été publiée, et sort du sitemap, des
  pages, des compteurs, de l'API et de `/img`. Aucun rejet manuel : tout passe par la règle.
  L'exclusion à l'insertion par le pipeline viendra au lot de nettoyage.

**Amendement du 02/12/2026 — contenu exclu à l'insertion, règle « champagne », carrefour.ma par l'API
(trente-cinquième amendement conscient de la liste fermée).** Fait générateur : lot de nettoyage du
02/12/2026.

- **Exclusion à l'insertion** : le pipeline n'insère ni ne réactive aucun deal pour lequel la règle de
  contenu exclu est vraie (même module que le site, `packages/schemas/src/contenuExclu.ts` ; aucune
  copie des listes). Le log du run compte les deals écartés et en cite 5 avec leur terme.
  `public.publier_vague()` garde son contrôle en seconde ligne.
- **Règle « champagne »** : « champagne » seul n'exclut que si la catégorie Fidwastafid du deal est
  Alimentaire ; flûte(s) et seau à champagne restent toujours exclus (migration 0042, mêmes cas de test
  en TS et en SQL). Un deal rejeté par l'ancienne règle et admis par la nouvelle est remis en file s'il
  satisfait encore les règles de publication, avec une trace `journal_audit`.
- **carrefour.ma dans la vérification des disparus** : la page répond 200 même pour un produit
  inexistant ; seule l'API décide. Produit absent de l'API (404, 410, ou 200 sans produit) alors que
  l'API trouve au moins 3 témoins sur 5 : expiré (`disparu_enseigne`). API en erreur ou moins de
  3 témoins trouvés : inconclusif (21 jours au plus).

**Amendement du 02/12/2026 — expression « à champagne » (trente-sixième amendement conscient de la
liste fermée).** Fait générateur : lot CLS-2 réduit.

- **« à champagne »** est toujours exclu, quelle que soit la catégorie : seau, flûte, coupe, verre,
  refroidisseur à champagne (migration 0043, mêmes cas de test en TS et en SQL). « champagne » seul
  reste exclu seulement en catégorie Alimentaire (trente-cinquième amendement).

**Amendement du 02/12/2026 — produits et historique des prix (trente-septième amendement conscient de
la liste fermée).** Fait générateur : lot SEO-5a (modèle validé par Kamel le 02/12/2026).

- **Produit** : entité distincte du deal (`produits`). Identité : enseigne + lien canonique, sinon SKU
  propre à l'enseigne. Porte EAN (somme de contrôle vérifiée), SKU, marque normalisée, catégorie
  d'origine et catégorie Fidwastafid (règles CLS-1, recalculée à chaque passage ; « exclu » pour le
  contenu exclu, jamais lié à un deal). Un deal porte son `produit_id`.
- **Relevés de prix** : le prix de tout produit lu pendant un run (publié ou non, en promo ou non) est
  relevé une fois par jour marocain, dernier relevé du jour retenu ; relevés aussi tirés de la
  vérification des disparus. **Aucune requête supplémentaire** : on n'enregistre que ce qui est déjà lu.
- **Rétention** : relevés quotidiens pendant 13 mois, puis résumé mensuel par produit (min, max, moyenne,
  nombre) ; produit non revu depuis 18 mois supprimé avec ses relevés et résumés
  (`public.retention_releves()`, pg_cron le 1er du mois).
- **Qualité** : prix nul, négatif ou illisible : relevé non écrit, compté comme rejeté. Prix barré
  inférieur au prix (ancien prix plus bas chez l'enseigne) : relevé écrit avec le prix, prix barré vide,
  non suspect, compté à part (`prix_barre_incoherent`, hors du taux de rejet ; corrections validées par
  Kamel le 02/12/2026). Produit sans identité (ni lien canonique ni SKU, ex. inwi) : aucun relevé,
  compté à part (`sans_identite`, hors du taux de rejet). Prix variant d'un facteur supérieur à 5 avec le relevé précédent : écrit, marqué suspect,
  exclu des calculs. Médiane d'une source variant de plus de 50 % d'un run à l'autre : alerte Discord.
  Une ligne de qualité par source et par run (`runs_qualite`), le même résumé dans le log.
- **Aucun accès public aux relevés bruts** : RLS sans policy, aucun droit pour anon, authenticated et
  service_role ; le site n'exposera que des valeurs calculées (lot SEO-5b).
- **Aucune collecte ni lecture automatisée sur un site concurrent** (bch7al.ma, Dealabs, Hmizate et
  tout autre), même ponctuelle.

**Amendement du 02/12/2026 — couche de consultation des données (trente-huitième amendement
conscient de la liste fermée).** Fait générateur : lot DATA-1 (migration 0045).

- **Schéma `analytique`, consultation interne seulement** : vues sur les produits et relevés
  (prix actuel et historique, baisses, fausses promos, fraîcheur et qualité des sources), table
  `indicateurs_quotidiens` conservée sans limite, recherche `rechercher_produits`, calendrier des
  événements recopié de `content/hubs.ts`. Jamais exposé par l'API PostgREST, aucun droit pour
  anon, authenticated et service_role ; aucun texte visible par les visiteurs.
- **Définitions uniques des indicateurs** (remise, prix habituel, baisse de prix, fausse promo,
  produit suivi, nouveau, expiré) : `docs/DONNEES.md`, source unique. Toute vue, tout export et
  tout résumé les reprend sans les redéfinir.
- **Export réservé à l'administrateur et tracé** : `GET /api/v1/admin/export` (§4), CSV UTF-8 avec
  BOM, séparateur « ; », virgule décimale, dates JJ/MM/AAAA, plafond 100 000 lignes ; chaque export
  écrit une ligne `journal_audit` (compte, vue, filtres, nombre de lignes). Sous `/api/v1` comme
  toute route qui appelle le module auth (§5).
- **Rôle de lecture analytique** `lecture_analytique` : NOLOGIN tant qu'aucun outil de BI n'est
  branché ; USAGE et SELECT sur le schéma `analytique` seul, aucun droit sur `public`.
- **Résumé hebdomadaire sur le Discord privé** (webhook d'alerte existant, Vault) : le lundi à
  07:17 UTC par pg_cron et l'extension http, comme le contrôle des déclenchements (trentième
  amendement) ; un envoi en échec fait échouer le job.

**Amendement du 03/12/2026 — stabilisation des runs quotidiens et exceptions d'exclusion
(trente-neuvième amendement conscient de la liste fermée).** Fait générateur : lot STAB-1 (migration
0046). pg_cron était à l'heure les 02/12 et 03/12 ; le 03/12, le cron de secours GitHub du pipeline est
parti à 04:38 UTC, avant pg_cron (05:07), et le pipeline a tourné deux fois.

- **Fin du cron GitHub du pipeline** (modifie le vingt-neuvième amendement) : `pipeline-quotidien.yml`
  n'est plus déclenché que par pg_cron (05:07 UTC) ou à la main (`workflow_dispatch`). La garde
  anti-doublon de CRON-1 est retirée.
- **Secours de la sauvegarde** : retiré depuis la bascule du 22/12/2026. La base de production est sauvegardée par le serveur (fws-sauvegarde). db-backup.yml, qui sauvegardait Supabase, est désactivé et n'a plus de déclenchement planifié.
- **Verrou de run quotidien du pipeline** : au démarrage, si `pipeline_runs` porte déjà un run complet
  réussi pour le jour marocain (`public.jour_maroc()` ; une ligne pour chaque source attendue, aucune
  injoignable ni interrompue), le run s'arrête sans rien écrire (« run complet déjà effectué
  aujourd'hui »). Les deux verrous cèdent à `forcer=true` (`workflow_dispatch`) ; illisibles, ils
  laissent le run s'exécuter avec un avertissement.
- **Run doublon du 03/12** (run 47036712395, 04:38 UTC) : déclaré doublon et journalisé
  (`docs/INCIDENTS.md`, `apps/pipeline/_lib/seriesSources.mjs`), aucune ligne supprimée ; ses lignes
  sont retirées du calcul des séries d'échecs par source.
- **Exceptions du contenu exclu** (modifie les trente-quatrième à trente-sixième amendements) :
  l'expression « lie de vin » (couleur) n'exclut pas ; Dindy et Koutoubia rejoignent les exceptions de
  la charcuterie (dinde, volaille, poulet, bœuf, veau, halal). Même règle et mêmes cas de test en TS
  (`packages/schemas/src/contenuExclu.ts`) et en SQL (`public.contenu_exclu`, migration 0046), droits
  inchangés.

**Amendement du 03/12/2026 — fiabilité des indicateurs (quarantième amendement conscient de la liste
fermée).** Fait générateur : lot DATA-1b (migration 0047). Avant le 03/12/2026, les relevés venaient
tous de la reprise, partiels (2 à 552 produits par jour) ; « expiré » comptait les produits non revus
(347 le 01/12, 63 Univers Para le 03/12). Modifie le trente-huitième amendement ; définitions dans
`docs/DONNEES.md`, source unique.

- **Expirés** : deals passés au statut expiré ce jour-là, avec un motif d'expiration, quelle que soit
  la source. **Non revus** : produits vus la veille et non revus ce jour-là (nouvel indicateur).
- **Jour fiable** : à partir du premier jour de relevés réels par scraping (03/12/2026), repère posé
  une fois dans `analytique.reperes`. Les indicateurs antérieurs sont conservés, marqués non fiables.
- **Résumé hebdomadaire et vues d'évolution** : jours fiables seulement. Moins de 3 jours fiables dans
  la semaine : une ligne le dit, aucune comparaison avec la semaine précédente.
- **Run doublon du 03/12 (04:38 UTC)** : ignoré aussi par la qualité des sources
  (`analytique.runs_doublons`, jumelle de la liste du pipeline). Droits et RLS inchangés.

**Amendement du 03/12/2026 — refonte visuelle des pages événement (quarante-et-unième amendement
conscient de la liste fermée).** Fait générateur : lot EV-1b.

EV-1b — Refonte visuelle des pages événement. Fêtes religieuses : voile vert translucide, lune et
lanterne safran, étoiles. Black Friday : vert plein, titre Anton, compte à rebours en direct. Les
remises affichées en décor (étiquettes, bandeaux) sont les vraies meilleures remises de l'édition en
cours, jamais des valeurs fixes. Animations CSS coupées sous prefers-reduced-motion: reduce. Textes
visibles validés par Kamel le 03/12/2026 (liste en annexe de l'amendement).

*Annexe — textes visibles validés le 03/12/2026* (mot pour mot ; {…} = valeurs calculées) :

1. « Prochain rendez-vous » / « En ce moment »
2. « Ensuite »
3. « J-{n} » et « avant le début »
4. « {n} promos en ce moment »
5. « Être prévenu sur WhatsApp » (calendrier), « Être prévenu » (accueil)
6. « Dates du Ramadan et de l'Aïd » et « Elles dépendent de l'observation de la lune et sont
   confirmées la veille. Le calendrier se met à jour dès l'annonce officielle. »
7. « Jusqu'au {jour mois} »
8. « promos en cours », « meilleure remise », « avant l'Aïd »
9. Filtres : « Toutes », « Meilleures promos », « Moins de 100 DH », puis les noms de catégories
   existants
10. « Les meilleures promos », « Moins de 100 DH », « Toutes les promos », « Tout voir »
11. « Recevoir les meilleures promos du Ramadan sur WhatsApp »
12. « En cours », « {n} promos · jusqu'au {jour mois} », « Fin dans », « jours », « heures », « min »,
    « s »
13. « TOP REMISES », « TOUTES LES PROMOS »

Textes EV-1a déjà validés et réutilisés : « Calendrier des promos », H1 « Calendrier des promos
{année} », « {Événement} commence vers le {jour mois} » / « {Événement} commence le {jour mois} »,
« Voir les promos », « vers le {jour mois} », « le {jour mois} », « du {jour mois} au {jour mois} ». Le
titre de la page d'une fête reste le nom de l'événement. Le texte « Prochainement » disparaît
(remplacé par « Ensuite »). Title, meta description et JSON-LD des pages inchangés. Texte pour lecteur
d'écran du compte à rebours (non affiché) : « Fin dans {j} jours {h} heures {m} min ».

L'encart WhatsApp de la page Ramadan est affiché en permanence, pendant une édition comme hors
édition, dès que le lien de la chaîne est renseigné.

Correctifs du 03/12 après contrôle visuel : une seule mise en page pour toutes les pages événement,
pendant et hors édition (en-tête thématique, bandeau défilant, sélection des meilleures remises, moins
de 100 DH, liste complète), centrée dans le conteneur du site ; filtres regroupés derrière un bouton
« Filtres » identique à l'accueil ; hors édition, les remises affichées en décor et dans les sélections
sont les vraies remises des promos du moment affichées sur la page ; à l'accueil, pendant la période
d'un événement (J-21 jusqu'à la fin de l'édition), la carte d'événement remplace le bloc d'explication
en 3 étapes, qui revient ensuite.

Correctifs du 03/12 (2) : sur les pages événement, une seule ligne défilante automatique présente les
meilleures promos (plus de section « Moins de 100 DH » ni de liens « Tout voir ») ; le choix « Moins
de 100 DH » reste disponible dans les filtres. Filtre « Meilleures promos » : deals à -50 % ou plus ;
s'il y en a moins de 4, les 12 plus fortes remises.

**Amendement du 05/12/2026 — sources high-tech (quarante-deuxième amendement conscient de la liste
fermée).** Fait générateur : lot SRC-HT-1.

SRC-HT-1 — Sources high-tech. Sources ajoutées : Duga (API WooCommerce publique), UltraPC (listes
PrestaShop), Marjane Mall (vendeur officiel Marjane/MARJANEMALL uniquement), Biougnach (API JSON du
site), sous réserve du test depuis l'infrastructure du pipeline. Collecte maintenue malgré les clauses
des conditions générales, robots.txt respecté et robot déclaré (décision de Kamel, même règle que le
01/12). Osaka écartée (prix barrés systématiquement gonflés), Electroplus reportée (volume
insuffisant), Jumia, Digitronics et Electroplanet non collectées (protection anti-robots). Règles
nouvelles applicables à toutes les sources : (1) un produit indiqué épuisé par la source n'est jamais
inséré ; (2) un deal dont le prix barré dépasse 2 fois le prix actuel le plus bas du même produit
(même EAN ou même référence fabricant) relevé dans une autre enseigne est rejeté (motif
prix_barre_gonfle). Seuil de remise inchangé (30 % minimum, 80 % maximum), plafond de 100 nouveaux
deals par enseigne et par run inchangé.

Résultat du test depuis les runners GitHub (05/12/2026, workflow src-ht-essai) : Duga, UltraPC et
Marjane Mall répondent 403 dès robots.txt (robot bloqué), elles ne sont pas activées ; seule
Biougnach est collectée.

**Amendement du 06/12/2026 — images du pipeline (quarante-troisième amendement conscient de la
liste fermée).** Fait générateur : lot BIOU-1 (74 brouillons Biougnach en `image_absente` au run du
06/12/2026 : images servies en `application/octet-stream`, refusées sur leur Content-Type).

43ᵉ amendement — Images du pipeline. Le pipeline reconnaît une image à ses premiers octets (JPEG,
PNG ou WebP), jamais au Content-Type annoncé par le site, comme l'upload admin, et la stocke avec le
type ainsi reconnu. Une image est retenue si son format est reconnu et si ses dimensions se lisent ;
ni sa taille ni son poids ne sont des critères de refus. Tout fichier refusé est compté dans le
rapport du run. Un deal en brouillon dont le seul motif est image_absente et qui est revu dans
l'extraction reçoit son image au run suivant, puis repasse par la règle de publication automatique.

**Amendement du 06/12/2026 — seuil de remise, disjoncteur et journal des écartés
(quarante-quatrième amendement conscient de la liste fermée).** Fait générateur : lots SEUIL-0 et
SEUIL-1 (le seuil de 30 % écartait l'essentiel du high-tech et de l'électroménager, où les baisses
réelles sont faibles en pourcentage ; insertion à 30 %, publication automatique et vérification
d'expiration à 20-80 % : trois règles différentes pour une même remise).

44ᵉ amendement — Seuil de remise, disjoncteur et journal des écartés. Un deal est retenu si sa
remise atteint 30 %, ou si sa remise atteint 10 % avec une économie d'au moins 50 DH, ou, dans les
catégories High-Tech et Électroménager, si son prix est réellement baissé avec une économie d'au
moins 100 DH ; l'économie est la différence entre le prix barré et le prix, et la remise reste
plafonnée à 80 %. La même règle s'applique à l'insertion, à la publication automatique et au maintien
d'un deal lors de la vérification d'expiration. Le disjoncteur est fixé à 3 000 publiés actifs, avec
une information Discord à 2 500, en attendant la mesure de la consommation Vercel ; le plafond de 100
nouveaux deals par enseigne et par run est maintenu. Chaque produit écarté à l'insertion est
enregistré avec son motif dans un journal conservé 30 jours, résumé dans le rapport Discord du lundi.

**Amendement du 07/12/2026 — fiches de deals expirés et doublons (quarante-sixième amendement
conscient de la liste fermée).** Fait générateur : lots EXP-1 (arrêté) et EXP-2 (une fiche de deal
publié puis expiré répondait 200 mais affichait encore la disponibilité chez l'enseigne, le lien vers
l'enseigne, et restait dans le sitemap ; la Search Console signalait en 404 une fiche rejetée comme
doublon).

46ᵉ amendement — Fiches de deals expirés et doublons. La fiche d'un deal publié puis expiré reste en ligne et indexable, sort du sitemap, n'affiche plus aucun lien ni aucune mention de disponibilité chez l'enseigne, et présente jusqu'à six promos en cours de la même catégorie. Un deal jamais publié reste servi en noindex et une fiche exclue par la règle alcool et porc répond 404, comme aujourd'hui. Un deal rejeté comme doublon dont la fiche conservée est connue redirige vers celle-ci (301).

**Amendement du 07/12/2026 — sauvegarde externe et surveillance des tâches (quarante-septième
amendement conscient de la liste fermée).** Fait générateur : lots DOC-1, URG-1 et SEC-0 (la copie
hors GitHub de la sauvegarde n'a jamais tourné ; les dumps étaient publiés en clair dans un dépôt
public ; les échecs de quatre tâches pg_cron ne remontaient nulle part).

47ᵉ amendement — Sauvegarde externe et surveillance des tâches. La sauvegarde quotidienne de la base est chiffrée avant toute publication ; le NAS de Kamel en récupère chaque nuit une copie, sans détenir la phrase de chiffrement, et conserve 30 copies quotidiennes et 12 copies mensuelles. Le contrôle de 06:00 vérifie toutes les tâches planifiées des dernières 24 heures et alerte sur Discord en cas d'échec ou d'absence d'exécution.

**Amendement du 07/12/2026 — historique du prix (quarante-huitième amendement conscient de la
liste fermée).** Fait générateur : lot SEO-5b (119 fiches « explorées, actuellement non indexées »
dans la Search Console ; l'historique du prix est une information que l'enseigne ne donne pas).

48ᵉ amendement — Historique du prix. La fiche deal affiche l'encadré « Historique du prix » sous le prix lorsque le produit compte au moins 3 relevés sur au moins 14 jours de suivi : prix le plus bas relevé et sa date, date de début du suivi, et badge « prix le plus bas » si le prix actuel est le plus bas depuis au moins 30 jours. Aucun chiffre n'est extrapolé ; sans historique suffisant, l'encadré n'est pas affiché.

**Amendement du 12/12/2026 — isolement des sources et contrôle par source (cinquantième amendement
conscient de la liste fermée ; le numéro 49 est réservé à l'hébergement VPS, lot SOCLE-1).** Fait
générateur : run du 12/12/2026 (certificat de www.bringo.ma expiré chez l'enseigne ; Bringo, sur la
chaîne principale, a fait sauter les sept autres sources ; le contrôle de 06:00 était satisfait par une
seule ligne). Lot CONF-1.

50ᵉ amendement — Isolement des sources. Chaque source de collecte s'exécute de façon isolée : l'échec d'une source, quelle qu'en soit la cause, n'empêche jamais les autres sources ni les étapes de publication, de revalidation et d'expiration de s'exécuter. Un domaine dont le robots.txt est injoignable est abandonné pour le run dès ce constat, sans autre requête. Tout échec est signalé. Chaque matin, le contrôle vérifie, source par source, que chaque source attendue a produit son run du jour, et signale toute absence.

**Amendement du 12/12/2026 — sources retirées : contrôle quotidien, alerte au retour seulement
(cinquante et unième amendement conscient de la liste fermée).** Fait générateur : lot CONF-1b
(l'alerte de série de Decathlon, source retirée, aurait été émise chaque jour). Précise le cinquantième.

51ᵉ amendement — Sources retirées. Une source retirée du run quotidien ne déclenche plus d'alerte de série. Elle est contrôlée chaque jour par deux requêtes au plus, par le client signé du robot : robots.txt, puis une seule page de référence si robots.txt l'autorise, rien d'autre. Elle est « accessible » si robots.txt est lisible, la page autorisée et la réponse 200 avec au moins un produit reconnu par le scraper existant. Le dernier état et sa date de changement sont mémorisés par source. Un seul message est envoyé, au passage d'« inaccessible » à « accessible » (source retirée de nouveau accessible, à réexaminer) ; aucun tant que l'état ne change pas ; le passage inverse met l'état à jour sans message. Le contrôle ne réactive jamais une source : c'est une décision de Kamel. Il remplace le réexamen hebdomadaire.

**Amendement du 12/12/2026 — Crawl-delay et dix sources SRC-5 (cinquante-deuxième amendement conscient de la liste fermée).**
Fait générateur : lot SRC-5 (audits SRC-4 et SRC-4b). Complète les 45ᵉ (cadence), 50ᵉ (isolement) et 51ᵉ (sources retirées) ; aucun d'eux n'est modifié.

Amendement 52 — Crawl-delay et sources SRC-5 (décembre 2026). Le robot respecte la directive Crawl-delay de robots.txt : l'intervalle entre deux requêtes vers un même site est le plus grand de 1 seconde et du Crawl-delay déclaré. Lorsque ce délai ne permet pas de lire toutes les pages dans le budget de temps de la source, le robot lit moins de pages ; il n'ignore jamais le délai. Dix enseignes rejoignent la collecte quotidienne : Güzelhome, Mon Jouet, Vinci, Mobilia, Ambiance Design, Le Matelas Maroc, Diamantine, Yves Rocher, Excellence Maroc et Electro Bousfiha. Chaque source est collectée uniquement sur le site de l'enseigne, par le robot déclaré, robots.txt respecté. Chaque deal est soumis au SEUIL-1 et aux règles communes : produit épuisé non inséré, prix barré gonflé rejeté, exclusion de l'alcool et du porc, plafond de 100 nouveaux deals par enseigne et par run. Chaque source est isolée conformément à l'amendement 50 : son échec n'interrompt pas les autres. Une source bloquée est suspendue, jamais contournée.

**Amendement du 14/12/2026 — Hébergement (quarante-neuvième amendement ; numéro réservé, adopté après le 52ᵉ).**
Fait générateur : lot SOCLE-1 (migration vers un serveur administré par Fidwastafid). Statut : adopté ; en vigueur depuis le 15/12/2026 (fin de SITE-1 : le site est servi par le serveur administré).

Amendement 49 — Hébergement (décembre 2026). La plateforme est hébergée sur une infrastructure administrée par Fidwastafid, organisée en zones séparées. Le public n'atteint le serveur que par Cloudflare, sur le seul port 443, et le serveur refuse toute connexion qui ne vient pas de Cloudflare. L'administration, la recette et la récupération des sauvegardes passent par un réseau privé réservé à Kamel et au NAS. La collecte s'exécute hors du serveur et dépose les deals par une API authentifiée, sans accès direct à la base. Les sauvegardes sont chiffrées avant de quitter le serveur. Aucun service n'exige de carte bancaire ni d'autorisation de facturation à l'usage, en dehors du serveur. Les règles de sécurité du §9 s'appliquent sans changement. Tout changement d'hébergement est décrit dans le dépôt et le dossier d'exploitation et prévoit un retour arrière testé.

**Amendement du 15/12/2026 — Mesure d'audience sans cookie (cinquante-troisième amendement).**
Fait générateur : lot MESURE-1. Statut : en vigueur dès la fusion du lot ; texte validé par Kamel le 15/12/2026.

Amendement 53 — Mesure d'audience sans cookie (décembre 2026). Le site mesure sa fréquentation avec Cloudflare Web Analytics, sans cookie ni suivi d'un site à l'autre. Il n'affiche donc ni bandeau de consentement ni lien « Cookies » en pied de page. Seuls restent le cookie de session et le brouillon de soumission local, strictement nécessaires. La règle « Consentement » de la liste des comportements du site est remplacée par la présente. Tout autre outil de mesure exigera un nouvel amendement et un texte validé par Kamel. Aucun clic n'est mesuré.

Complément (décembre 2026) : les cinq dernières listes parcourues sont gardées dans l'onglet du navigateur et utilisables 30 minutes au plus, pour y revenir au même endroit. Elles ne contiennent ni compte ni vote, et ne sont jamais transmises au serveur.

**Amendement du 16/12/2026 — pages événements à deux blocs (cinquante-quatrième amendement conscient de la liste fermée).**
Fait générateur : lot EV-PAGES (conception validée le 15/12/2026 ; décision du 16/12 : aucun événement n'est associé à des rayons). Statut : en vigueur à la fusion d'EV-PAGES. Modifie, pour les pages événement, l'indexation (vingt-deuxième amendement) et la borne de remise (vingt-septième) ; les titres de liste du quarante-et-unième sont remplacés par ceux des deux blocs, et les soldes d'hiver ont pour titre principal le titre validé le 16/12 au lieu du seul nom de l'événement.

Complément du 16/12/2026 (contrôle visuel de Kamel, avant l'entrée en vigueur), pour toutes les pages événement :
- la mise en page reste celle du quarante-et-unième amendement (en-tête, compte à rebours, bandeau des remises, frise de cartes, liste avec le bouton « Filtres » et son panneau) ; seul le contenu de la frise, du bandeau et de la liste change ;
- la frise et le bandeau présentent d'abord les offres rattachées à l'événement (meilleures remises), puis, s'il y en a moins que leur capacité, les meilleures offres du moment ; titres existants inchangés ;
- la liste présente les offres rattachées sous « Offres annoncées par les enseignes », par pages de 24 avec « Charger plus de deals » ; si elles sont moins de 24 pour le filtre choisi, suivent, sous « Autres bons plans du moment », des offres non rattachées (pendant une édition : publiées pendant celle-ci ; hors édition : bons plans du moment) jusqu'à 24 au total ; le même filtre s'applique aux deux parties ; un titre dont la partie est vide est absent.

Amendement 54 — Pages événements à deux blocs (décembre 2026). Une page événement présente d'abord les offres que l'enseigne rattache elle-même à l'événement (page, rayon ou libellé de l'enseigne), puis, sous un titre distinct, les autres bons plans publiés pendant l'événement. Une offre que l'enseigne ne rattache pas à l'événement n'est jamais présentée comme en faisant partie. Une page événement couvre tous les rayons ; les filtres de catégorie du site s'y appliquent. Les dates d'une édition sont celles constatées chez les enseignes, jamais inventées. Une page événement dotée de textes validés reste indexable hors édition. La règle de remise des pages événements est celle de SEUIL-1.

**Amendement du 16/12/2026 — visuel propre à chaque événement (cinquante-cinquième amendement
conscient de la liste fermée).** Fait générateur : contrôle K1 du lot EV-PAGES (croissant de lune du
Ramadan sur la page des soldes d'hiver).

Amendement 55 — Chaque événement a un séparateur et des couleurs qui lui correspondent, ou le visuel neutre par défaut (étoile, comme Black Friday) s'il n'en a pas de propre ; jamais le visuel d'un autre événement. Visuels propres : Black Friday, et les fêtes religieuses (Ramadan, Aïd : lune et lanterne, quarante-et-unième amendement). Soldes d'hiver, soldes d'été et rentrée : visuel neutre.

**Amendement du 17/12/2026 — disjoncteur relevé à 20 000 (cinquante-sixième amendement conscient de la liste fermée).**
Fait générateur : lot DISJ-1. Le 17/12/2026 au matin, 2 982 deals étaient publiés et 13 programmés ; les insertions par run avaient été de 733 (14/12), 332 (15/12), 37 (16/12) et 8 (17/12) pour plus de 4 000 deals retenus, et le disjoncteur à 3 000 avait quasiment arrêté les nouveautés sur le site.

Amendement 56 — Le disjoncteur est relevé à 20 000 deals publiés actifs (programmés compris), avec une information Discord à 15 000. Il sert à arrêter une anomalie, non à limiter le catalogue : la limite de 3 000 avait été fixée en attendant la mesure de la consommation Vercel, qui ne sert plus le site depuis le 15/12/2026. Le plafond de 100 nouveaux deals par enseigne et par run est maintenu. Un run qui insère plus de 1 500 deals déclenche une alerte Discord, sans arrêt. Après la bascule des données sur le serveur, le disjoncteur sera remplacé par une surveillance de l'espace disque et de la taille de la base.

**Amendement du 17/12/2026 — API d'ingestion (cinquante-septième amendement conscient de la liste fermée).** La collecte dépose ses résultats par des routes réservées, sous /api/v1/ingestion. Elles ne sont ouvertes ni aux visiteurs ni aux membres : chaque appel porte un jeton et une signature horodatée, à usage unique. Un dépôt porte sur une source entière ; le serveur le valide selon les schémas du contrat et applique les mêmes règles que le pipeline, dans un module partagé. Un dépôt rejoué ne crée aucun doublon. Les images restent téléchargées par le robot, chez l'enseigne, puis déposées par cette API. Un interrupteur ferme ces routes par défaut. L'exception qui autorise le pipeline à écrire directement en base reste en vigueur jusqu'à la mise en service de l'API ; elle est levée par l'amendement « données ».

**Amendement 58 — Données, comptes et collecte.** À partir de la bascule des données, la base, l'authentification et les images sont hébergées sur le serveur de la plateforme. La base n'effectue aucun appel vers Internet : les alertes et les résumés sont envoyés par des tâches du serveur. Chaque usage dispose d'un rôle de base distinct, limité à ce dont il a besoin. La collecte n'écrit plus directement en base : elle dépose ses résultats par l'API d'ingestion, qui les valide selon les schémas du contrat ; l'exception qui autorisait le pipeline à écrire en base est levée. Les comptes existants ne sont pas migrés : le compte administrateur est recréé avec une double authentification.

**Amendement 59 — Page en arabe.** La page `/ar`, jusqu'ici réservée, est ouverte : une page unique en arabe qui présente le site, l'événement du moment, les meilleures promotions, les rayons et des questions fréquentes. Elle est indexable, figure au sitemap et est reliée à l'accueil comme sa version en arabe. Les titres des offres restent dans la langue de l'enseigne. Aucune offre n'y est présentée comme liée à un événement si l'enseigne ne l'annonce pas. Toute autre page en arabe demande un nouvel amendement.

**Amendement 60 — Charte de la page en arabe.** La page `/ar` a sa propre mise en page : fond vert argan, motif zellige et étoile à huit branches, jaune, terre cuite et bleu nuit en aplat, polices Alexandria et IBM Plex Sans Arabic, animations coupées pour les visiteurs qui les refusent. Le séparateur et les couleurs de l'événement suivent l'amendement 55 ; les soldes d'hiver y ont un visuel de neige. Les cartes d'offres de cette page sont verticales, sans boutons de vote. La charte du §8 reste inchangée sur toutes les autres pages.

**Amendement 61 — Recherche par mots.** La recherche du site compare des mots, et non des suites de lettres : l'ordre des mots, les majuscules, les accents, les tirets et les pluriels ne changent pas le résultat. Un seul mot suffit : toutes les offres dont le titre ou l'enseigne contient ce mot apparaissent. Si plusieurs mots sont tapés, tous doivent correspondre. Des équivalents en français, en arabe et en darija, tenus dans le dépôt, donnent les mêmes offres. Le début d'un mot, puis les fautes de frappe, ne sont rapprochés que si aucune offre ne correspond. Le nombre affiché est toujours celui de la liste. Cet amendement remplace celui du 05/08/2026 sur la recherche.

**Amendement 62 — Correctifs de sécurité automatiques.** Les images en service sont analysées chaque jour. Quand un correctif existe pour une faille grave ou critique, l'image du site ou du serveur web est reconstruite, testée, signée et installée automatiquement, avec retour à la version précédente si le contrôle de santé échoue. Seules les versions correctives de la série en service sont installées ainsi ; un changement de série, une mise à jour de la base de données ou une intervention manuelle est signalé et attend une décision. Toute faille critique qui ne peut pas être corrigée automatiquement, et toute faille grave déjà exploitée, déclenche une alerte rappelée chaque jour jusqu'à sa résolution.

**Amendement 63 — Offres rattachées à un événement.** Une offre n'est rattachée à un événement que si l'enseigne l'indique elle-même, par une page, un rayon ou un libellé explicite. Le rattachement conserve sa preuve et sa date. Une page ou un libellé présent toute l'année ne suffit pas. Une édition s'ouvre et se ferme automatiquement selon ce qui est constaté chez les enseignes ; aucune date n'est inventée. Le rattachement ne dispense une offre d'aucune règle de publication.

**Amendement 64 — Robot strictement signé.** Il modifie le quarante-cinquième. Aucune requête du robot n'est envoyée sans signature valide : si la signature est impossible, la requête n'est pas envoyée, la collecte s'arrête et une alerte est émise. Un site qui répond 401, 403 ou par un défi anti-robot n'est plus sollicité jusqu'à la prochaine lecture programmée, dès la première réponse. Un délai Retry-After est respecté en entier ; s'il dépasse le temps disponible, le site est laissé jusqu'à la prochaine lecture programmée. Les réessais sont limités à deux par requête. Le répertoire de clés est signé à chaque requête, pour cinq minutes au plus, et n'est jamais mis en cache. La récupération d'une image depuis un lien par l'administration est retirée ; le téléversement manuel reste possible.

**Amendement 65 — Nouvelles enseignes et revendeurs vérifiés.** Sources ajoutées à la collecte : Decathlon, iStyle, Playstore, Le Mobilier et Mojaa. Un revendeur n'est ajouté que si sa société ou sa chaîne est identifiée, s'il vend du neuf et si ses promotions contrôlées sur la fiche sont justes. Un produit dont le texte affiché indique occasion, usagé, comme neuf, reconditionné, remis à neuf, déballé ou produit d'exposition est écarté, quelles que soient ses données techniques. Un produit piraté ou modifié pour contourner une protection (jailbreak, console flashée, jeu ou logiciel craqué, abonnement IPTV) est écarté de toutes les sources. Quand la liste ne donne pas un stock fiable, le stock est lu sur la fiche avant l'insertion.

**Amendement 66 — Pages prix par type de produit.** Les adresses `/prix/air-fryer`, `/prix/lave-vaisselle` et `/prix/machine-a-laver` sont ouvertes. Chaque page réunit les offres publiées d'un seul type d'appareil : prix le plus bas par taille, liste des offres, répartition des prix, conseils et questions. Tous les chiffres sont calculés à partir des offres en ligne. Les accessoires, consommables, jouets et lots de plusieurs appareils sont écartés. Une taille absente du titre n'est jamais devinée. Deux liens au plus mènent à des guides d'organismes ou d'associations de consommateurs, après les offres, jamais à un comparateur ni à un site de promotions. Ces pages ont leur mise en page propre, avec la palette du site. Une page n'est indexée que si elle compte au moins cinq offres. Une nouvelle page de ce type demande un besoin réel, une vingtaine d'offres dans plusieurs enseignes et l'accord de Kamel.

**Amendement du 25/12/2026 — photos AVIF (soixante-septième amendement).**

67ᵉ amendement — Photos AVIF. Le pipeline reconnaît aussi le format AVIF à ses premiers octets, en plus de JPEG, PNG et WebP (43ᵉ amendement). L'image est convertie en WebP comme les autres. L'upload admin ne change pas.

**Amendement 69 — Boutiques de marques et nouvelles enseignes.** Sources ajoutées à la collecte : De'Longhi, Skechers, Puma, Dolidol, King Jouet et Gobébé. Une source n'est ajoutée que si sa société est identifiée et si rien n'indique que ses promotions sont permanentes. Une source dont les prix barrés se révèlent permanents est suspendue. Pour un produit vendu en plusieurs tailles, coloris ou dimensions, le prix, le prix barré et le stock affichés sont ceux d'une même variante.

**Amendement 75 — Soldes annoncées sur l'accueil.** Il complète le soixante-troisième. Un libellé écrit en texte sur l'accueil d'une enseigne, qui nomme la saison ou l'édition de l'événement, peut compter comme une annonce de l'enseigne. Il ne suffit pas seul : il faut aussi que ce libellé soit apparu pendant la fenêtre de l'événement, ou qu'une baisse de prix soit constatée selon la règle existante. Les offres rattachées sont celles de la page liée au libellé, ou à défaut celles de la page de promotions de l'enseigne. Un libellé vu hors de la fenêtre ne compte pas.

**Amendement 76 — Aucune source laissée sans cause connue.** Il modifie le trente et unième, le trente-cinquième et le cinquantième. Quand le robots.txt d'un site ne répond pas dans le délai prévu, une seule nouvelle tentative est faite, au moins deux minutes plus tard. Quand un site refuse une requête, le robot s'arrête aussitôt sur ce site jusqu'à la prochaine lecture programmée et garde de quoi comprendre le refus : code, en-têtes utiles et texte de la page reçue. Dans les deux cas, la source est signalée le jour même avec sa cause, ou la mention « cause inconnue ». Elle reste lue aux collectes suivantes : une source n'est retirée que sur décision de Kamel, une fois la cause établie. Une offre en ligne n'est jamais retirée parce que son site est injoignable ou refuse le robot, que ce soit pour le robots.txt, une page ou une API : elle est conservée et relue à la collecte suivante. Au bout de 21 jours sans lecture possible, l'enseigne est signalée à Kamel avec le nombre d'offres concernées, et lui seul décide de les garder ou de les retirer. La limite de 21 jours reste appliquée aux autres réponses non concluantes.

**Amendement 77 — Rattrapage d'une source muette.** Il complète le soixante-seizième. Quand le robots.txt d'une source n'a pas répondu aux deux tentatives d'une collecte, la source est relue une fois le même jour, après la collecte, depuis une autre machine du même service, par le même robot déclaré et signé. Un refus, un défi ou toute autre réponse du site ne donne jamais lieu à un rattrapage. Si la source reste muette, elle est signalée comme telle.

**Amendement 79 — Une langue à la fois.** Dans la bande défilante et le bloc d'accueil, chaque message est entièrement en français ou entièrement en arabe, jamais les deux dans la même phrase. La bande alterne les messages. Le bloc d'accueil passe en entier d'une langue à l'autre ; le visiteur peut choisir la sienne et arrêter l'alternance. Seuls les libellés de vote « ربح » et « خسارة » et la signature de la marque restent en arabe partout. Le bouton vers l'enseigne s'écrit « شوف العرض ».

**Quatre-vingt-unième amendement.** Quand les expirations prévues d'une source dépassent 25 % de ses offres en ligne, elles ne sont plus seulement bloquées : le même jour, la vérification des offres disparues ouvre la fiche de chaque offre concernée. Une fiche lue qui montre un prix plein, une rupture ou un produit retiré fait expirer l'offre. Une fiche illisible ou une réponse douteuse la conserve et déclenche une alerte. Aucune liste n'est à valider à la main. Un prix affiché chez nous est toujours toutes taxes comprises : si la source ne donne qu'un prix hors taxe, l'offre n'est ni publiée ni mise à jour, et la cause est signalée.

**Amendement 82 — Page du robot : finalité de recherche.** Il complète le soixante-quatrième. La page /robot dit que le robot indexe les offres pour le moteur de recherche du site et qu'il relève les prix pour leur historique. Les autres textes de la page ne changent pas.

**Amendement 83 — Jamais de retour en arrière involontaire.** Le serveur n'installe pas de lui-même une version du site plus ancienne que celle en service : il la garde et envoie une alerte. Un retour en arrière reste possible sur ordre explicite. Un téléchargement en échec est réessayé, avec une alerte s'il dure.

**Amendement du 18/07/2026 — consentement WhatsApp public** : la règle "`whatsapp_contact`
n'apparaît jamais hors admin" (ci-dessous, §4) est remplacée par une règle conditionnée au
consentement du soumetteur — voir §4. `deals` gagne **`whatsapp_public`** (booléen, `not null default
false`) : `true` uniquement si le soumetteur a explicitement consenti à la publication de son contact
WhatsApp. Sans consentement (valeur par défaut), le comportement reste celui d'origine — admin
uniquement. Motivation : au Maroc, WhatsApp est le canal de vente standard des commerces informels ;
l'interdiction totale d'affichage empêchait un usage commercial de base que le vendeur lui-même
souhaite. **Deuxième amendement conscient** à la liste fermée du contrat (le premier était l'espace
membre du 16/07/2026, §4 ci-dessous) — décision produit, pas une dérive.

**Amendement du 05/08/2026 — suppression douce (dixième amendement conscient, plan « suppression
administrative des deals », lot 1).** `deals` gagne **`supprime_le`** (`timestamptz`, nullable, sans
défaut) : `null` = visible, une date = supprimé à cet instant. **Jamais de `DELETE` réel sur
`deals`** — sans PITR (une seule sauvegarde, artefact GitHub 30 jours), une suppression dure serait
irréversible en pratique ; `supprime_le` transforme le geste en `UPDATE`, défait par un autre
`UPDATE`. Neutralise au passage le `ON DELETE CASCADE` de `votes`/`commentaires`/`diffusions` sur
`deals` : la ligne n'étant jamais réellement supprimée, ces tables ne perdent jamais rien.

- **Exclusion exhaustive.** Toute lecture, publique ou admin, exclut `supprime_le is not null` :
  feed, fiche, page enseigne, sitemap, proxy d'image, commentaires, compteurs (`/deals/compte`,
  `/admin/deals/compte`), file de modération, doublons admin, verrou de vote, `/me`. Le seul endroit
  qui lit délibérément l'inverse est `GET /api/v1/admin/deals?supprime=true` (§4) — l'onglet dédié.
  Le pipeline (dédoublonnage, expiration auto des `auto_draft`) exclut aussi les lignes supprimées :
  une ligne masquée ne doit ni bloquer une réinsertion, ni changer de statut pendant qu'elle est
  invisible (sinon une restauration ultérieure mentirait sur le statut d'origine).
- **Règle de repli, gravée ici pour de bon** (préparatoire au lot 3 — le critère de protection
  contre la purge à venir n'est PAS le statut, mais l'existence d'une trace de publication dans
  `journal_audit`) : **en cas de doute ou d'absence de trace d'audit, un deal est toujours considéré
  comme protégé. Jamais l'inverse.** Une classification qui hésite entre « protégé » et « supprimable »
  choisit protégé, systématiquement — un faux positif coûte une ligne de plus en base, un faux négatif
  coûte un actif SEO ou une preuve.

**Amendement du 05/08/2026 — mémoire de curation (onzième amendement conscient, lot 2).** Bug actif
corrigé, pas seulement une préparation : le dédoublonnage du pipeline (`insert-deals.mjs`) matchait
sur titre+enseigne+**prix_promo** — un deal rejeté par l'admin revenait dès que le vendeur changeait
son prix de quelques dirhams, la décision ne survivant pas à la ligne rejetée.

Nouvelle table **`memoire_curation`** (migration 0014) : `empreinte` + `decision` (`'rejete'` seule
valeur possible aujourd'hui) + `deal_origine_public_id` (référence **souple**, jamais une FK — la
mémoire doit survivre à ce qu'il advient de la ligne d'origine, y compris sa suppression douce) +
`motif` + `decide_le`/`decide_par`. **Jamais le prix** dans l'empreinte — fonction SQL
`empreinte_curation(lien, titre, enseigne_id)`, **partagée** entre le pipeline (JS) et l'admin web
(TS) : lien produit en priorité (fort, même principe que `DEAL_DOUBLON_JOIN`/`par_lien`), repli sur
titre+enseigne sinon.

- Le pipeline consulte la mémoire **avant** le dédoublonnage titre+enseigne+prix : un produit dont
  l'empreinte porte une décision `rejete` active n'est jamais réinséré.
- L'admin (PATCH unitaire et `bulk`) écrit une entrée à chaque **vraie transition** vers `rejete`
  (jamais sur l'édition d'un deal déjà rejeté, qui écrirait une entrée par correction de motif sans
  nouvelle décision).
- **Rétroactif** : la migration alimente la table depuis les 417 `rejete` déjà en base au moment du
  lot — sans ce rattrapage, la mémoire démarre vide et le bug continue de s'appliquer à tout
  l'historique déjà rejeté. `decide_par` vient de `journal_audit` (entrée la plus récente pour le
  deal) quand elle existe, laissé `NULL` sinon plutôt que deviné.
- **Lever une décision** — `POST /api/v1/admin/memoire-curation/:id/lever` (§4) : répond à la
  question « un deal rejeté puis légitimement republié par l'enseigne à un autre moment, que
  devient-il ? ». Sans ce geste, la mémoire serait une liste noire définitive. Lever ne supprime
  rien (même principe que `supprime_le`) : pose `levee_le`/`levee_par`/`levee_motif`, l'entrée reste
  lisible dans l'historique, seul le pipeline cesse de la consulter.

**Amendement du 05/08/2026 — critère de protection contre la purge (douzième amendement conscient,
lot 3).** Vue **`deals_protection`** (migration 0015, lecture seule — aucune ligne de donnée
modifiée) : `protege` (booléen) par `public_id`, calculé, jamais stocké.

Le critère n'est **pas le statut courant** — mesuré : 0 des 430 `expire` de production n'a jamais
été `publie` (le pipeline expire directement un `auto_draft` trop ancien sans passer par `publie`).
Le critère est l'**existence d'une trace de publication dans `journal_audit`**, qui survit à tout
changement de statut ultérieur. Trois voies, dans l'ordre :

1. transition vers `publie` dans `journal_audit`, sous l'une des **deux formes JSON réellement
   rencontrées** (`update_deal` imbrique sous `statut.apres` ; `update_statut` — action historique,
   plus émise par le code actuel mais présente dans l'historique réel — et `bulk_update_statut`
   sont plates, `apres` à la racine) ;
2. une diffusion communautaire (`diffuser_telegram`/`diffuser_discord`), preuve indépendante — ne
   peut arriver que sur un deal `publie` (garde côté API) ;
3. **repli protecteur** : toute action `journal_audit` d'un type **non énuméré** par les deux voies
   ci-dessus est un doute, pas une absence — protégée. La liste des actions non probantes (édition
   hors statut, diffusion annulée, image, suppression douce, restauration) est fermée ; une action
   future non listée y bascule automatiquement, sans modification de cette vue.

**Résistance au contournement vérifiée** (test d'intégration) : un deal publié puis rétrogradé en
`auto_draft` reste protégé — l'historique ne s'efface jamais, seul le statut courant change.

**Classification mesurée sur la production (05/08/2026)** — chiffre qui dimensionne les lots 4 et 5 :

| Statut | Protégées | Purgeables |
|---|---|---|
| `publie` | 113 | 0 |
| `rejete` | 2 (ont été publiées, puis retirées) | 415 |
| `auto_draft` | 0 | 643 |
| `expire` | 0 | 430 |
| `en_attente` | 0 | 2 |
| **Total** | **115** | **1490** |

**Amendement du 05/08/2026 — purge d'images (treizième amendement conscient, lot 4).** Le seul geste
irréversible de tout le plan « suppression administrative des deals » : contrairement à
`supprime_le` (lot 1) et `memoire_curation.levee_le` (lot 2), un fichier Storage réellement effacé ne
revient pas. Construit **désarmé** — voir plus bas.

`deals` gagne **`image_purgee_le`** (`timestamptz`, nullable, migration 0016). `image_key` **n'est
jamais effacé** : il reste la trace historique de ce qui existait ; seul `image_purgee_le` fait foi
de ce qui est réellement récupérable. `toDeal()`/`toDealAdmin()` (`_lib/deals.ts`) et
`resolveDealImageKey()` (`_lib/lookup.ts`) masquent l'image dès que `image_purgee_le` est renseigné,
quel que soit l'état de `supprime_le`.

**Question posée à la conception : que devient une ligne purgée puis restaurée ?** `POST
.../restaurer` (lot 1) n'efface que `supprime_le`, jamais `image_purgee_le` — la ligne redevient
visible **sans image**, jamais avec un lien mort servi comme si le fichier existait encore. Vérifié
par test d'intégration (`apps/web/tests/integration.ts`) : après restauration, la fiche publique
reste 200 (deal `expire`, actif public), `imageKey` est absent du payload, et la route proxy
`/img/deals/[publicId]` répond 404 plutôt que de tenter de servir un fichier disparu.

Script `apps/pipeline/purger-images.mjs`, double garde-fou :

1. **Délai de 90 jours** après `supprime_le`, pas 30 — l'artefact de backup GitHub ne vit que 30
   jours (`db-backup.yml`). Purger avant créerait une fenêtre où une restauration serait incomplète
   et silencieuse : le deal revient, son image non.
2. **Double condition, jamais une seule** : `supprime_le is not null` **ET**
   `deals_protection.protege = false` (lot 3, même repli protecteur — tout doute protège).

**Désarmé par défaut** : `PURGE_IMAGES_ACTIF` absent (ou différent de `"true"`) → le job rapporte
(nombre de fichiers, volume) sans effacer un seul octet de Storage, sans poser `image_purgee_le`,
sans écrire au `journal_audit`. Depuis la bascule du 22/12/2026, le serveur produit ce rapport chaque dimanche (`fws-taches purge-images`), sans jamais rien supprimer ; le workflow GitHub `purge-images.yml` est retiré. Armer la purge reste une décision explicite et nommée. Vérifié en lecture seule sur la production le 05/08/2026 :
0 ligne actuellement en suppression douce, donc 0 fichier candidat quel que soit le délai simulé —
attendu, aucune ligne n'a encore atteint le seuil.

**Attribution `journal_audit`** : première écriture non portée par un admin humain. Utilisateur
système **`Pipeline`** (`00000000-0000-0000-0000-000000000001`, `public_id` `systemepq2`, inséré par
la migration 0016) — sans ligne dans `admins`, aucun accès, seulement une identité de traçabilité.
Une entrée par run actif (jamais en mode à blanc), `cible_type = 'deals_purge'`, `details` porte le
compte de fichiers, le volume et la liste des `public_id` traités.

**Alerte en cas d'échec réutilisée, jamais dupliquée** : `.github/actions/alerte-issue` (même
mécanisme que le backup et le pipeline quotidien) — un job de purge muet qui échoue laisserait croire
au nettoyage.

**Durcissement du 05/08/2026 — le DELETE Storage éprouvé pour de vrai.** Le seul geste irréversible
de tout le dispositif était aussi le seul qu'aucun test n'exerçait — comblé avant le lot 5, sur un
préfixe Storage de test isolé (`test-purge/`, hors du motif `deals/{publicId}.webp` : ne peut jamais
être l'image réelle d'un deal), jamais un fichier de production (`apps/pipeline/verifier-purge-storage.mjs`,
script de vérification manuelle, pas un test CI — il déclenche de vrais appels contre le vrai projet
Supabase, volontairement, faute d'émulateur Storage).

- **Constat empirique** : Supabase Storage encapsule un `DELETE` sur une clé absente sous un **HTTP
  400 générique**, jamais un 404 — le vrai statut sémantique vit dans le corps JSON
  (`code: "NoSuchKey"`). Un fichier déjà absent est désormais traité comme un **succès** (l'état
  visé est atteint), jamais une erreur — sinon un candidat dont le fichier a disparu pour toute
  autre raison (run précédent interrompu, suppression manuelle) resterait bloqué à l'identique à
  chaque tentative.
- **Le pire cas nommé par la conception — DELETE Storage abouti, écriture du marqueur qui échoue ou
  n'affecte aucune ligne (« image détruite, base croit qu'elle existe »)** — est désormais
  **impossible à masquer** : `purgerImages()` vérifie que l'`UPDATE` de `image_purgee_le` affecte
  exactement une ligne et lève immédiatement sinon, sans écrire au `journal_audit`. Le run s'arrête
  bruyamment, l'alerte part. Combiné au point précédent, le système **converge** au run suivant : le
  candidat reste sélectionné (marqueur toujours `null`), le nouveau `DELETE` retrouve le fichier déjà
  absent (`NoSuchKey` = succès), la pose du marqueur est retentée — jamais une nouvelle tentative de
  suppression sur un fichier déjà détruit.
- **Ordre non négociable, jamais l'inverse** : taille (best effort) → `DELETE` Storage → `UPDATE`
  marqueur. Marquer avant d'avoir confirmé la suppression risquerait l'erreur symétrique (marqué
  purgé alors que le fichier existe encore) — écartée par construction.
- **Quatre scénarios vérifiés pour de vrai**, pas seulement raisonnés : suppression nominale
  (fichier réel détruit, marqueur posé), fichier déjà absent au départ (aucune exception, marqueur
  posé quand même), Storage en erreur réelle (clé API invalide — lève, marqueur jamais posé, fichier
  intact), et le pire cas ci-dessus (client-façade pour forcer l'échec du seul `UPDATE`, tout le
  reste — le `DELETE` Storage — passe par le vrai réseau).

**Amendement du 05/08/2026 — purge automatique des lignes (quatorzième amendement conscient, lot 5).**
Automatise ce que le lot 1 permet à la main : `apps/pipeline/purger-lignes.mjs` pose `supprime_le`
(EN SUPPRESSION DOUCE, jamais un `DELETE`) sur les lignes dormantes jamais publiées. Réversible par
construction — contrairement au lot 4, aucun geste irréversible ici : une ligne auto-supprimée se
restaure exactement comme une ligne supprimée à la main.

**Périmètre restreint, PAS les 1490 lignes purgeables de la classification lot 3 — deux exclusions
volontaires :**

- **`expire` exclu.** CONTRAT-V1 §1 grave « URL vivante à vie, jamais de suppression » pour un deal
  expiré — un actif SEO indexé. Un admin peut déjà le supprimer à la main (lot 1) ; l'automatiser à
  l'échelle contredirait l'esprit de cette règle gravée. **Question tranchée explicitement** avant
  toute construction, pas une omission découverte après coup.
- **`en_attente` exclu.** File de modération humaine active — le supprimer automatiquement ferait
  disparaître une soumission jamais jugée par un admin, sans qu'aucun humain ne l'ait vue. Ne
  concerne que 2 lignes aujourd'hui ; exclu par principe, pas par volume.

Périmètre retenu : `rejete` et `auto_draft`, jamais publiés (`deals_protection.protege = false`,
double condition, jamais une seule), dormants depuis `DELAI_JOURS_PURGE_LIGNES` (**60 jours** depuis
`created_at` — valeur choisie, pas imposée : nettement en dessous des 90 jours du lot 4 puisque
c'est une décision réversible, nettement au-dessus d'un cycle de curation normal). En pratique,
`auto_draft` s'auto-expire déjà en `expire` après 14 jours (`expirer-auto-draft.mjs`) — un
`auto_draft` encore présent après 60 jours de dormance est donc rarissime, sans être structurellement
exclu ici.

**`journal_audit` réutilise l'action `supprimer_deal`** (déjà classée non-probante par
`deals_protection`, migration 0015) plutôt qu'un nouveau type d'action — `details.automatise: true`
fait la différence avec le geste manuel. Inventer une action distincte aurait exigé une nouvelle
migration pour l'ajouter à la liste fermée (repli protecteur sinon, lot 3), sans bénéfice : c'est le
même fait côté domaine, qu'un humain ait cliqué ou qu'un cron ait tourné.

**Désarmé par défaut**, mêmes conventions que le lot 4 : `PURGE_LIGNES_ACTIF` absent/faux → rapporte
(nombre de lignes, par statut) sans écrire. Depuis la bascule du 22/12/2026, le serveur produit ce rapport chaque dimanche (`fws-taches purge-lignes`), sans jamais rien supprimer ; le workflow GitHub `purge-lignes.yml` est retiré.

**Chiffres mesurés en lecture seule sur la production le 05/08/2026** — c'est ce qui décide de
l'armement :

| | Délai simulé 0 jour (aucune dormance exigée) | Délai réel 60 jours |
|---|---|---|
| `auto_draft` | 642 | 0 |
| `rejete` | 415 | 0 |
| **Total** | **1057** | **0** |

**0 ligne au délai réel** : rien n'a encore 60 jours de dormance (projet Supabase créé le
12/07/2026) — attendu, pas un bug. Le chiffre à 1057 dit la taille du bassin qui s'accumulera
progressivement ; c'est lui qui doit être regardé avant toute décision d'armer, pas le 0 d'aujourd'hui.

**Amendement du 05/08/2026 — recherche insensible aux accents (quinzième amendement conscient).**
Fait générateur : « electromenager » ne trouvait jamais un deal dont le titre contient
« Électroménager » — `ILIKE` (paramètre `q`, `_lib/dealsFilters.ts`) est déjà insensible à la casse,
jamais aux accents. Vérifié en lecture seule sur la production le 05/08/2026, cas réel : 3 deals
`publie` contiennent « crêpière » dans leur titre, 0 trouvés en cherchant « crepiere » (sans accent).

Extension **`unaccent`** (migration 0017), schéma `public` — pas `extensions` (convention Supabase
pour pgcrypto/uuid-ossp) : cette migration doit s'appliquer identiquement sur Supabase ET sur un
Postgres nu (local, CI, VPS cible, CONTRAT-V1 §7), qui n'a pas de schéma `extensions`.

- **`unaccent()` appliqué aux DEUX côtés de la comparaison** (le motif ET les trois colonnes déjà
  interrogées : `titre`, `enseigne.nom`, `enseigne.slug`) — symétrique par construction, jamais deux
  chemins de code séparés pour « la requête a des accents » et « le contenu en a » : peu importe
  lequel des deux, la comparaison passe toujours par la même transformation des deux côtés.
- **AUCUN INDEX créé — décision délibérée, pas un oubli.** Un index expression btree sur
  `unaccent(titre)` n'accélérerait PAS `ilike '%motif%'` (joker en tête ET en queue, jamais un
  préfixe) : seul un index trigramme (`pg_trgm`) le ferait. **`pg_trgm` et le classement par
  pertinence sont explicitement HORS PÉRIMÈTRE** de ce lot (113 deals : gain non mesurable,
  complexifierait le curseur de pagination — CONTRAT-V1 §4, « le curseur embarque la signature des
  filtres » — sans bénéfice observable). Un index qui ne sert à rien en lecture coûterait quand même
  à chaque écriture du pipeline (insertion en volume, quotidienne) : la décision retenue est un coût
  d'écriture **nul** — vérifié après migration, `\d deals` ne montre aucun index nouveau, le jeu
  d'index reste identique à avant ce lot.
- **Testé sur des cas réels** (fixtures d'intégration délibérément asymétriques — l'une porte les
  accents dans le titre, l'autre dans la requête, pour que le test ne puisse pas réussir par
  coïncidence) : « electromenager » trouve « Électroménager », « café »/« crêpière » (avec accent)
  trouvent des titres écrits sans accent, et réciproquement — les deux sens vérifiés séparément.
  « Électroménager » n'apparaît littéralement dans aucun titre de production à ce jour (c'est une
  `categorie`, jamais recherchée par `q` — hors périmètre de ce lot, `q` reste titre/enseigne
  uniquement) ; « téléphonie » n'apparaît que sur des deals non publiés — deux constats honnêtes,
  pas des échecs du correctif.

**Amendement du 05/08/2026 — état voté persistant (seizième amendement conscient).** `CardVote`
affichait un état « voté » optimiste, côté client uniquement (score reçu, jamais le vote courant de
l'utilisateur) : au rechargement, un vote déjà émis redevenait invisible. Dette tracée dans
`docs/IDEES.md` depuis la refonte Tadelakt.

**Chemin retenu : endpoint dédié, PAS un enrichissement de `dealSchema`.** Trois chemins évalués —
rendu serveur de la page, endpoint dédié, enrichissement de la charge utile du deal. **`dealSchema`
et `dealAdminSchema` restent inchangés** : le vote courant de l'appelant n'est structurellement pas
une propriété du deal (il dépend de QUI regarde), l'ajouter à `Deal` aurait rendu CE payload
dépendant de l'identité de l'appelant. Concrètement, deux mécanismes distincts, choisis par contexte :

- **Fiche d'un deal seul** (`deal/[slugAndId]/page.tsx`) : résolu **en SSR direct**, une requête
  serveur supplémentaire (le vote de CET utilisateur pour CE deal), zéro appel client, zéro flash.
  `resolveCurrentUser()` est déjà appelé sur cette page pour `SiteHeader` — dédupliqué par requête
  (`cache()`, React) — cette résolution ne coûte donc rien de plus qu'une requête SQL supplémentaire,
  triviale (un seul deal).
- **Feed** (`GET /api/v1/deals`, paginé, servi à des visiteurs anonymes) : **`GET
  /api/v1/deals/mes-votes?ids=...`**, endpoint séparé, appelé côté client, UNIQUEMENT si un
  utilisateur est connecté (`estConnecte`, calculé serveur via `resolveCurrentUser()` et transmis en
  prop — jamais déduit côté client). **Un visiteur anonyme n'émet AUCUNE requête vers ce endpoint** :
  coût strictement nul, `GET /api/v1/deals` reste identique, byte pour byte, à avant ce lot — aucun
  risque pour une éventuelle mise en cache future de ce endpoint (il n'en a pas aujourd'hui : la page
  qui l'appelle est déjà `force-dynamic`, jamais mise en cache par le CDN — vérifié, aucune régression
  possible sur ce point précis).
- Appelé une fois à l'affichage initial ET après chaque « Charger plus » (nouveaux `publicId`
  uniquement) — jamais pour un `publicId` déjà connu.

**Coût mesuré, pas supposé** : `votes` porte aujourd'hui 8 lignes en production (2 utilisateurs) — la
jointure `deals.public_id = any($ids)` (indexée, contrainte `unique`) + filtre `user_id` (non indexé
seul, mais `votes` reste de taille négligeable à l'échelle du projet) est instantanée. Aucun index
nouveau créé — même principe que le lot recherche ci-dessus : pas d'infrastructure sans bénéfice
mesurable. Si `votes` grossit significativement, un index sur `user_id` seul serait le premier geste,
documenté ici pour ne pas le redécouvrir.

**L'état optimiste reste inchangé** : `CardVote` applique le vote reçu du serveur **une seule fois**,
à la première valeur connue (`useRef`) — un clic qui suit n'est jamais écrasé par une réponse serveur
arrivée en retard. **Couvre le vote retiré** : la table `votes` ne garde que l'état courant (pas un
historique) — un vote retiré (`DELETE .../votes`) n'apparaît simplement plus dans la réponse de
`mes-votes`, sans cas particulier à coder.

## 4 — Contrat API v1

**Erreurs** — format unique partout :
```json
{ "error": { "code": "NOT_FOUND", "message": "Deal introuvable" } }
```
Codes en `SCREAMING_SNAKE_CASE` anglais : `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`,
`VALIDATION_ERROR`, `RATE_LIMITED`.

**Pagination** — curseur, jamais offset (le tri par score/date change en continu, l'offset
décale ou duplique des résultats entre deux pages).
```
GET /api/v1/deals?cursor=xxx&limit=20  →  { "data": [...], "nextCursor": "yyy" | null }
```

**Endpoints — liste fermée** :

```
# Public, lecture (sans auth)
GET  /api/v1/deals                          liste (filtres: statut=publie par défaut, enseigne, ville, categorie, type, q)
                                             — `evenement=<slug>` (54e amendement) : liste d'une page événement,
                                             avec `filtre` (filtre de la page) et `cursor` seulement ; rend
                                             `data` (offres rattachées, 24 par page), `nextCursor` et
                                             `complement` (offres non rattachées jusqu'à 24 au total)
GET  /api/v1/deals/compte                   nombre de deals correspondant aux filtres (sans pagination)
                                             — ajouté le 27/07/2026, septième amendement conscient
GET  /api/v1/deals/:publicId                détail
GET  /api/v1/enseignes                      liste des enseignes
GET  /api/v1/deals/:publicId/commentaires   liste, pagination par curseur — ajouté en Phase 4 :
                                             lecture symétrique du POST ci-dessous, omission du
                                             contrat initial (aucun autre endpoint n'était prévu
                                             pour afficher les commentaires soumis)

# Authentifié (requireUser)
POST   /api/v1/deals                        soumission → statut=en_attente
POST   /api/v1/deals/:publicId/votes        body: { sens: "chaud"|"froid" } — upsert
DELETE /api/v1/deals/:publicId/votes        retirer son vote
GET    /api/v1/deals/mes-votes?ids=a,b,c    vote courant de l'appelant pour les deals demandés
                                             (50 max) — { votes: { [publicId]: "chaud"|"froid" } },
                                             absent = pas de vote — ajouté le 05/08/2026, seizième
                                             amendement conscient (voir §3, état voté persistant)
POST   /api/v1/deals/:publicId/commentaires
GET    /api/v1/me                           profil courant (pseudo, email, couleurAvatar, publicId, compteurs)
PATCH  /api/v1/me                           body: { pseudo?, couleurAvatar? }
DELETE /api/v1/me                           suppression de compte (anonymisation des commentaires,
                                             deals conservés avec submitter_id null, suppression du
                                             compte auth)

# Admin (requireAdmin)
GET    /api/v1/admin/deals                  file d'UN statut (paramètre requis), pagination par
                                             curseur — ajouté le 05/08/2026, neuvième amendement
                                             conscient (voir ci-dessous). `?supprime=true` bascule
                                             sur l'onglet Supprimés (dixième amendement, voir §3) —
                                             exclusif du paramètre statut, tri par date de
                                             suppression décroissante
GET    /api/v1/admin/deals/compte           compte par statut (neuvième amendement) + `supprimes`,
                                             compte des lignes supprimées (dixième amendement)
GET    /api/v1/admin/deals/compte-filtre    compte EXACT pour un (statut ou `?supprime=true`) +
                                             filtres donnés — lot filtres/tri du 12/08/2026,
                                             manquait de cette liste avant le 15/08/2026, corrigé
                                             au passage du vingtième amendement conscient (voir §3)
PATCH  /api/v1/admin/deals/:publicId        édition complète du deal + statut (voir §3, amendement du 19/07/2026)
DELETE /api/v1/admin/deals/:publicId        suppression DOUCE (pose `supprime_le`, jamais de DELETE
                                             SQL) — dixième amendement conscient, voir §3
POST   /api/v1/admin/deals/:publicId/restaurer
                                             efface `supprime_le` ; renvoie le deal dans son statut
                                             d'origine, jamais touché par la suppression — même
                                             amendement
POST   /api/v1/admin/deals/bulk             actions groupées, sélection manuelle (max 100)
POST   /api/v1/admin/deals/bulk-filtre?statut=...
                                             actions groupées PAR FILTRE, `verbe` limité à
                                             `verbesAutorises(statut)` — lot filtres/tri du
                                             12/08/2026, étendu aux cinq onglets de statut le
                                             15/08/2026 (vingtième amendement conscient, voir §3) ;
                                             manquait de cette liste avant ce jour, corrigé au passage
POST   /api/v1/admin/deals/restaurer-bulk   restauration groupée, sélection manuelle (max 100) —
                                             vingtième amendement conscient, voir §3
POST   /api/v1/admin/deals/restaurer-bulk-filtre
                                             restauration groupée PAR FILTRE (`?supprime=true` +
                                             mêmes filtres que `GET /admin/deals`) — même amendement
GET    /api/v1/admin/memoire-curation       décisions actives (rejete, non levées), plus récentes
                                             d'abord — onzième amendement conscient, voir §3
POST   /api/v1/admin/memoire-curation/:id/lever
                                             lève une décision (jamais un DELETE) — même amendement
POST   /api/v1/admin/deals/:publicId/image  upload manuel (multipart/form-data, jpeg/png/webp,
                                             5 Mo max) — troisième amendement conscient du
                                             19/07/2026 ; image-depuis-lien retirée, amendement 64
POST   /api/v1/admin/deals/:publicId/diffuser/telegram?mode=production|test
DELETE /api/v1/admin/deals/:publicId/diffuser/telegram
POST   /api/v1/admin/deals/:publicId/diffuser/discord?mode=production|test
DELETE /api/v1/admin/deals/:publicId/diffuser/discord
                                             diffusion communautaire, un canal par chemin —
                                             ajouté le 02/08/2026, huitième amendement conscient.
                                             `?mode=` REQUIS sur POST depuis le 08/08/2026,
                                             dix-septième amendement conscient (voir §3) : jamais de
                                             repli automatique vers la production
POST   /api/v1/admin/deals/diffuser-lot?canal=telegram|discord&mode=production|test
                                             crée un lot de diffusion en masse (`publicIds` transmis
                                             par le client — sélection manuelle sur l'onglet Publiés,
                                             jamais un filtre) et fige sa liste cible côté serveur —
                                             ajouté le 15/08/2026, dix-neuvième amendement conscient
GET    /api/v1/admin/deals/diffuser-lot/:lot
                                             état complet du lot (un par un) — même amendement
POST   /api/v1/admin/deals/diffuser-lot/:lot/suivant
                                             traite le prochain deal `en_attente` du lot et persiste
                                             le résultat ; `{ termine: true }` en fin de lot — même
                                             amendement
POST   /api/v1/admin/deals/diffuser-lot/:lot/relancer
                                             remet en file les deals `echoue` du lot (jamais `envoye`
                                             ni `deja_diffuse`) — même amendement
POST   /api/v1/admin/deals/:publicId/partage-whatsapp
                                             ne poste nulle part (aucune API WhatsApp gratuite et
                                             conforme n'existe, docs/IDEES.md) — génère le texte prêt
                                             à coller et journalise sa génération, jamais un état
                                             « diffusé » — ajouté le 15/08/2026, vingt-et-unième
                                             amendement conscient
GET    /api/v1/admin/export?vue=…           export CSV de la couche analytique (produits, evolution,
                                             baisses, fausses_promos, indicateurs, qualite, recherche),
                                             filtres de `analytique.rechercher_produits` ; en flux,
                                             plafond 100 000 lignes (au-delà : 400 explicite), tracé
                                             dans journal_audit — ajouté le 02/12/2026,
                                             trente-huitième amendement conscient (voir §3)
```

**Amendement du 15/08/2026 — diffusion en masse (dix-neuvième amendement conscient,
migration 0021).** La diffusion unitaire (huitième amendement) reste inchangée ; ce lot ajoute
un envoi PAR LOT, sur l'onglet Publiés, sélection manuelle de deals précis (jamais un filtre —
contrairement à `bulk-filtre`, diffuser reste un geste de curation ciblé, pas « tout ce qui
matche X »). `publicIds` figé côté serveur à la création du lot (`creerLot`,
`_lib/diffusionLots.ts`) : un rechargement de la liste affichée ensuite ne change jamais ce
qu'un lot déjà lancé traite.

- **Deux tables neuves** (`diffusion_lots`, `diffusion_lot_deals`, migration 0021), PAS une
  extension de `diffusions` : un lot est un événement d'INTENTION (« diffuser ces N deals, sur
  ce canal, dans ce mode »), distinct de la diffusion individuelle elle-même. La brique
  `diffuser()`/`annuler()` (`_lib/diffusion.ts`) reste l'unique chemin d'écriture réelle dans
  `diffusions` — le lot l'appelle deal par deal, ne duplique jamais ses gardes.
- **Pourquoi une table de progression et pas `journal_audit` comme le rejet en masse** : le
  rejet en masse est synchrone (une seule transaction, borné, terminé avant la réponse HTTP).
  Une diffusion en masse ne peut pas l'être — l'étalement demandé entre deux envois dépasserait
  le délai d'exécution d'une fonction serverless pour un lot de taille réaliste. Le rythme est
  donc tenu **côté client** (l'admin garde l'onglet ouvert, chaque appel à `/suivant` attend le
  délai configuré avant le suivant) ; l'état persiste en base, pas seulement en mémoire du
  navigateur — un rechargement de page ne perd rien et ne renvoie rien de déjà réussi.
- **Statuts explicites** (`en_attente`/`deja_diffuse`/`envoye`/`echoue`), pas un booléen —
  `deja_diffuse` posé à la création du lot, avant tout appel réseau, distingue « déjà diffusé
  en production avant même ce lot » (jamais retraité, jamais un appel réseau superflu) de
  `envoye` (diffusé PAR ce lot). Ne s'applique jamais en mode test.
- **Reprise sans renvoi** : `/suivant` choisit toujours le premier `en_attente` restant, quel
  que soit le nombre d'appels précédents réussis ou de rechargements de page survenus entre
  temps — un deal `envoye`/`deja_diffuse` n'est plus jamais retraité par ce lot.
- **Plancher de l'intervalle mesuré, pas supposé** : Telegram documente explicitement (FAQ
  officielle) au plus 1 message/seconde dans un même chat — notre cas exact, un seul canal
  cible par diffusion. C'est la contrainte la plus stricte des deux plateformes : 1000 ms est
  donc le plancher appliqué côté interface. Discord ne publie aucun chiffre officiel par
  webhook (seulement une limite globale de 50 req/s tous endpoints confondus) ; la pratique
  couramment observée (5 req/2 s par webhook) reste au-dessus de ce plancher. Défaut proposé à
  l'admin : 3 s, large des deux côtés, resserrable jusqu'au plancher sans changement de code.
- **429 détecté sur le texte de l'erreur** (`traiterEchec()` inclut déjà `HTTP {statut}` dans
  le message renvoyé par `diffuser()`) — pas une donnée structurée, aucune des deux plateformes
  n'exposant `Retry-After` jusqu'ici dans `DiffusionRefusError`. Un 429 arrête la boucle côté
  client plutôt que de marteler une plateforme qui vient de refuser pour cette raison ; le
  deal concerné reste `echoue`, relançable comme n'importe quel autre échec.
- **Mode test distinct, ne marque rien** (huitième/dix-septième amendements, inchangés) :
  `diffuser()` n'écrit jamais dans `diffusions` en mode test, donc `deja_diffuse` ne compte
  jamais un envoi de test — un lot de test peut être relancé indéfiniment sans jamais se
  bloquer sur lui-même.
- **Confirmation nommant le nombre de messages, le canal et le mode** avant tout envoi — le
  bouton de lancement porte lui-même ce texte, pas une case à cocher séparée (même principe
  que la confirmation de lot par filtre, neuvième amendement).

**Amendement du 15/08/2026 — « tout sélectionner », généralisé (vingtième amendement
conscient).** La sélection groupée (`bulk`/`bulk-filtre`, neuvième amendement du 12/08/2026)
n'existait que sur `auto_draft`/`en_attente`. Ce lot l'étend, à deux niveaux
distincts, partout où une action groupée a un sens :

- **Niveau 1 — les lignes CHARGÉES** (peut dépasser une page, via « Charger plus »). Une case
  « Tout sélectionner (visible) — N » bascule (jamais une union) : coche tout ce qui est chargé,
  ou décoche tout. Reste une sélection MANUELLE, envoyée par liste de `public_id` (`POST
  /admin/deals/bulk`, plafond 100 déjà en vigueur) — le périmètre est exactement ce que
  l'admin a sous les yeux, jamais plus.
- **Niveau 2 — TOUT le résultat filtré**, explicite dans son libellé, nombre EXACT issu de `GET
  /admin/deals/compte-filtre`, jamais déduit d'une liste chargée. Mécanisme filtre + verbe
  (`POST /admin/deals/bulk-filtre`), jamais une liste d'identifiants — c'est précisément parce
  que `bulk` (niveau 1) est plafonné à 100 que ce niveau ne peut pas être une liste : au-delà de
  100 deals filtrés, il faudrait fragmenter l'appel, exactement ce que `bulk-filtre` (plafond
  2000, neuvième amendement) évite en résolvant les id côté serveur.
- **`verbesAutorises(statut)`** (`_lib/adminDealsActions.ts`) — SOURCE UNIQUE, partagée entre les
  boutons affichés (client) et la validation serveur (`bulk-filtre`) : une action sans objet pour
  l'onglet visé (« expirer » un `rejete`) est un `VALIDATION_ERROR`, jamais acceptée. Étendue aux
  cinq onglets de statut : `auto_draft`/`en_attente` → publier/rejeter (inchangé) ; `publie` →
  expirer/retirer ; `rejete` → republier/remettre en attente ; `expire` → republier.
- **Onglet Supprimés — inclus, avec sa propre paire d'endpoints** (`restaurer-bulk`,
  `restaurer-bulk-filtre`) : un seul verbe possible (restaurer), pas de motif. `GET
  /admin/deals/compte-filtre` étendu au mode `?supprime=true` (même bascule exclusive que `GET
  /admin/deals`) pour lui donner un compte exact. La restauration groupée par filtre réutilise
  `conditionsFiltresAdmin` avec `d.supprime_le is not null` au lieu de `d.statut = $1` — même
  source, prédicat différent.
- **Onglet Lots récents — EXCLU, délibérément.** Ce n'est pas un statut de deal ni une liste de
  deals : chaque ligne y est déjà elle-même un lot d'action groupée passé. Sélectionner puis
  annuler plusieurs lots à la fois multiplierait le rayon d'effet de façon imprévisible (des
  lots différents peuvent toucher des deals qui se chevauchent, porter des motifs différents,
  ou avoir déjà été partiellement défaits) — pas un verbe cohérent à appliquer en masse. Annuler
  reste un geste par lot, un par un.
- **Seuil de confirmation (>20) réservé au niveau 2** — le niveau 1 reste un geste direct dès la
  sélection cochée, comme avant ce lot : borné par ce qui est visible et déjà plafonné à 100 par
  `bulk`, il ne porte pas le même risque qu'une action sur un total invisible.
- **Actions groupées par restauration tracées sous `bulk_restaurer_deal`** (`journal_audit`),
  distinct de `restaurer_deal` (individuel) — nom absent de la liste probante de
  `deals_protection` (migration 0015) : bascule automatiquement en repli protecteur, aucune
  migration nécessaire pour ce lot.
- **Limite assumée, pas construite ici** : un lot de restauration groupée n'apparaît pas dans
  « Lots récents » (qui ne lit que `bulk_update_statut`, une transition de STATUT — restaurer
  n'en touche aucun). Défaire une restauration groupée reste, pour l'instant, un geste par ligne
  (re-supprimer).

**Révision du 15/08/2026 (même amendement) — deux frictions corrigées, un léger changement de
forme sur `restaurer-bulk`/`restaurer-bulk-filtre`.**

- **Filtre appliqué AU CHANGEMENT, comme le tri** — le bouton « Appliquer les filtres » est
  retiré ; seuls les quatre champs numériques (remise/prix min/max) restent débounced (400 ms),
  parce que ce sont les seuls où chaque frappe déclenche `onChange`. Un menu ou une date complète
  ne déclenche qu'un `onChange` par choix, aucun débounce n'y est nécessaire.
- **Plus de reload brutal** — `deals` n'est plus jamais remis à `null` après le premier
  chargement : la liste déjà affichée reste visible (légèrement atténuée) pendant qu'une nouvelle
  page charge, au lieu de disparaître derrière « Chargement… » à chaque changement de
  filtre/onglet/tri. Un compteur de requête (`requeteListeRef`) ignore toute réponse qui n'est
  plus la plus récente — nécessaire dès qu'un filtre peut partir sans confirmation explicite.
- **`bulk-filtre` et `restaurer-bulk-filtre` retirent désormais les lignes touchées EN LOCAL**
  (comme `bulk` depuis #141), au lieu d'un `rafraichir()` complet qui ramenait en page 1 et
  perdait « Charger plus ». Une ligne touchée mais jamais chargée à l'écran n'a simplement rien à
  retirer visuellement, mais les compteurs (`comptes`, `compteFiltre`) se mettent à jour sur le
  nombre RÉEL de lignes touchées (`touched`), jamais sur ce qui était visible.
- **`restaures` change de forme** (`restaurer-bulk`, `restaurer-bulk-filtre`) :
  `LigneRestauree[]` (`{ publicId, statutOrigine }`), plus une simple `string[]`. Nécessaire
  seulement pour `restaurer-bulk-filtre` — contrairement à `bulk-filtre` (un seul verbe pour tout
  l'appel, `retirerDesListe` s'en sort sans donnée supplémentaire), la restauration renvoie
  chaque ligne à son statut D'ORIGINE, qui varie ligne à ligne et que le client ne peut pas
  deviner pour une ligne jamais chargée.

**Amendement du 15/08/2026 — partage WhatsApp manuel (vingt-et-unième amendement conscient).**
Suite de l'étude fermée (`docs/IDEES.md` § « WhatsApp / Facebook / Instagram gratuits ») :
aucune API gratuite et conforme n'existe pour publier sur WhatsApp. `POST
/api/v1/admin/deals/:publicId/partage-whatsapp` (requireAdmin, deal `publie` requis — même garde
que la diffusion automatisée) ne poste nulle part : il construit le texte prêt à coller
(`buildLegendeWhatsapp`, syntaxe légère WhatsApp — `*gras*`/`~barré~`, aucun HTML, aucun lien
markdown) et journalise sa génération.

- **Aperçu du lien vérifié en production avant construction**, pas supposé : `curl` sur une
  fiche deal publiée réelle confirme `og:title`, `og:description` et `og:image` (photo réelle du
  deal, `480×480`, `image/jpeg`, `200 OK`) déjà corrects — deux incidents antérieurs (20/07 image
  manquante, 21/07 troncature de la query string par le crawler Meta) avaient déjà réglé
  exactement ce que WhatsApp affiche en aperçu. Aucun changement OG nécessaire pour ce lot.
- **`whatsapp_message_genere` (`journal_audit`), jamais `diffuser_whatsapp`** — nommé
  distinctement pour ne jamais laisser croire qu'un envoi a été confirmé : le collage manuel
  n'est pas vérifiable depuis ce dépôt. N'écrit jamais dans `diffusions`, ne lit jamais
  `deja_diffuse` : aucune interférence avec Telegram/Discord, générer un message WhatsApp ne
  bloque ni ne simule une diffusion sur ces deux canaux. Nom absent de la liste probante de
  `deals_protection` (migration 0015) — repli protecteur automatique, aucune migration requise.
- **Placement** : bouton « Partager WhatsApp » sur la ligne du deal dans la file admin, onglet
  Publiés — même emplacement et même garde (`statut === "publie"`) que les boutons de diffusion
  Telegram/Discord déjà existants. Pas de page « fiche deal » admin dédiée dans ce dépôt (l'admin
  est une file unique) : la ligne EST la fiche.
- **Sélection multiple écartée pour ce lot**, consciemment — voir `docs/IDEES.md` pour la piste
  « récap » (un seul bloc de texte concaténant plusieurs deals) et son déclencheur de réexamen.

**Amendement du 05/08/2026 — la file admin filtre en base, pas côté client (neuvième
amendement conscient de la liste fermée).** `GET /api/v1/admin/deals` chargeait tous
statuts confondus (`LIMIT 1000` global, tri `auto_draft` d'abord puis `score desc,
public_id desc`) ; chaque onglet du back-office filtrait et triait ensuite ce même tableau
côté client. Fait générateur : une soumission `en_attente` restait invisible dans le
back-office bien qu'existant en base avec le bon statut — la table comptait 1592 lignes,
938 à égalité de score `0` parmi les non-`auto_draft`, départagées par `public_id`
(arbitraire, pas `created_at`) ; la soumission tombait hors des 354 places restantes après
les 646 `auto_draft`, silencieusement (docs/INCIDENTS.md, 04/08/2026).

- `statut` devient un paramètre **requis** de `GET /api/v1/admin/deals` : un onglet
  interroge son statut, jamais l'ensemble. Pagination par curseur (`_lib/adminDealsCursor.ts`),
  même mécanique que le feed public — jamais d'offset, jamais de `LIMIT` global.
- Tri par statut (`triPourStatut`, `_lib/deals.ts`) : `en_attente` trie par `created_at`
  croissant (plus ancien d'abord — une file d'attente se traite dans l'ordre d'arrivée, pas
  par classement) ; les autres onglets conservent le tri par remise décroissante déjà en
  vigueur.
- `GET /api/v1/admin/deals/compte` — nouvel endpoint, un `count(*)` par statut, toujours les
  cinq clés présentes. Les compteurs par onglet du back-office en dépendent désormais,
  jamais de la longueur d'une liste paginée : un onglet qui n'a chargé que sa première page
  ne peut pas se compter lui-même sans mentir sur ce qu'il n'a pas encore chargé — c'est le
  même motif de repli silencieux que `docs/INCIDENTS.md` consigne déjà trois fois ailleurs.
- L'avertissement de troncature (« la limite serveur a tronqué le résultat ») est retiré du
  back-office : sans `LIMIT` global, il n'a plus d'objet, et un avertissement permanent
  qu'on apprend à ignorer est pire qu'aucun avertissement.
- **`enseigne`/`categorie`/`remiseMin`/`remiseMax`/`prixMin`/`prixMax`/`dateMin`/`dateMax`**
  (lot filtres/tri du 12/08/2026) puis **`source`** (15/08/2026, `_lib/adminDealsFilters.ts`,
  `lib/sourcesAdmin.ts`) s'ajoutent en paramètres de requête optionnels, combinables en AND
  avec `statut` — même endpoint, pas un nouvel amendement numéroté : ce sont des filtres sur
  un endpoint déjà dans la liste fermée, pas un nouvel endpoint ni un nouveau champ exposé
  sur `Deal`. `source` est **dérivé du domaine de `deals.lien`**, jamais une colonne
  supplémentaire : carrefour.ma et bringo.ma partagent délibérément la même `enseigne`
  ("Carrefour", pour que le dédoublonnage titre+enseigne+prix s'applique entre les deux
  sources — docs/SPIKE-SOURCES.md §12) et restaient jusqu'ici indistinguables dans la file
  admin. `GET /api/v1/admin/deals/compte-filtre` et `POST /api/v1/admin/deals/bulk-filtre`
  (mêmes filtres, `conditionsFiltresAdmin()` — source unique) manquaient déjà de cette
  liste fermée avant ce jour ; non corrigé ici, hors périmètre de ce lot.

**Révision du 02/08/2026 (même journée) — le canal passe DANS le chemin.** La première
rédaction exposait `/diffuser` sans canal, Telegram étant le seul. Dès le second canal
(Discord), un chemin implicite serait devenu un piège : rien n'y aurait dit *où* part le
message, et le jour d'un troisième canal il aurait fallu inventer un paramètre. Les deux
canaux se diffusent et s'annulent **indépendamment** — l'anti-double-envoi est lui-même par
canal (`unique (deal_id, canal)`), donc diffuser sur Discord un deal déjà sur Telegram est
légitime, et l'inverse aussi.

- **Gardes, ordre des opérations et traduction des échecs sont écrits UNE fois**
  (`_lib/diffusion.ts`), les routes ne font que nommer leur canal. Deux copies de cette
  logique auraient dérivé — même raison que la validation zod partagée du pipeline.
- **Discord passe par un webhook entrant appelé avec `?wait=true`.** Ce n'est pas un
  réglage de confort : sans lui Discord répond `204` sans corps, on n'apprend jamais
  l'identifiant du message, et la diffusion devient **indélébile** — exactement le défaut
  corrigé côté Telegram le même jour.
- **`diffusions.telegram_message_id` devient `external_message_id` (`text`)**, migration
  0012. En `text` parce que les identifiants Discord sont des snowflakes 64 bits transportés
  en chaîne : les faire transiter par un `Number` JavaScript les arrondirait, et un
  identifiant arrondi ne supprime pas le bon message.

**Amendement du 02/08/2026 — diffusion communautaire (huitième amendement conscient, lot Telegram)** :
`POST /api/v1/admin/deals/:publicId/diffuser` publie un deal **déjà `publie`** sur le canal Telegram
(architecture arrêtée dans `docs/IDEES.md` § « Diffusion communautaire »). Endpoint admin, **un deal
à la fois** : aucune diffusion groupée n'est exposée, volontairement — en v1 la sélection est un
geste de curation, pas un traitement de lot.

- **Ordre non négociable** : gardes → envoi Telegram → écriture en base. La ligne `diffusions`
  (migration 0011) n'est écrite **qu'après un envoi réellement abouti**. L'inverse laisserait la
  trace d'une diffusion qui n'a pas eu lieu, et l'anti-double-envoi bloquerait alors le vrai envoi.
- **Un échec Telegram remonte tel quel** (statut HTTP + description de l'API), jamais un succès de
  politesse — même doctrine que le fallback silencieux, `docs/INCIDENTS.md`.
- **Anti-double-publication en base**, pas seulement en applicatif : `unique (deal_id, canal)`. La
  vérification applicative donne un message clair ; c'est la contrainte qui tient sous double clic.
- **`utm_source=telegram&utm_medium=social&utm_campaign=diffusion`** sur le lien diffusé —
  convention fixée dans `IDEES.md`, appliquée à l'identique. Constat au passage : aucun autre lien
  du site ne porte d'UTM (le bouton Partager partage l'URL nue), il n'y avait donc aucune
  convention de code à reprendre.
- **Nouveau code d'erreur `CONFLICT` (409)** dans la liste du §4 ci-dessus : l'état de la ressource
  interdit l'action alors que la requête est valide et les droits bons — diffuser un deal non
  publié, ou déjà diffusé. `VALIDATION_ERROR` aurait envoyé le curateur corriger un corps de
  requête sans faute ; `FORBIDDEN` lui aurait fait douter de ses droits.
- ~~**Destination pilotée par présence de variable** : `TELEGRAM_CHAT_ID_TEST`, si elle est
  définie, prime sur `TELEGRAM_CHAT_ID`~~ — **remplacé le 08/08/2026, dix-septième amendement
  conscient, voir ci-dessous** : cette préférence ambiante s'est révélée être exactement le risque
  qu'elle prétendait éviter (une variable de test absente faisait silencieusement retomber
  l'envoi sur le canal public). La réponse renvoie toujours `canalTest` pour que l'admin sache
  lequel des deux vient de se produire.

**Amendement du 08/08/2026 — mode de diffusion explicite, fail-closed (dix-septième amendement
conscient).** Fait générateur : `TELEGRAM_CHAT_ID_TEST`/`DISCORD_WEBHOOK_URL_TEST` absentes en
production au 02/08/2026 (vérifié) — chaque diffusion serait alors partie en silence vers le canal
PUBLIC, sans qu'aucun message ni aucune erreur ne le signale. Même motif que Turnstile, le backup et
les commentaires (`docs/INCIDENTS.md`) : **un repli qui ne se voit pas n'est pas un filet, c'est un
risque déguisé en garde-fou.**

- **`POST .../diffuser/telegram` et `.../discord` exigent désormais `?mode=production|test`** — ni
  optionnel, ni de valeur par défaut. Sans ce paramètre, ou avec une valeur hors de cette liste :
  `VALIDATION_ERROR` (400), aucun envoi.
- **`mode=test` avec la variable `_TEST` correspondante absente : refus explicite** —
  `VALIDATION_ERROR` (400), message nommant la variable manquante, **aucun envoi, sur aucun
  canal**. Il n'existe plus de chemin qui fasse atterrir un envoi « test » sur le canal de
  production.
- **`mode=production` lit TOUJOURS `TELEGRAM_CHAT_ID`/`DISCORD_WEBHOOK_URL` directement**, que la
  variable `_TEST` existe ou non — plus aucune lecture ambiante de `_TEST` sur ce chemin.
- **`DELETE` (annulation) reste volontairement inchangé dans son contrat** (aucun paramètre) et cible
  toujours la destination de **production** — annuler un envoi de test n'est pas exposé par cette
  route admin, comme lors de la session de vérification manuelle du 02/08/2026 (annulé par appel
  direct de l'API). Limite assumée, pas un oubli : documentée ici pour ne pas être redécouverte.
- **Aucun nouveau code d'erreur** : `VALIDATION_ERROR` (400) couvre les deux refus ci-dessus — la
  requête elle-même est en cause (mode manquant/invalide, ou mode demandé non configuré), jamais
  l'état de la ressource (`CONFLICT` reste réservé à « deal non publié »/« déjà diffusé »).

**Notes** :
- **Amendement du 27/07/2026 — compte de résultats (septième amendement conscient, lot 7)** :
  `GET /api/v1/deals/compte` renvoie, pour un jeu de filtres donné, le nombre de deals que
  `GET /api/v1/deals` renverra. Endpoint séparé et non champ ajouté à la liste : la feuille de
  filtres annonce ce nombre pendant que l'utilisateur compose sa sélection, avant de l'appliquer —
  le coller à la liste imposerait de télécharger une page de deals à chaque option cochée.
  - **Révision du 28/07/2026** : l'endpoint s'appelait `/deals/facettes` et renvoyait AUSSI un
    compte par catégorie et par ville, qui alimentait des compteurs affichés option par option puis
    le grisé des options sans deal. Les deux ont été retirés — les compteurs faute de valeur
    d'usage constatée, le grisé parce que sept catégories pâles sur douze, sans un chiffre pour les
    expliquer, donnaient une colonne à moitié morte. L'agrégation croisée est partie avec eux : il
    ne restait qu'un `count(*)`, et une agrégation par dimension entretenue pour un seul scalaire
    n'aurait plus rien justifié. C'est l'ÉTAT VIDE du feed qui prend le relais — il nomme ce qui a
    été filtré et propose d'élargir, ce qu'une option grisée ne disait pas.
  - **Prédicats partagés, jamais réécrits** (`apps/web/src/app/api/v1/_lib/dealsFilters.ts`) : les
    deux endpoints construisent leur `WHERE` avec les mêmes fonctions. C'est la seule garantie
    tenable que « le total annonce ce que le filtre renverra » — un second `WHERE` écrit à côté
    dériverait un jour, et cette dérive ne lève aucune erreur.
  - **`ville` change de sens** : filtrer sur une ville renvoie les deals de cette ville **plus** les
    deals `National` **plus** les deals disponibles en ligne. Motif : un deal en ligne est achetable
    depuis n'importe quelle ville ; l'égalité stricte d'avant retirait de la vue des offres
    réellement disponibles, sans le dire. Corollaire : quand `type=en_ligne`, `ville` est ignorée
    (normalisée à l'entrée) — l'interface désactive le sélecteur avec sa raison plutôt que de le
    laisser sans effet.
  - **`type` se lit en DISPONIBILITÉ, pas en égalité** : `physique` → `{physique, les_deux}`,
    `en_ligne` → `{en_ligne, les_deux}`. Un deal `les_deux` appartient aux deux ensembles ; l'égalité
    stricte le faisait disparaître des deux filtres à la fois. Aucune ligne `les_deux` en base à ce
    jour : comportement observable inchangé, mais il cesse d'être faux quand le pipeline en produira.
  - **`q` devient un filtre SERVEUR** (titre + enseigne, `ilike`, jokers échappés). Avant ce lot la
    recherche ne filtrait que les deals déjà téléchargés côté client : au-delà de la première page,
    elle ne trouvait rien, et aucun compteur n'aurait pu s'accorder avec elle.
  - **Le curseur embarque la signature des filtres** qui l'ont produit, et le serveur refuse
    (`VALIDATION_ERROR`) tout curseur présenté avec d'autres filtres. Un curseur est une position
    dans un jeu de résultats donné : rejoué ailleurs, il saute ou duplique des lignes en silence.
    La règle « tout changement de filtre réinitialise la pagination » ne dépend plus de la
    discipline du client. Les curseurs émis avant ce lot ne sont plus décodables — sans effet en
    pratique, ils ne vivent que le temps d'une session de défilement.
- Amendement du 16/07/2026 — espace membre : exercice des droits d'accès/rectification/effacement
  (loi 09-08). Premier amendement conscient de la liste fermée.
- Amendement du 18/07/2026 — consentement WhatsApp public (deuxième amendement conscient, voir §3) :
  `whatsapp_contact` apparaît publiquement (`GET /api/v1/deals`, `GET /api/v1/deals/:publicId`) **si
  et seulement si** le soumetteur a explicitement consenti à sa publication (`whatsapp_public =
  true`). Sans consentement, la règle d'origine s'applique inchangée : admin uniquement (`GET`/`PATCH
  /api/v1/admin/deals`). Absent du payload public quand non consenti — jamais `null`, l'exposition
  conditionnelle ne doit pas se détecter en creux par la présence d'une clé à valeur nulle.
- Le pipeline (`apps/pipeline`, `.mjs`) écrit **directement en base**, hors `/api/v1` — exception
  documentée (script d'infra dans un environnement de confiance), pas une entorse au principe
  « toutes les écritures utilisateur passent par l'API ».
- Amendement du 20/07/2026 — cron quotidien (Phase 7B, quatrième amendement conscient) :
  `POST /api/revalidate` (`apps/web/src/app/api/revalidate/route.ts`), **volontairement hors
  `/api/v1`** — même statut d'exception que le pipeline ci-dessus : infrastructure (déclenchée
  uniquement par `.github/workflows/pipeline-quotidien.yml` après la chaîne scraping/insertion),
  jamais consommée par le client web/mobile, jamais soumise à la garantie de stabilité de la
  liste fermée. Protégée par un jeton comparé en temps constant (hash SHA-256 des deux valeurs
  puis `timingSafeEqual`, jamais un `===`), lu depuis `REVALIDATE_TOKEN` (variable d'environnement
  Vercel **et** secret GitHub — jamais commitée, jamais journalisée). Revalide le feed, chaque
  page enseigne et le sitemap. Le pipeline gagne aussi un script `expirer-auto-draft`
  (`apps/pipeline/expiration.mjs`) : tout deal `auto_draft` de plus de 14 jours passe `expire`
  (CONTRAT-V1 §1, jamais de suppression) — première étape de chaque run quotidien, avant le
  scraping.
- Amendement du 19/07/2026 — édition curateur complète + récupération d'image (troisième
  amendement conscient, voir §3) : `PATCH /api/v1/admin/deals/:publicId` couvre désormais tout
  le domaine métier du deal, pas seulement le statut. `POST /api/v1/admin/deals/:publicId/image-depuis-lien`
  ajouté au même amendement, **retiré par l'amendement 64** (la description qui suit est historique) : le serveur fetch la page du `lien` existant du deal (jamais fourni
  par l'appelant, toujours relu depuis la base), en extrait une image (og:image, repli
  twitter:image, repli `<link rel="image_src">`), la traite (sharp, resize ≤1200px, WebP q80) et
  écrit `image_key` — même convention de clé (`deals/{public_id}.webp`) et même bucket
  (`deals-images`) que le pipeline. Fonctionne sur un deal `publie` comme `en_attente` (aucun
  filtre de statut) — cas de rattrapage d'un deal déjà publié sans photo.
  - **Garde SSRF stricte** (retirée avec cette route, amendement 64) : ce endpoint fait fetcher au
    serveur une URL dérivée d'un `lien` potentiellement soumis par un utilisateur non admin lors
    de la soumission d'origine — avant CHAQUE requête réseau (la page ET l'image, y compris
    chaque hop de redirection revalidé), seuls `http`/`https` sont autorisés et l'hôte résolu est
    rejeté s'il pointe vers une IP privée/loopback/link-local/de métadonnées (RFC1918, `127.0.0.0/8`,
    `169.254.0.0/16`, `::1`, `fc00::/7`). Redirections plafonnées à 3 hops. Timeouts et plafonds de
    taille (5 Mo HTML, 10 Mo image) appliqués en streaming, pas sur la seule foi d'un
    `Content-Length` déclaré.
  - **Limite de cache edge acceptée** : la route proxy `/img/deals/[publicId]` sert avec
    `s-maxage=2592000` (30 jours, §6). Un remplacement d'image via ce endpoint peut donc mettre
    jusqu'à 30 jours à apparaître publiquement si une version précédente était déjà en cache edge
    — pas de purge active. Non problématique pour le cas initial (deal sans image, aucun cache
    préexistant à purger) ; limite acceptée pour le cas replacement, pas un objectif de cet
    amendement.
  - **Extension upload manuel** (même amendement, voir §3) : `POST /api/v1/admin/deals/:publicId/image`
    couvre le cas où la source bloque `image-depuis-lien` (Jumia et similaires — 403 constaté
    aux IP datacenter, y compris depuis Vercel en prod). Multipart, fichier identifié par ses
    premiers octets (jamais le Content-Type déclaré), 5 Mo max, seul le WebP ré-encodé par sharp
    est stocké — jamais le fichier original reçu. Traitement + stockage factorisés dans
    `_lib/dealImage.ts`. Seule voie d'ajout par l'administration depuis l'amendement 64.
- Rate limiting (Phase 3) ciblé sur les écritures non-admin (`POST votes/commentaires/deals`) et sur la recherche dans les offres expirées.
- Vote et commentaire modélisés comme **sous-ressources** de deal (pas de ressources de premier
  niveau `/votes`, `/commentaires`) — un vote n'existe jamais sans son deal.
- **Routes d'ingestion** (amendement 57), toutes sous `/api/v1/ingestion`, réservées à la collecte (jeton,
  horodatage, nonce et signature), fermées (404) tant que `INGESTION_ACTIVE` ne vaut pas « on », absentes du
  fichier OpenAPI public :
  - `POST /runs` ouvre un run ; `GET /runs/jour` : données du verrou quotidien ; `GET /runs/{run}/bilan`.
  - `POST /runs/{run}/depots` : dépôt d'une source entière (202) ; `GET /depots/{id}` : état, bilan, effets attendus.
  - `POST /runs/{run}/echecs` : source injoignable ou sans rien de retenu.
  - `PUT /deals/{publicId}/image` et `PUT /deals/{publicId}/description`, pour un deal attendu par un dépôt du run.
  - `POST /runs/{run}/etapes/{expirer-publies | publier-auto | expirer-auto-draft}`.
  - `GET /verifications` et `POST /verifications` : candidats, puis décisions de la vérification des disparus.
  - `GET /sources-retirees/{source}` et `PUT /sources-retirees/{source}` ; `GET /series` ; `GET /autres`.

## 5 — Interface du module auth

```ts
type AuthUser = {
  id: string;        // uuid interne — ne sort JAMAIS d'une réponse API
  publicId: string;  // seul identifiant exposé
  pseudo: string;
  isAdmin: boolean;
};

getCurrentUser(request: Request): Promise<AuthUser | null>
requireUser(request: Request): Promise<AuthUser>   // throw AuthError('UNAUTHENTICATED')
requireAdmin(request: Request): Promise<AuthUser>  // throw AuthError('FORBIDDEN')
```

- Reconnaît **cookie de session** (web) **et** header **`Authorization: Bearer`** (mobile) dès
  Phase 2 — évite un retrofit de chaque endpoint le jour de l'app mobile.
- Rien d'autre ne sort du module (pas de `hasVoted()`, pas de profil étendu — ça, c'est de la
  donnée métier normale via l'API).
- Appelé uniquement depuis `/api/v1`, jamais directement par un composant web ou le pipeline.

### Doctrine d'accès admin

- Pas de sous-domaine, pas d'URL secrète : `/admin` est public en tant qu'URL,
  la sécurité vient de l'authentification, jamais de l'obscurité.
- Le layout `apps/web` `/admin/*` appelle `requireAdmin()` côté serveur avant
  tout rendu. Non connecté → redirect `/connexion?next=/admin`. Connecté
  non-admin → **404** (pas 403 : ne pas confirmer l'existence de la surface).
- Aucun composant, lien ou fragment HTML admin n'est envoyé à un non-admin.
  Le lien admin dans la nav est rendu conditionnellement **côté serveur**
  (jamais un `if` dans du JS client, contrairement au bouton admin v1).
- Chaque route `/api/v1/admin/*` revérifie `requireAdmin()` indépendamment —
  l'UI n'est jamais la barrière.
- `/admin/*` : noindex + Disallow robots.txt (déjà acté §2).
- La garde vit dans le layout **ET** dans chaque page `/admin/*` qui rend du
  contenu : layouts et pages rendent en parallèle (App Router), une garde de
  layout seule n'empêche pas l'émission du payload RSC de la page.
- Les métadonnées statiques (`export const metadata`) sont résolues par
  Next.js hors du rendu de la page, donc hors de portée de toute garde posée
  dans le corps du composant — toute page `/admin/*` utilise
  `generateMetadata()` (fonction) avec la garde en tête, jamais un objet
  `metadata` statique.

## 6 — Schéma d'URL des images

`fidwastafid.com/img/deals/[public_id]` — proxifié et caché par Cloudflare, backend interchangeable.
En base, `deals.image_key` stocke un chemin/clé interne, jamais une URL Supabase Storage directe.
Cohérent avec la règle : jamais d'`id` séquentiel exposé, y compris dans une URL d'image.

Nuance factuelle (15/07/2026) : en phase Vercel (Cloudflare en DNS-only, pas en proxy orange
cloud), le cache edge de la route `/img/deals/[public_id]` est assuré par le CDN Vercel via
`s-maxage`, pas par Cloudflare. Le cache Cloudflare devient effectif à la bascule VPS (Phase 9),
quand le domaine repasse en proxifié. L'esprit du contrat (cache edge, backend interchangeable)
est inchangé — seul l'opérateur de cache diffère selon la phase d'hébergement.

**Amendement du 15/08/2026 — variante og:image versionnée dans le chemin.**
`fidwastafid.com/img/deals/[public_id]/[version]/og.jpg` (JPEG, aperçus sociaux uniquement —
`[public_id]` seul reste le WebP servi au navigateur, inchangé). `[version]` = epoch de
`deals.updated_at`, JAMAIS une query string (incident du 21/07/2026 : le crawler Meta tronque les
paramètres de requête) — dans le CHEMIN, il survit à tout crawler. Contenu toujours lu depuis
l'état actuel de la base, jamais depuis `[version]` : une URL déjà émise devient orpheline après
un remplacement d'image, jamais servie comme si elle était encore la bonne. Permet un cache d'un
an, immuable (`Cache-Control: public, max-age=31536000, immutable`) — sûr uniquement parce que
l'URL change quand le contenu change. Fait générateur : cette variante n'est presque jamais
visitée par un humain (seul un crawler de partage la demande), son cache restait donc quasi
toujours froid — Storage + redimensionnement sharp recalculés au moment précis où un partage
WhatsApp a lieu.

## 7 — Conventions base de données

- Nommage tables/colonnes en français (continuité de l'existant).
- Migrations SQL versionnées dans le repo — plus jamais de SQL manuel en prod.
- Nouvelles valeurs d'enum en français ; `auto_draft` excepté (historique, voir section 3).
- La CI vérifie en lecture seule la cohérence bidirectionnelle entre
  `packages/db/migrations/` et `schema_migrations` de la prod. Un écart =
  CI rouge. **La CI ne modifie jamais la prod** — cette phrase-là ne bouge pas.

**Amendement du 2026-07-27 — qui exécute les migrations en production.**

La rédaction précédente disait « geste humain via le runner ». En pratique
Kamel n'exécutait rien lui-même : la migration attendait, la CI restait
rouge, et le décalage entre le repo et la prod durait. Un garde-fou qu'on
contourne par lassitude n'en est pas un.

- **L'exécuteur est Claude Code**, depuis la machine locale, via
  `pnpm --filter @fidwastafid/db migrate` sur le **port 5432** (Session
  pooler — voir la règle des deux ports dans `docs/RUNBOOK-securite.md` ;
  6543 est réservé à l'app serverless).
- **Sur confirmation explicite et par opération.** Une confirmation vaut
  pour la migration nommée, et pour elle seule : elle ne se reporte ni sur
  la suivante, ni sur un rejeu. Aucune migration n'est appliquée en prod
  « au passage », dans le flux d'un autre lot.
- **La confirmation vaut geste.** C'est le point de l'amendement : la
  décision reste humaine, l'exécution ne l'est plus. Ce qui est protégé,
  c'est l'intention, pas le clavier.
- **Le connecteur Supabase reste en lecture seule.** Il sert à vérifier
  après coup, par un chemin différent de celui qui a écrit — une
  vérification qui emprunte la même connexion que l'écriture ne vérifie
  rien. Il n'applique jamais de migration, même s'il en a la capacité.
- Ordre imposé : **migration d'abord, fusion ensuite**, quand la migration
  est rétrocompatible (ajout de colonne avec défaut, que le code courant
  ignore). L'inverse déploie du code qui lit une colonne inexistante.

**Amendement du 15/08/2026 — le prix d'appliquer avant de fusionner, et l'ordre par
défaut.** Fait générateur : les migrations 0021 (diffusion en masse) et 0022
(`memoire_curation`, RLS) ont toutes deux été appliquées en production pendant que leur
PR respective était encore ouverte — nécessaire pour que la préversion Vercel de cette
PR fonctionne (elle pointe sur la **même** base de production, faute d'environnement de
recette, `docs/IDEES.md` § « Staging Supabase »). Effet observé : `migrations-check`
est passé rouge sur une **autre** PR ouverte, non liée, partie de `main` avant la
fusion — la base de production porte alors une entrée `schema_migrations` qu'aucune
branche partie de `main` ne peut encore avoir dans `packages/db/migrations/`. Corrigé en
rebasant cette autre branche sur `main` une fois la première PR fusionnée.

- **Ce n'est pas un bug de `migrations-check` : c'est exactement ce qu'il est censé
  détecter** — un écart entre le repo et la prod. Le geste (appliquer avant de fusionner)
  crée cet écart consciemment, pour une fenêtre de temps bornée à « jusqu'à la fusion de
  cette PR ».
- **Ordre par défaut, dorénavant explicite : fusionner la PR, PUIS appliquer la
  migration.** Aucun autre écart possible entre branches tant qu'aucune autre PR n'est
  ouverte en parallèle sur `packages/db/migrations/`.
- **Exception consciente, par opération** (même discipline que la confirmation
  ci-dessus) : appliquer avant fusion reste légitime quand la PR a besoin d'une
  préversion vérifiable de bout en bout AVANT la revue de Kamel — c'est-à-dire dans ce
  dépôt, systématiquement, tant qu'aucun environnement de recette séparé n'existe. Dans
  ce cas, un `migrations-check` rouge sur une PR SŒUR non liée, ouverte au même moment,
  est un effet de bord attendu, pas une régression à corriger autrement qu'en fusionnant
  puis en rebasant.

## 8 — Design tokens (déjà tranchés, non-négociables)

**Amendement du 2026-07-24 — abandon de la palette rouge/or/crème pour la direction « Tadelakt ».**
Motif : la triade rouge + or saturés lisait « marketplace bas de gamme », l'or à plat n'existe pas en
digital, et le rouge de marque entrait en collision avec le rouge « promotion » — rendant impossible
toute signalisation d'urgence réelle. La couleur passe désormais au service de la photo produit (feed
scrapé, non maîtrisé) : l'UI est un cadre plâtre + encre à ~90 %, jamais un concurrent chromatique.

### Direction Tadelakt — trois principes

1. **Faible charge chromatique** — la page est plâtre + encre à ~90 %. La couleur vient des photos
   produits, que nous ne contrôlons pas. L'UI est un cadre, pas un concurrent.
2. **Trois rôles chromatiques, un métier chacun, aucun recouvrement** — `accent` (argan) = interactif
   et marque ; `hot` (braise) = température chaude et rien d'autre ; `cold` (glacé) = température
   froide et rien d'autre.
3. **L'affordance vient du contraste, du contour et de l'état**, pas de la saturation. Le prix n'est
   plus coloré : sa taille le hiérarchise.

### Palette (source de vérité — noms sémantiques, jamais des noms de couleur)

| Token | Hex | Usage |
|---|---|---|
| `surface-base` | `#F4F1EC` | fond de page (plâtre) |
| `surface` | `#FFFFFF` | cartes, panneaux, champs |
| `surface-subtle` | `#FAF8F4` | survol de surface, zones inertes |
| `border` | `#E3DED4` | filets par défaut |
| `border-strong` | `#D2CABB` | contour de tout élément **cliquable** |
| `ink` | `#1A1815` | texte principal, fond du monogramme sur variante encre |
| `ink-muted` | `#5C554B` | texte secondaire, icônes de méta |
| `ink-subtle` | `#736B61` | aides, horodatages, placeholders |
| `accent` | `#2F6B57` | interactif, marque, focus (argan) |
| `accent-hi` | `#24564A` | survol du bouton primaire |
| `accent-soft` | `#EAF1ED` | champ du hero, badge de remise, filtre actif |
| `accent-line` | `#B6CFC4` | contour des éléments accent doux |
| `safran` | `#B07C2A` | **ornement de marque uniquement** — voir règle 4 |
| `safran-line` | `#E0C793` | `w` du monogramme, filet de la baseline |
| `hot` | `#AD4527` | score chaud (≥ seuil) — **rien d'autre** |
| `hot-soft` | `#F9E9E2` | fond du vote haut et du badge « Tendance » |
| `hot-line` | `#E6C5B6` | contour du vote chaud et du badge |
| `cold` | `#4C6674` | froideur d'un deal : score négatif **ou** expiré |
| `cold-soft` | `#EAF0F3` | fond du vote bas et des états expirés |
| `cold-line` | `#C2D2DA` | contour du vote froid |
| `warn` | `#7C6015` | file d'attente, alertes de prix |
| `warn-soft` | `#F5EEDD` | fond associé |

**Ajustement du 26/07/2026 (lot 4)** — référence chromatique :
`docs/maquettes/tadelakt-couleur-subtile.html`, qui remplace `tadelakt-site-complet.html` sur les
couleurs (celle-ci reste la référence de structure et des écrans 02-08). Fait générateur : après revue
visuelle de la préversion, le site paraissait **terne**. L'accent précédent (`#2C5545`) était trop
sombre et trop désaturé pour se lire comme une couleur, et les boutons primaires en `ink` avaient
supprimé le dernier porteur d'identité. `#2F6B57` conserve la même luminance utile (6,25:1 sur blanc)
avec plus de chroma : présence gagnée, lisibilité inchangée. Le bouton primaire passe en `accent`.

Deux valeurs divergent **volontairement** de la maquette HTML validée, pour passer le contraste AA :
`ink-subtle` vaut `#736B61` (et non `#8B8378` : 3,74:1 → 5,24:1 sur blanc) et `cold` vaut `#4C6674`
(et non `#54707F` : 4,49:1 → 5,19:1 sur `cold-soft`). Tous les couples texte/fond de la palette sont
mesurés ≥ 4,5:1.

### Non-négociables (inchangés par cet amendement)

- **Marque** (amendement du 26/07/2026, lot 5). L'identité de Fidwastafid repose sur un logotype latin
  **FIDWASTAFID** — `FID` et `STAFID` en `accent`, `WA` en `safran` — accompagné de la baseline
  « Les bons plans du Maroc » en `ink-2`, flanquée de deux filets, l'un `accent`, l'autre `safran`.
  Sa forme carrée est le monogramme **FwS**, le `w` minuscule reprenant la conjonction *و* du nom.
  Les fichiers de référence vivent dans `apps/web/public/brand/` : ce sont des tracés vectoriels,
  jamais du texte composé, et ils ne doivent pas être redessinés.

  La calligraphie arabe `فيد و ستافيد` est **conservée en signature secondaire** au pied de page.
  Elle reste non négociable à ce titre. Le médaillon circulaire à anneau safran est abandonné, ainsi
  que les pistes khatim et flèches d'échange.
- **Typographie Scheherazade New** pour tout rendu arabe.
- **Libellés de vote `ربح`** (vote chaud) **/ `خسارة`** (vote froid).
- **CTA en darija.**

### Règles d'application chromatique (gravées)

1. **Une seule action pleine (`variant="primary"`) par écran.**
2. **Le gris pâle est interdit sur tout élément cliquable** — un cliquable porte toujours un contour
   `border-strong` et une encre lisible, jamais un gris d'inertie.
3. **`hot` en aplat ou en badge est réservé au score chaud (≥ seuil). La variante `danger` des
   primitives peut employer la teinte `hot` en contour et en texte uniquement, jamais en aplat au
   repos. `cold` couvre la froideur d'un deal au sens large : score négatif et état expiré.** Toute
   autre utilisation est un bug.
4. **`safran` est un ornement de marque** : logotype (le `WA`, le `w` du monogramme, le filet de la
   baseline) et motif du hero. Il n'apparaît jamais sur un bouton,
   un badge, un état ou un texte courant. Toute apparition de `safran` dans un composant d'interface
   est un bug — c'est par cette accumulation que la charte rouge/or abandonnée se reconstituerait.
   Corollaire technique : à 3,6:1 sur blanc, `safran` ne passe pas l'AA en texte courant ; il est
   réservé aux tracés et au grand corps.
5. **Les maquettes sont des références VISUELLES exclusivement.** Leur contenu textuel et chiffré est
   du remplissage. Aucun texte, libellé ou nombre ne doit jamais en être repris. En cas de divergence
   de contenu, le code existant prime sur la maquette.

   *Fait générateur (26/07/2026)* : le lot 4 avait remplacé le titre et les trois étapes du hero par
   la baseline de la maquette, et affiché « 184 deals actifs / 27 enseignes / 4 210 membres » — des
   chiffres d'audience **inventés**, écrits en dur, sans aucune source. Une refonte annoncée comme
   cosmétique avait ainsi modifié le discours du produit. Le contenu a été restauré à l'identique.

6. **Une primitive de charte se conserve SANS APPELANT, mais doit porter un test la rattachant aux
   tokens courants. Sa suppression est un amendement de ce contrat, jamais un nettoyage.**

   Ce paragraphe définit une charte, pas un inventaire d'usages : qu'aucun écran n'emploie une
   forme ce mois-ci ne dit rien sur sa justesse. La retirer ferait redécouvrir la question au
   prochain qui en a besoin, et rouvrirait une décision déjà tranchée.

   Le prix de cette conservation doit être payé, sans quoi la protection se retourne : **sans
   appelant, plus rien ne fait échouer une primitive.** Elle continue de compiler en référençant des
   tokens supprimés, et rend du vide le jour où on la ressort — une dérive d'autant plus coûteuse
   qu'elle ne se découvre qu'à la remise en service. Toute primitive conservée porte donc un test de
   rendu (`apps/web/tests/primitives.ts`) qui, pour chacun de ses états, vérifie **dans les deux
   sens** : que chaque token employé existe encore dans le `@theme` de `globals.css`, et que la
   primitive le référence toujours réellement.

   *Fait générateur (28/07/2026)* : le lot 7 a retiré le dernier appelant de `Chip` (les puces de
   filtre du feed, remplacées par la colonne latérale et la feuille mobile). La primitive est
   conservée et gardée ; `Badge`, `Input`, `Textarea` et `Button` ont encore des appelants et sont
   couverts par le même test, à titre préventif.

Référence directe pour la config Tailwind (`@theme`, `apps/web/src/app/globals.css`) et les primitives
UI (`apps/web/src/components`). La refonte est portée en trois lots : lot 1 = ce contrat + tokens +
primitives ; lots 2 et 3 = migration de `DealCard`, des pages et du chrome.

**Décision du 05/08/2026 — `rejete`/`auto_draft` n'étendent PAS `Badge`.** Inventaire des badges de
statut de deal rendus à la main (`/compte`, fiche deal, `UrgenceCountdown`) : les cinq statuts
(`publie`, `en_attente`, `rejete`, `expire`, `auto_draft`) tiennent tous dans les cinq variantes
existantes — `accent`/`warn`/`cold` pour les trois qui ont un rôle chromatique dédié (règle 3),
`outline` pour les deux qui n'en ont pas. `hot` est écarté (réservé au score chaud, règle 3) ; `safran`
n'a jamais été candidat (ornemental, règle 4). **Ce n'est pas un amendement** : aucun token nouveau,
aucune variante nouvelle — `outline` couvrait déjà ce cas (le test de primitives, §8 règle 6, l'illustre
depuis sa création avec le libellé « Brouillon »), il manquait seulement un appelant réel. Les trois
rendus manuels ont été rapatriés sur la primitive.

## 9 — Sécurité by design

**Amendement du 22/07/2026 — surface plateforme (sixième amendement conscient de la
liste fermée)** : fait générateur, incident advisor Supabase `rls_disabled_in_public`
— les 9 tables du schéma public étaient exposées sans RLS, grants par défaut complets
pour `anon`/`authenticated`, via l'API Data (PostgREST), un canal que l'app n'a jamais
utilisé (accès exclusif par `DATABASE_URL`, rôle propriétaire — §7) mais qui restait
ouvert par défaut. Exposition contenue en 12 min (schéma public retiré de l'API Data,
vérifié par un `curl` renvoyant 404) ; correctif durable migré en prod le jour même
(`0008_rls_public_tables.sql`, RLS sans policy sur les 9 tables). Leçon : la surface de
sécurité auditée jusqu'ici (revues de code, CI) était limitée au code — la dérive
vivait dans la configuration plateforme, hors de ce périmètre.

Principes gravés par cet amendement :

- **Surface de sécurité = code ET configuration des plateformes** (Supabase, Vercel,
  Cloudflare, GitHub) — un audit de code seul ne couvre pas les réglages par défaut
  d'une plateforme managée.
- **Moindre exposition** : tout canal d'accès non utilisé par l'architecture est fermé
  par défaut, pas seulement non documenté. Fait générateur de cette règle : l'API Data
  Supabase, ouverte par défaut sur un projet qui n'en a jamais eu l'usage.
- **Les advisors de plateforme font partie de la définition de « terminé »** d'un lot
  touchant la base ou l'infra : advisor sécurité vérifié avant clôture, pas seulement
  build/lint/tests.
- **État nominal advisor**, référence pour toute revue future : **9 `INFO`
  `rls_enabled_no_policy`** (RLS sans policy = deny-all voulu pour PostgREST, l'app
  accède en direct par le rôle propriétaire) + **1 `WARN`
  `auth_leaked_password_protection`** (assumé, décision produit — voir `IDEES.md`).
  Toute **nouvelle** entrée advisor au-delà de cet état est une anomalie à instruire,
  pas un bruit de fond à ignorer.

**Complément du 23/07/2026 — régression CI du correctif 0008** : le RLS sans policy a
aussi filtré silencieusement à 0 ligne les lectures du rôle CI d'audit
`ci_migrations_check` sur `schema_migrations` (non-propriétaire, non-BYPASSRLS) — CI
rouge sur toute branche, docs comprises (runs #191-#204), jusqu'au correctif
`0009_ci_migrations_check_bypassrls.sql`. Principe gravé par cette régression : **rôle
d'audit = BYPASSRLS explicite, jamais un retour silencieux à zéro lignes** ; et avant
d'activer RLS sur une table, lister ses lecteurs — les 3 consommateurs connus de la
base sont l'app (propriétaire), le pipeline (propriétaire) et la CI d'audit
(`ci_migrations_check`, BYPASSRLS). Détail et règle rejouable :
`docs/RUNBOOK-securite.md`.

Routine associée : revue sécurité mensuelle, checklist rejouable — voir
`docs/RUNBOOK-securite.md`.

---

## Ce que ce contrat NE couvre PAS (volontairement)

- Mécanique de maintenance du compteur `score` (recalcul sync/async) — détail d'implémentation Phase 2/3.
- Refresh de token — détail d'implémentation Phase 2.
- Redirection best-effort des anciens liens `#deal-{id}` déjà partagés — jugée inutile, le site n'est
  pas encore réellement utilisé en prod.
- Table dédiée ville/catégorie avec contenu enrichi — reportée, activable sans casse si le besoin émerge.
