# P-GEN-1 — Méthode catalogue corrigée, récupération formalisée et test Marjane via site tiers

Lot en lecture seule du 06/12/2026. Aucune fusion, aucune écriture en base, `apps/pipeline`, crons et site
intacts, aucun texte visiteur, aucun amendement inscrit. Zéro frais : logiciels libres (poppler, PyMuPDF,
Pillow, EasyOCR sur processeur, tesseract pour le contrôle des PDF tiers) sur un runner GitHub standard,
aucune API payante ni modèle d'IA. Robot « FidwastafidBot/1.0 (+https://fidwastafid.com) », robots.txt lu
à chaque saut, 1 requête par seconde au plus par hôte, aucun contournement. Workflow temporaire
`pgen1-essai` sur la branche jetable `audit/p-gen-1-runner` (supprimée), jamais lancé entre 04:30 et 07:30 UTC.

**Verdict : échec (critères 1, 2 et 3).** Aucune offre publiable. Le double contrôle EasyOCR rejette
encore la majorité des offres (178 sur 281 offres à prix barré) : tous les catalogues exploitables
tombent en `catalogue_incoherent`. Sur le jeu neuf, la couche texte donne pourtant 28 prix sur 28 justes ;
ce sont le contrôle OCR, les titres et le cadre V3 qui échouent. Marjane : non évaluable, aucun PDF obtenu.

## 1. Acquisition commune (phase 1)

Fichiers : `scripts/audit/pgen1/registre.json` (seule partie propre à une enseigne) et
`scripts/audit/pgen1/acquisition.mjs` (découverte, empreinte SHA-256, HEAD puis GET conditionnel, PDF en
dossier temporaire supprimé après traitement).

