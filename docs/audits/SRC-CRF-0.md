# SRC-CRF-0 — Couverture Carrefour par format et catalogues PDF (05/12/2026)

Lecture seule : aucune écriture en base, aucune modification de `apps/pipeline` ni des crons.
Robot `FidwastafidBot/1.0 (+https://fidwastafid.com)`, robots.txt lu avant toute autre requête sur
chaque hôte, au moins 2 s entre deux envois (écart minimal mesuré : 2,0 s), GET seulement.
**30 requêtes sur carrefour.ma** (22 depuis le poste, 8 depuis un runner GitHub) pour un plafond de 150.
Aucun site concurrent interrogé.

Robots : `carrefour.ma/robots.txt` = `User-agent: * / Allow: /` ; `backend.carrefour.ma` renvoie 404 et
`assets.carrefour.ma` 400 sur robots.txt (pas de fichier : rien n'est interdit). Pas de sitemap (404).

Outils (non branchés au pipeline) : `scripts/audit/src-crf-0.ts` (promotions par format, catalogues,
PDF, essai runner), `scripts/audit/src-crf-0-essai.ts` (extraction Haiku et recoupement), `client.ts`
(plafond réglable `AUDIT_MAX_PAR_SITE`, téléchargement binaire). Workflow temporaire `src-crf-essai`
(PR #258, run 47494212662), retiré ensuite.

## 1. Couverture actuelle

**Scraper** `apps/pipeline/scraper-carrefour.mjs` : un seul point d'entrée,
`GET backend.carrefour.ma/api/products?status=active&isPromotion=true&limit=100&page=N`, sans
authentification, sans filtre de format, pages jusqu'à `hasNextPage=false` (20 au plus, 1 s). Prix =
`price`, prix barré = `crossedPrice`, fin = `promotionEndDate`, lien `carrefour.ma/produit/?produit=<slug>`.
Les quatre formats sont réunis sous l'enseigne « Carrefour ».

**Pourquoi 290 lus et 0 inséré** (pipeline_runs depuis le 27/11 : 326 lus, 290 extraits, 16 retenus,
0 inséré, 16 doublons `deja_en_base`) : l'API renvoie chaque jour les **mêmes 326 produits**, dont
283 promotions terminées et 43 en cours (constat SEO-2n). Les 16 promos en cours entre 30 et 80 %
sont publiées depuis le 03/12 (fin le 09/12). Ce n'est pas une panne, c'est l'API qui n'a rien de neuf :
le site publie ses promos par vagues (vague actuelle 17/11 → 09/12).

**SEO-2n (23/11)** : même point d'entrée ; aucun paramètre de tri ou de date n'a d'effet, seul
`enseigneId` filtre ; 43 promos en cours (Carrefour 19, Express 15, Gourmet 13, Market 13) ; 6 catalogues
en cours. **Lot P** : rien n'est construit. Pas de table `extractions`, pas de page `/admin/prospectus`,
un seul bucket de stockage (`deals-images`), aucune trace de P-A, P-B ou P-C dans le dépôt, les PR ou
la base. Seul existe `apps/pipeline/extract-catalogue.mjs` (manuel : PDF entier en un appel, sans
recoupement).

## 2. Promotions par format

La page `/promotions/` (et `/promotions/?enseigne=market|gourmet|express`) appelle elle-même
`/api/products?status=active&isPromotion=true&limit=21&page=N&enseigneId=<id>`, puis filtre par
dates (dates propres à un format dans `product.enseignes[]`). Les pages `/pages/?slug=carrefour-…`
sont des pages de présentation ; `/avantages/` (points Club), `/actualites/` et `/nos-partenaires/`
ne portent pas de prix produit.

| Rubrique | Format | Méthode | Promos en cours | Barrées 30-80 % | Déjà en base | Manquantes |
|---|---|---|---|---|---|---|
| `/promotions/` | Carrefour (hyper) | API `/api/products` + `enseigneId`, permis | 19 | 8 | 8 | 0 |
| `/promotions/?enseigne=market` | Market | idem | 13 | 3 | 3 | 0 |
| `/promotions/?enseigne=gourmet` | Gourmet | idem | 13 | 5 | 5 | 0 |
| `/promotions/?enseigne=express` | Express | idem | 15 | 3 | 3 | 0 |
| **Union (sans doublon)** | | | **43** | **16** | **16 publiés** | **0** |

Recoupement par lien produit : les 43 produits sont déjà dans `produits` (relevé du 05/12) et les
16 à 30-80 % ont chacun un deal publié (fin 09/12). Le recoupement par titre n'apporte rien
(tout est trouvé par lien). Pas de ville ni de magasin : l'API n'a pas de dimension ville.
**Conclusion : aucune rubrique de promotions en ligne n'est manquée** ; le volume Carrefour est borné
par ce que le site publie en ligne (43 produits par vague). Ce qui manque est dans les catalogues.

## 3. Catalogues PDF

**Emplacement** : page `/catalogues/`, alimentée par `GET backend.carrefour.ma/api/catalogues`
(publique, JSON, 7 catalogues), chacun avec `pdfUrl` (PDF direct sur `assets.carrefour.ma`, sans
formulaire ni connexion), `startDate`, `endDate`, `enseigneId` (Market renseigné, les autres à null).
Rythme : 7 catalogues lancés entre le 04/11 et le 23/11 (vague « offres géantes » 17/11 → 09/12 en
4 versions, dont FR et AR ; textile ; décoration ; « offres du moment »), soit **environ 7 à 10 par
mois**. Pas de déclinaison par ville.

Essai sur 2 catalogues en cours (téléchargés hors dépôt puis supprimés), 3 pages chacun, Claude
Haiku 4.5 en vision (110 dpi), recoupement de chaque prix avec la couche texte de la page :

| Catalogue | Pages / taille | Couche texte | Dates lisibles | Prix barré (échantillon) | Offres multiples | Valable en magasin / en ligne | Prix confirmés | 30-80 % (échantillon) | Coût |
|---|---|---|---|---|---|---|---|---|---|
| Offres géantes hyper, FR (17/11 → 09/12) | 20 p., 11 Mo | oui (46 000 car.) | oui : « Du 19 Novembre au 09 Décembre 2026 », plus une sous-période « valables du 19 au 29 novembre » | 27/40 (68 %) | 3/40 ; ~30 « offert » sur tout le PDF | aucune mention | 61/68 (90 %) ; promo 40/40, barré 21/28 | 9, dont 7 confirmées, 8 absentes de la base | 0,018 $ |
| Offres géantes Market (17/11 → 09/12) | 16 p., 8 Mo | **non** (images seules) | non dans le PDF ; oui par l'API | 22/32 (69 %) | 7/32 | aucune mention | **0/54 : non confirmable** | 6, aucune confirmable, 6 absentes de la base | 0,018 $ |

Coût réel de l'essai : 10 218 jetons d'entrée et 5 220 de sortie, **0,036 $** pour 6 pages
(0,006 $ par page). Estimation : **0,10 à 0,12 $ par catalogue** (16 à 20 pages), **0,7 à 1,2 $ par
mois** pour 7 à 10 catalogues.

Erreurs relevées (hyper) : 8 prix barrés sur 28 mal lus par Haiku (31,95 au lieu de 31,50 ;
56,95 au lieu de 57,95 ; 51,9 au lieu de 61,90…). Le recoupement en rejette 7. Le 8e (21,9 lu pour
21,95) passe, parce que la vérification cherche une sous-chaîne dans le texte compacté (les prix
voisins s'y collent : « ,9023,9038,90 »). Il faut donc vérifier mot par mot (`pdftotext -bbox`) et
exiger les deux décimales. Un titre est aussi déformé (« Menoguina »). Aucun prix promo faux sur
40 lus.

**Runner GitHub** (run 47494212662) : `carrefour.ma/promotions/` 200, `/api/products` 200,
`/api/catalogues` 200, les 2 PDF 200 (11 Mo et 8 Mo). Rien n'est bloqué depuis l'infrastructure du pipeline.

## 4. Recommandation

**(a) Scraper carrefour.ma** : aucune rubrique manquée, donc pas de nouvelle source à brancher.
Deux correctifs mineurs :
1. Interroger l'API par `enseigneId`, soit 4 appels d'une ou deux pages au lieu de 4 pages
   non filtrées. Les dates propres à un format (`product.enseignes[].useCustomPromotionDates`)
   seraient ainsi respectées.
2. Arrêter la pagination dès que la promo de fin de page est terminée depuis plus de 30 jours.
   L'API est triée par `createdAt` décroissant, et ce n'est qu'une économie.

Gain en deals : 0 aujourd'hui.

**(b) Catalogues** : c'est là que se trouve le volume. On compte environ 9 offres à 30-80 % pour
3 pages hyper, soit de l'ordre de **40 à 60 deals par catalogue hyper**, presque tous absents de la
base (1 sur 15 de l'échantillon y est). Le coût est négligeable (environ 1 $/mois).

Réutilisable :
- `extract-catalogue.mjs` : la consigne et le schéma JSON ;
- `/api/catalogues` : URLs, dates et format, sans HTML à lire ;
- le client poli et les runners, qui passent (HTTP 200).

À construire, puisque le lot P n'existe pas :
- P-A : stockage des PDF et table `extractions` ;
- l'extraction page par page, en images, avec recoupement mot par mot ;
- une file de relecture `/admin/prospectus` pour les offres non confirmées ;
- un OCR (tesseract) pour les catalogues sans couche texte comme Market : sans lui, le recoupement
  obligatoire écarte 100 % de leurs offres.

**(c) Règles à trancher par Kamel**
1. **Lien d'une offre de catalogue sans fiche produit** : renvoyer vers la page du catalogue
   (`/catalogues/`) ou vers le PDF, et ne jamais inventer de lien produit. Si la fiche existe
   (slug trouvé par titre normalisé dans `produits`), mettre le lien produit.
2. **Date de fin** : prendre `endDate` de l'API, pas la date lue dans le PDF. Le PDF hyper porte en
   plus une sous-période plus courte (19 → 29/11) pour une partie des offres : faut-il la lire par
   page ?
3. **Offres sans prix barré** (« 2+1 offert », lot) : 8 % de l’échantillon hyper et 22 % de
   l’échantillon Market. Faut-il les exclure, comme aujourd'hui (pas de remise mesurable), ou calculer une
   remise équivalente (2+1 = −33 %), ce qui suppose une règle d'affichage ?
4. **Catalogues sans couche texte** : faut-il ajouter un OCR, ou les ignorer, ou les mettre en
   relecture manuelle ?
5. Les catalogues **textile et décoration** sont-ils dans le périmètre ?
