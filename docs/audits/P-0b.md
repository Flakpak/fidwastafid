# P-0b — Second essai, 100 % gratuit : prix sans IA payante, « zoom carte » et « page entière encadrée »

Audit en lecture seule, 06/12/2026. Aucune écriture en base, `apps/pipeline`, crons et site intacts,
aucun texte visible par les visiteurs. Exécution sur runner GitHub `ubuntu-latest` (sans GPU) par un
workflow temporaire déclenché par push sur une branche jetable (`audit/p-0b-runner`, supprimée à la fin).
Scripts : `scripts/audit/p0/` (`p0b.py`, `installer-b.sh`, `mesurer-b.mjs`, `verite-b.json`, `notes-b.json`).

**Zéro frais.** Aucune API payante : couche texte du PDF (poppler, PyMuPDF), PaddleOCR 3.8 et EasyOCR
1.7.2 (torch CPU) exécutés sur le runner. Le code Haiku de P-0 n'est ni exécuté ni repris.
Dépôt public : minutes de runner standard gratuites.

**Collecte.** Robot « FidwastafidBot/1.0 (+https://fidwastafid.com) », robots.txt lu avant toute
requête, 2 s entre deux requêtes : **8 requêtes sur carrefour.ma pour tout l'audit** (plafond 50). Les
PDF ont été téléchargés une seule fois puis relus depuis l'artefact du run, aucun site concurrent.
Aucun run entre 04:30 et 07:30 UTC.

## Verdict

**Échec pour les deux types de catalogue.** Le critère 4 (≥ 80 % d'offres publiables complètes sur le
jeu neuf) n'est tenu ni par les pages à couche texte (59 %) ni par les pages sans couche texte (10 %).
Les autres critères sont tenus : zéro faux prix, zéro V1 fausse, zéro V3 fausse sur le jeu neuf,
gratuit, moins de 2 h par catalogue.

| Critère (fixé avant l'essai), jeu neuf | Pages à couche texte | Pages sans couche texte |
|---|---|---|
| 1. Zéro faux prix | **Tenu** : 0 sur 93 retenues | **Tenu** : 0 sur 8 retenues |
| 2. Zéro V1 fausse | **Tenu** : 31 V1, toutes justes | **Tenu** : aucune V1 produite |
| 3. V3 « faux » < 5 % | **Tenu** : 0 % (87 oui, 13 décalées) | **Tenu** : 0 % (7 offres) |
| 4. ≥ 80 % d'offres publiables complètes | **Non tenu : 59 / 100 (59 %)** | **Non tenu : 7 / 69 (10 %)** |
| 5. Zéro coût, moins de 2 h par catalogue | **Tenu** : 8 s par page | **Tenu** : 97 s par page, environ 35 min pour 20 pages |
| **Verdict** | **Échec** | **Échec** |

Pourquoi le critère 4 échoue :

- **Pages à couche texte.** Les prix sont résolus : 92 justes sur 100, aucun faux. L'échec vient
  d'un seul catalogue :
  - Le catalogue de décoration (absent de P-0) imprime le titre **sous** le prix. La méthode A
    figée ne lit que le libellé au-dessus du prix, donc 33 offres sur 37 ont des prix justes mais
    pas de titre.
  - L'hyper donne **55 offres complètes sur 63 (87 %)** : ce format seul passerait le seuil.
- **Pages sans couche texte.** Le double OCR ne rate jamais (aucun faux prix), mais l'accord exact
  des deux lectures est rare :
  - 0 offre retenue sur 38 dans le Market ;
  - 8 sur 31 dans l'électroménager / high-tech.

Le visuel n'est pas le verrou : V2 est jugé « oui » pour 95 % des offres justes et V3 n'est jamais
faux sur le jeu neuf.

Aucune confirmation légère n'est proposée, puisque rien n'est validé.

## Échantillons

| Jeu | Catalogue | Couche texte | Catalogue dans P-0 | Pages | Offres (vérité) | Avec prix barré |
|---|---|---|---|---|---|---|
| Neuf | Décorations `cmufej4d6005wfblktczzcuxp` | oui | **non** | 2, 3, 4, 5, 6, 7, 8 | 56 | 37 |
| Neuf | Hyper FR `cmumqcf68005cfan2zftybc3a` | oui | oui (autres pages) | 9, 11, 13, 15, 17 | 71 | 64 (1 exclue) |
| Neuf | Market `cmumrenoy005zfan2qzrq8133` | non | oui (autres pages) | 5, 7, 9 | 42 | 38 |
| Neuf | Électro / high-tech `cmumrfkvx0062fan243yj3yv3` | non | oui (autres pages) | 5, 12, 14 | 32 | 31 |
| P-0 | Hyper, Express, Market, Électro | 8 oui / 8 non | oui | les 16 pages de P-0 | 201 | 138 |

Choix des pages du jeu neuf :

- Le catalogue de décoration était le seul catalogue en cours absent de P-0, et il a une couche
  texte.
- Les 6 pages sans couche texte viennent donc forcément de catalogues de P-0, sur des pages jamais
  utilisées.
- Les pages 2 à 4 du catalogue de décoration n'ont aucun prix barré. Leurs 19 offres sont comptées
  à part, comme toutes les offres sans prix barré.

Vérité terrain du jeu neuf (`verite-b.json`) :

- Lue sur le rendu 300 dpi découpé en tuiles quadrillées, puis relue une seconde fois.
- La seconde lecture a corrigé le prix barré Perrier : 15,50 et non 15,60.
- Chaque offre a son titre, ses deux prix, son type, son rectangle de zone et sa catégorie.
- L'apéritif Bavaria est marqué exclu (marque liée à l'alcool) : il n'est jamais publiable et il
  est compté à part.

Jeu P-0 (`verite.json`) : seul le rectangle de zone a été ajouté aux 201 offres.

## Méthodes (figées au commit `21a953a`, avant l'essai)

- **Pages à couche texte** : méthode A de P-0 (`banc.py`, commit de référence `a0d56fe`, inchangé),
  avec `pdftotext -bbox-layout`, les règles spatiales, le contrôle de l'énoncé, le contrôle local
  de proximité et une remise plausible de 67 % au plus.
- **Pages sans couche texte**, double OCR indépendant :
  1. PaddleOCR lit la page entière à 300 dpi et repère les offres (règles de A, prix barré entier
     admis si le prix promo est entier).
  2. EasyOCR relit seule la zone du prix, agrandie de 50 %, sans recevoir les valeurs de PaddleOCR.
  3. L'offre est retenue si les deux lectures sont identiques (promo **et** barré), si le prix barré
     est supérieur au prix promo et si la remise est de 80 % au plus.
- **Aucun filtre de remise pendant l'essai.** Les règles en vigueur sont appliquées après coup, sur
  la vérité :
  - règle actuelle : 30 % ;
  - SEUIL-1 (44e amendement) : remise ≥ 30 %, ou ≥ 10 % avec ≥ 50 DH d'économie, ou High-Tech /
    Électroménager avec ≥ 100 DH d'économie ; remise de 80 % au plus.
- **V1** : photo incluse au PDF, retenue seulement si elle est entièrement dans la zone de l'offre
  et ne recouvre aucune autre offre.
- **V2** : zoom carré centré sur le bloc de prix (côté = le plus grand de 40 % de la largeur de page
  et de 1,5 × la largeur de la zone), 200 dpi, JPEG qualité 80.
- **V3** : page entière à 150 dpi, zone encadrée (6 px, `#F2C14E`, coins arrondis), reste assombri à
  35 %, JPEG qualité 80.
- **Mesure** (`mesurer-b.mjs`, committée avant toute lecture des résultats) : une offre publiable
  complète a un prix juste, un titre correct (règle de P-0) et un visuel noté bon, pris dans cet
  ordre : V1 « utilisée », sinon V2 « oui », sinon V3 « oui » ou « décalé mais reconnaissable ».
- **Notes** : chacun des 374 visuels (38 V1, 168 V2, 168 V3) a été ouvert et noté à la main
  (`notes-b.json`).

## Mesures (jeu neuf et jeu P-0 côte à côte)

### Prix

| Pages | Jeu | Prix barrés (vérité) | Retenues | Justes | Faux | Rappel |
|---|---|---|---|---|---|---|
| texte | neuf | 100 | 93 | 92 (+1 exclue) | **0** | 92 % |
| texte | P-0 | 65 | 57 | 56 | 1 | 86,2 % |
| sans texte | neuf | 69 | 8 | 8 | **0** | 11,6 % |
| sans texte | P-0 | 73 | 10 | 10 | **0** | 13,7 % |

- **Non-régression** : sur les 8 pages texte de P-0, la méthode A donne exactement les chiffres de
  P-0 (57 retenues, 56 justes, 1 fausse). La fausse est le badge « ÉCONOMISEZ 15 », lu comme un
  prix, sans titre.
- **Offres sans prix barré**, comptées à part : 31 dans le jeu neuf (26 texte, 5 sans texte) et 63
  dans le jeu P-0. Aucune méthode ne les retient, car un prix barré est exigé.

### Visuels (offres retenues à prix juste)

| Visuel | Jeu neuf | Jeu P-0 |
|---|---|---|
| V1 produite | 31 sur 100, **toutes justes** | 7 sur 66, toutes justes |
| V2 | oui 95, partiellement 5, non 0 | oui 62, partiellement 4, non 0 |
| V3 | oui 87, décalé mais reconnaissable 13, **faux 0** | oui 32, décalé 33, faux 1 (1,5 %) |

Ce qui ressort des notes :

- **V1** n'existe que là où le PDF embarque une photo par produit : décoration et hyper. Le Market,
  l'Express et l'électroménager n'en ont pas.
- **V3 est décalé dans deux cas.**
  - Dans l'Express et l'électroménager, la photo est imprimée au-dessus du libellé. La zone part
    du libellé et englobe la rangée suivante.
  - Pour les offres sans photo propre (bandeaux « à la coupe »), le cadre englobe l'offre voisine.
- **V3 faux** : une seule enceinte (électro p19) a son cadre sur la tablette voisine.

### Offres publiables complètes, par catalogue

| Catalogue (jeu neuf) | Pages | Prix barrés | Prix justes | Complètes | Règle actuelle (30 %) | SEUIL-1 |
|---|---|---|---|---|---|---|
| Décorations (texte) | 7 | 37 | 37 | 4 | 4 | 4 |
| Hyper (texte) | 5 | 63 | 55 | 55 | 13 | 14 |
| Market (sans texte) | 3 | 38 | 0 | 0 | 0 | 0 |
| Électro / high-tech (sans texte) | 3 | 31 | 8 | 7 | 1 | 7 |
| **Total jeu neuf** | 18 | 169 | 100 | **66 (39 %)** | **18** | **25** |

| Catalogue (jeu P-0) | Pages | Prix barrés | Prix justes | Complètes | Règle actuelle | SEUIL-1 |
|---|---|---|---|---|---|---|
| Hyper (texte) | 4 | 41 | 35 | 34 | 10 | 10 |
| Express (texte) | 4 | 24 | 21 | 21 | 6 | 6 |
| Market (sans texte) | 4 | 30 | 1 | 1 | 0 | 0 |
| Électro / high-tech (sans texte) | 4 | 43 | 9 | 7 | 2 | 6 |
| **Total jeu P-0** | 16 | 138 | 66 | **63 (46 %)** | **18** | **22** |

SEUIL-1 ajoute surtout l'électroménager et le high-tech (économie ≥ 100 DH) : 7 offres publiables au
lieu de 1 sur le jeu neuf.

### Coût, temps, volume

| Mesure | Valeur |
|---|---|
| Installation sur le runner | 81 s (PaddleOCR 34 s, torch CPU 22 s, reste 25 s) |
| Temps par page à couche texte | 8,4 s en moyenne, rendu des visuels compris (22 s au plus) |
| Temps par page sans couche texte | 97 s (PaddleOCR environ 90 s, EasyOCR environ 5 s) |
| Durée totale du run (34 pages, installation comprise) | 25 min |
| Runner par mois, 10 catalogues × 20 pages | environ 170 min (mélange mesuré) ; 355 min au pire (tout sans texte) ; gratuit (dépôt public) |
| Par catalogue de 20 pages | environ 3 min (texte) à 35 min (sans texte) : moins de 2 h |
| Taille moyenne d'un visuel | V1 350 ko, V2 141 ko, V3 399 ko (jeu neuf) ; V2 68 ko, V3 289 ko (jeu P-0) |
| Stockage par mois (V1 + V2 + V3 des offres retenues) | environ 2,6 Mo par page, soit environ 530 Mo pour 200 pages ; environ 0,54 Mo par offre pour V2 + V3 |
| Requêtes sur carrefour.ma | 8 pour tout l'audit |

## Pistes (non testées, aucun réglage fait après les résultats)

- **Titre sous le prix** (décoration) : lire aussi le libellé imprimé juste sous le prix quand
  aucun libellé ne le précède. Avec les titres, ce catalogue passerait de 4 à 37 offres complètes,
  et le jeu texte de 59 % à environ 92 %.
- **Pages sans couche texte** : le désaccord PaddleOCR / EasyOCR porte surtout sur les petits prix
  barrés. Un troisième lecteur gratuit, ou une seconde lecture PaddleOCR sur la zone agrandie,
  serait à mesurer dans un nouvel essai figé.
- **Zone V3** : quand la photo est au-dessus du libellé (Express, électroménager), faire partir la
  zone du haut de la cellule et non du libellé.

## Nettoyage

- Workflow temporaire et branche `audit/p-0b-runner` supprimés.
- Artefacts du run supprimés.
- Worktrees retirés.
- Fichiers temporaires effacés.