| Run | Passage | Requêtes | Téléchargés | Inchangés (HEAD) | Erreurs |
|---|---|---|---|---|---|
| 47681600447 (sonde 1) | — | — | — | — | **échec** : `ENOENT out/etat.json` (dossier de l'état non créé) ; corrigé (`mkdirSync(dirname)`, `mkdir -p out`) |
| 47681815981 (sonde 2) | 1 | 20 | 9 (7 Carrefour, 2 Bricoma) | 0 | 1 (tiers t7 : 403) |
| 47681815981 (sonde 2) | 2 | 14 | **0** | **9** | 0 |
| 47682734385 (essai) | état neuf | 14 | 9 | 0 | 0 |

Dates de fin lues pour les 9 catalogues : Carrefour par l'API (`endDate`), Bricoma dans le PDF
(chauffage : 31/12/2026 ; décoration : 31/05/2026, expiré).

## 2. Marjane via site tiers (phase 2)

Candidats trouvés par recherche web seulement. Requêtes faites : robots.txt et la page du lien,
**aucun PDF** (aucun lien trouvé ou accès refusé).

| Clé | Site tiers | robots.txt | Page | Résultat |
|---|---|---|---|---|
| marjane_t1 | promomaroc.com | lu | 200, aucun lien PDF | écarté |
| marjane_t2 | hmizate.ma | lu | **403** | abandonné (bloque le robot) |
| marjane_t3 | promocatalogues.ma | lu | **403** | abandonné |
| marjane_t4 | toko.ma | lu | 200, aucun lien PDF | écarté |
| marjane_t5 | midio.ma | lu | 200, aucun lien PDF | écarté |
| marjane_t6 | catalogy.ma | lu | 200, aucun lien PDF | écarté |
| marjane_t7 | depenseless.com | lu | **403** | abandonné |

Aucun PDF utilisable : essai poursuivi sans Marjane (registre : `marjane` = `bloquee`). Le contrôle
prévu des PDF tiers (`qualifier_tiers.py` : Marjane et en cours, couche texte, pages marquées, métadonnées)
est prêt mais n'a reçu aucun fichier.

## 3. Méthode figée (phase 3)

Commit `07f25e8` sur `audit/p-gen-1`, avant l'essai, aucun réglage ensuite : `methode.py`, `mesurer.mjs`,
`verite.json`, `spec-essai.json`. Corrections par rapport à P-GEN-0 : prix barré retenu seulement s'il est
barré d'un trait (tracé ou annotation) ou suivi d'une devise ; contrôle OCR sur la seule suite des chiffres
(promo et barré) ; zone de P-0b et titre = tout le texte de la zone ; en-tête de rayon transmis à CLS-1.
Contrôle « aucun paramètre d'enseigne » : `grep -niE "carrefour|bricoma|marjane|labelvie|kitea|electroplanet|atacadao|acima" methode.py`
→ une seule occurrence, dans le commentaire d'en-tête (« exception Marjane »), aucune dans le code.

## 4. Jeux d'essai (phase 4)

| Jeu | Contenu | Vérité |
|---|---|---|
| Neuf | **7 pages** Carrefour (omrkmz 1, 7 ; tybc3a 1, 3, 6, 20 ; zzcuxp 1), 28 offres dont 12 à prix barré | `scripts/audit/pgen1/verite.json`, établie avant l'essai, relue deux fois (41 valeurs confrontées à la couche texte) |
| Non-régression | 30 pages Carrefour avec couche texte de P-0, P-0b et P-GEN-0 | vérités existantes, inchangées |
| Tri | 10 pages Bricoma de P-GEN-0 | vérité de P-GEN-0 |

Écart : 12 pages neuves demandées, il n'en reste que 7 avec couche texte dans les catalogues en cours
(dont 3 sans offre) ; aucune page Marjane.

## 5. Mesures (phase 5)

Titres et visuels notés à la main sur planches contact (103 offres retenues, chaque V2, V3 et V1 ouvert),
en plus de la note automatique de `mesurer.mjs`.

### Tri et catalogues

| Catalogue | Pages exploitables | Fin | Offres à barré discordantes | Motif |
|---|---|---|---|---|
| Carrefour yj3yv3, rq8133, 3q153e | 0 % | 09/12, 09/12, 25/11 | — | `catalogue_sans_texte` |
| Carrefour tybc3a | 90 % | 09/12 | 46 % | `catalogue_incoherent` |
| Carrefour omrkmz | 100 % | 09/12 | 93 % | `catalogue_incoherent` |
| Carrefour zzcuxp | 88 % | 13/12 | 100 % | `catalogue_incoherent` |
| Carrefour qt10e4 | 100 % | 18/11 (expiré) | 88 % | `catalogue_incoherent` |
| Bricoma chauffage | 100 % | 31/12 | 50 % | `catalogue_incoherent` |
| Bricoma décoration | 90 % | 31/05 (expiré) | 29 % | `catalogue_incoherent` |

Erreurs de tri de pages (page vraie à offres classée `page_sans_prix`) : 0 sur les trois jeux.

### Résultats par jeu

| Mesure | Carrefour neuf | Carrefour non-régression | Bricoma tri |
|---|---|---|---|
| Offres trouvées | 29 (28 vraies + 1 parasite « 1 ») | 390 | 66 |
| Prix lus dans la couche texte (avant contrôle) | **28/28 justes** | — | — |
| `sans_prix_barre` / `prix_discordant` | 17 / 12 | 146 / 157 | 42 / 8 |
| Retenues | **0** | 87 | 16 |
| Prix justes / **faux** | — | 86 / **1** | 9 / **7** |
| Rappel des prix barrés | 0 % | 34,5 % | 26,5 % |
| Titres (note automatique) juste / faux | — | 83 / 3 | 5 / 4 |
| **Titres (relus à la main)** juste / incomplet / faux | — | **41 / 43 / 3** (47 % juste, 3,4 % faux) | 1 / 7 / 8 |
| **V3 (relus)** juste / partiel / faux | — | 69 / 11 / **7** (8 %) | 3 / 9 / 4 |
| V2 (relus) faux | — | 6 (7 %) | 1 |
| V1 produites / faux | — | 25 / **0** | 0 / 0 |
| Part « Autre » avant → après en-tête | — | 78,2 % → 78,2 % | 87,5 % → 87,5 % |
| Publiables | 0 | 0 | 0 |

Causes relevées :
- **Contrôle OCR** : EasyOCR lit mal les centimes en exposant du grand prix promo (« 36,5 », « 17,35 »,
  « 16,55 » pour 36⁹⁵, 17⁹⁵, 16⁹⁵) : les 12 offres à barré du jeu neuf, toutes justes dans la couche
  texte, sont rejetées.
- **Prix faux** : Carrefour tybc3a p10, barré 32 lu dans le badge « ÉCONOMISEZ 32 Dh » de l'offre voisine
  (vrai : 29,95) ; Bricoma, prix des lignes « 50L / 80L » et offres « à partir de » prises comme barrés.
- **Titres** : unités « Dh/Lot », « Dh/Pack » laissées, nombres des lots perdus (« Lot couscous … 500g x »),
  mots d'une offre voisine (« Jambon bœuf Dindy … Foie gras canard »), mot principal manquant
  (« à l'ail et fines herbes … » pour un saucisson).
- **V3** : la zone de P-0b commence au libellé ; quand la photo est au-dessus du libellé, le cadre montre
  la photo de l'offre suivante (entremets de tybc3a p2) ou seulement le libellé.
- **Catégorie** : l'en-tête de rayon n'est presque jamais trouvé (texte de grande taille rare) ; la part
  « Autre » ne baisse pas.
- **Exclusions** : 3 charcuteries de canard (« Salami », « Jambon », « Mortadelle … canard ») écartées par
  `termeExclu` (règle existante, signalée sans changement).

### Coût

| Poste | Valeur |
|---|---|
| Frais | 0 |
| Job d'essai complet | 6 min 34 s (installation 45 s, acquisition 12 s, méthode 315 s) |
| Temps par catalogue | 0,1 à 106 s (≤ 2 min) ; 2,7 à 14,5 s par page |
| Minutes de runner par mois (≈ 2 vagues Carrefour, 1 brochure Bricoma) | ≈ 15 min |
| Stockage des visuels | 44 Mo pour 103 offres (≈ 0,43 Mo par offre, V3 ≈ 0,32 Mo) |
| Offres publiables par mois | **0** |

## 6. Verdict (phase 6)

| # | Critère | Carrefour | Bricoma | Verdict |
|---|---|---|---|---|
| 1 | Zéro prix faux parmi les offres retenues | 1 faux | 7 faux | **échec** |
| 2 | Titres justes ≥ 90 % et faux < 2 % | 47 % / 3,4 % (relus) | 6 % / 50 % | **échec** |
| 3 | V3 faux < 5 % ; V1 faux = 0 | V3 8 % ; V1 0 | V3 25 % ; V1 — | **échec** |
| 4 | Aucun paramètre d'enseigne dans l'extraction | oui | oui | réussi |
| 5 | Zéro frais et < 2 h par catalogue | 0 ; ≤ 106 s | 0 ; ≤ 33 s | réussi |
| 6 | Second passage sans retéléchargement ; dates lues | 0 téléchargé ; dates API | 0 téléchargé ; dates PDF | réussi |

| Enseigne | Verdict |
|---|---|
| Carrefour | Échec : 0 publiable (garde-fou), titres et V3 sous les seuils. |
| Marjane | Non évaluable : 7 sites tiers, aucun PDF. |
| Bricoma (tri) | Échec : prix faux. |

**Concession la plus proche (non mise en œuvre)** : Carrefour seul ; double contrôle par une seconde
extraction indépendante de la couche texte (PyMuPDF contre pdftotext) au lieu d'EasyOCR, qui donnerait
28/28 sur le jeu neuf ; titres sans unités « Dh/… » et avec les nombres de lot ; seul visuel V1
(photo incluse, 0 faux, 25 offres sur 87), offre sans V1 non publiée. Les critères 1 (badge
« ÉCONOMISEZ » pris comme barré) et 2 resteraient à remesurer.

## 7. Exemples de visuels

Dans `scripts/audit/pgen1/exemples/` (liens permanents dans la PR) :

| Fichier | Note |
|---|---|
| `carrefour-tybc3a-p8-0-V3.jpg`, `…-V2.jpg` | Camembert Président : juste |
| `carrefour-tybc3a-p2-3-V3.jpg`, `…-V2.jpg` | Entremet fraisier : faux (photo de la mousse de foie gras) |
| `carrefour-tybc3a-p15-2-V3.jpg` | Riz Tilda : partiel (libellé, photo coupée) |
| `bricoma-brochure-sp-ciale-d-coration-com-p4-0-V3.jpg` | Colopiscine : faux (cadre sur le slogan) |
