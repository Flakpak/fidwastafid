# P-GEN-0 — Méthode catalogue généralisée, toutes enseignes (audit des sources + essai)

Lot en lecture seule du 06/12/2026. Aucune fusion, aucune écriture en base, pipeline, crons et site
intacts. Zéro frais : logiciels libres (PyMuPDF, Pillow, poppler, EasyOCR sur processeur) exécutés sur
un runner GitHub standard ; aucun modèle d'IA ni API payante, code Haiku de P-0 ni exécuté ni réutilisé.

**Verdict : aucune enseigne n'est exploitable avec la méthode figée.** Carrefour échoue sur les titres
et les cadres V3 (et le double contrôle OCR rejette 98 % de ses offres) ; Bricoma donne des prix faux.
Cinq enseignes sont bloquées par Cloudflare, une interdit les robots, cinq sont écartées (pas de
catalogue texte).

## 1. Audit des sources (phase 1)

Sondes du 06/12/2026, depuis le poste puis depuis un runner GitHub standard (`ubuntu-latest`), robot
« FidwastafidBot/1.0 (+https://fidwastafid.com) », robots.txt lu avant toute requête, 2 s entre deux
requêtes, plafond de 18 requêtes par enseigne. Les résultats sont **identiques** depuis les deux
lieux : les blocages visent le robot (User-Agent ou score de robot), pas les adresses de centre de données.
Aucun agrégateur, site de deals ni comparateur n'a été interrogé.

| Enseigne | robots.txt | Catalogue | Emplacement | Format | Couche texte | Cadence et dates | Accès |
|---|---|---|---|---|---|---|---|
| Carrefour (Hyper, Market, Express) | 200, autorisé | 7 catalogues en cours | API publique `backend.carrefour.ma/api/catalogues`, PDF sur `assets.carrefour.ma` | PDF | 4 sur 7 (3 republiés en images) | 2 à 3 semaines ; `startDate`/`endDate` dans l'API | Ouvert |
| Bricoma | 200, autorisé | 33 PDF (2022 à 2026) | page « Dépliant » `bricoma.ma/multimedia/index/depliant`, serveur propre | PDF | toutes les pages, prix sur 15 à 60 % | saisonnière (chauffage, déco, été, Aïd, Ramadan) ; date en pied de page, pas toujours | Ouvert |
| Label'Vie | 200 : `User-agent: * Disallow: /` | — | — | — | — | — | **Interdit par robots.txt** |
| Marjane / Marjane Market (ex-Acima) | 403 Cloudflare « Access Restricted » | non lu | `marjane.ma` ; `marjanemall.ma` (ouvert) sans catalogue | — | — | — | **Bloqué** (règle Cloudflare) |
| Atacadao | 403 Cloudflare « Attention Required! » | non lu | `atacadao.ma` | — | — | — | **Bloqué** (score de robot) |
| Acima | 403 Cloudflare « Attention Required! » | non lu | `acima.ma` | — | — | — | **Bloqué** |
| Electroplanet | 403 Cloudflare « Attention Required! » | non lu | `electroplanet.ma` | — | — | — | **Bloqué** |
| Kitea | 403 Cloudflare, `cf-mitigated: challenge` | non lu | brochures PDF sur le même hôte | PDF | — | — | **Bloqué** (défi géré) |
| BIM | 404 (pas de fichier : autorisé) | « SPOT » de la semaine | `bim.ma/Uploads/ma/Files` | images JPG | aucune | hebdomadaire | Ouvert, sans texte |
| Aswak Assalam | 200, autorisé | catalogue mensuel | visionneuse propre `/Import_catalogue/…/mobile/` | images (feuilleteur) | aucune (`textForPages` vide, téléchargement désactivé) | mensuelle | Ouvert, sans texte |
| Cosmos Electro | certificat auto-signé, puis 503 | dernier sur Calaméo (compte 2690337) en 2015 | — | — | — | abandonné | Hors service |
| Biougnach | 200 | aucun catalogue trouvé | application monopage | — | — | — | Sans catalogue |
| Yatout Home | 200 | page de promotions web seulement | — | — | — | — | Sans catalogue |

### Diagnostic des blocages

| Enseigne | Nature | Fournisseur | Autre serveur ? |
|---|---|---|---|
| Marjane | 403 « Access Restricted » dès robots.txt : règle de pare-feu du site (pays, ASN ou robots) | Cloudflare | `marjanemall.ma` ouvert mais sans catalogue ; aucun autre hôte de fichiers trouvé |
| Atacadao, Acima, Electroplanet | 403 « Attention Required! » : blocage Bot Fight Mode / score de robot | Cloudflare | aucun |
| Kitea | défi géré (JavaScript) sur tout l'hôte, PDF compris | Cloudflare | aucun |
| Label'Vie | refus explicite de tous les robots dans robots.txt | Cloudflare (hébergement) | ses enseignes Carrefour passent par `carrefour.ma`, ouvert |

Aucun blocage n'a été contourné : pas d'autre User-Agent, pas de nouvel essai, pas de proxy.

### Reconnaissance officielle du robot (description seulement)

- **Cloudflare « Verified Bots »** : demande par le formulaire du tableau de bord Cloudflare (programme
  « BotBase »). Conditions : robot identifié honnêtement (signature Web Bot Auth, ou adresses publiées et
  DNS inverse), comportement non abusif (robots.txt respecté, cadence raisonnable). Aucun frais mentionné,
  gratuité non confirmée par écrit.
- **Web Bot Auth** : clé Ed25519 publiée au format JWK dans
  `/.well-known/http-message-signatures-directory` de `fidwastafid.com`, requêtes signées (en-têtes
  `Signature-Input` avec `tag="web-bot-auth"`, `Signature` et `Signature-Agent`) ; test public sur
  `crawltest.com/cdn-cgi/web-bot-auth`.
- **Limite** : un robot vérifié n'échappe pas aux règles propres du site (règle WAF, blocage des robots
  d'IA). Marjane (règle explicite) restera fermé ; Atacadao, Acima, Electroplanet et Kitea (score de
  robot) sont les cas où la vérification peut suffire.

## 2. Méthode unique (phase 2)

Figée dans le commit `e8ed387` **avant** l'essai, sans aucun réglage ensuite.

- `acquisition.mjs` : seule partie propre à une enseigne (où sont les PDF, date de fin si la source la
  donne). `methode.py` : aucun nom ni paramètre d'enseigne (vérifié : `grep` des 13 noms, 0 résultat).
- Tri : catalogue exploitable si au moins 80 % des pages portent un prix (`catalogue_sans_texte`,
  `page_sans_prix`).
- Offre : prix promo = nombre au format marocain nettement plus grand que le texte courant, jamais barré
  d'un trait ; prix barré = le plus élevé des nombres voisins plus petits ou barrés, hors prix unitaires ;
  zone = cellule de l'offre (texte, prix, images incluses).
- Titre : texte au-dessus et au-dessous du prix, sans prix, unités ni mentions promo (`titre_absent`).
- Double contrôle : EasyOCR sur le rendu 300 dpi du bloc de prix, sans transmettre les valeurs ; écart
  sur le promo ou le barré → `prix_discordant` ; plus de 10 % par catalogue → `catalogue_incoherent`.
- Règles du pipeline appliquées sans copie : SEUIL-1 (`evaluerRemise`, branche `seuil-1`), CLS-1
  (`mapCategorie`), exclusions (`termeExclu`). Offres sans prix barré comptées à part.
- Visuels V1 (photo incluse, sous conditions), V2 (carré 40 % de page ou 1,5 × zone, 200 dpi, JPEG 80),
  V3 (page 150 dpi, cadre 6 px `#F2C14E` arrondi, reste assombri à 35 %, JPEG 80).
- Date de fin : source (API Carrefour), sinon texte du PDF (`date_fin_absente`).

## 3. Jeux d'essai (phase 3)

| Jeu | Pages | Offres vraies | Avec prix barré |
|---|---|---|---|
| Neuf Carrefour (tybc3a 2, 4, 7, 12, 14, 18, 19 ; omrkmz 4, 6 ; qt10e4 2), jamais utilisées par P-0 ni P-0b | 10 | 214 au total (jeu neuf) | 117 (jeu neuf) |
| Neuf Bricoma (chauffage 2026 : 2, 4 à 8 ; décoration : 4, 6, 9, 10) | 10 | | |
| Non-régression P-0 et P-0b (pages avec texte : omrkmz, tybc3a, zzcuxp) | 20 | reprises de `p0/verite*.json` | |

Vérité du jeu neuf établie à la main avant l'essai (`scripts/audit/pgen/verite.json`), relue deux fois :
rendu 150/300 dpi, puis confrontation à la couche texte. yj3yv3 et rq8133 (P-0) sont aujourd'hui publiés
sans couche texte : hors jeu.

Essai : 12 catalogues passés en entier (186 pages), run GitHub 47650598420, 12:40–12:53 UTC.

## 4. Mesures (phase 4)

### Résultat de la méthode figée

| Mesure | Carrefour | Bricoma |
|---|---|---|
| Tri : catalogues avec texte exploitable | 4 sur 7 (90 à 100 % des pages) ; 3 sans texte | 5 sur 5 (90 à 100 %) |
| Offres détectées / sans prix barré | 422 / 165 | 426 / 290 |
| `prix_discordant` (OCR) | 98 à 100 % des offres à barré → 4 catalogues `catalogue_incoherent` | 38 à 68 % → 5 catalogues `catalogue_incoherent` |
| Offres retenues sur pages mesurées | 4 | 9 |
| Prix justes / faux | 4 / **0** | 4 / **5** |
| Titres justes / incomplets / faux | 3 / 0 / 1 | 0 / 0 / 4 |
| V3 justes / faux (règle automatique) | 1 / 3 | 4 / 0 |
| V1 produites | 1 | 12 |
| Offres publiables | **0** | **0** |
| Temps moyen par page | 7,0 s | 6,1 s |
| Catalogue le plus long | 107 s | 146 s |

Cause du rejet OCR (relevée dans `resultats-essai.json`) : EasyOCR lit les centimes en exposant de
Carrefour comme « 26'95 » ou « 29 50 » et perd la virgule des prix barrés (« 3895 » pour 38,95). La
méthode lisait juste ; le double contrôle, tel que spécifié, ne sait pas relire cette typographie.

### Diagnostic sans le double contrôle (information, pas le verdict)

Même résultat de la méthode, en ignorant `prix_discordant` et le garde-fou (`mesures-diagnostic.json`) :

| Mesure | Carrefour | Bricoma |
|---|---|---|
| Offres retenues mesurées | 244 | 28 |
| Prix justes / faux | 240 / **4** | 11 / **17** |
| Rappel des prix barrés vrais | 96 % | 32 % |
| Titres justes / incomplets / faux | 87,5 % / 5,4 % / 7,1 % | 18 % / 0 / 82 % |
| V3 faux (règle automatique) | 24 % (71 % sur le jeu neuf) | 9 % |
| Publiables (SEUIL-1, exclusions, catalogue en cours) | 105 | 7 |
| Part d'« Autre » (CLS-1) | 79 % | 86 % |
| Exclus alcool ou porc | 6 | 0 |

Les 4 prix faux Carrefour : un barré pris dans une date (« 29 novembre »), deux barrés voisins d'une
autre offre, un nombre arabe. Les prix faux Bricoma : centimes imprimés séparément (« 11 » + « ,50 »)
et prix barrés pris dans les mentions de crédit ou de dimension.

Contrôle visuel des V3 par ouverture des images : les cadres entourent le libellé et le prix mais
rarement la photo du produit (Carrefour) et débordent sur l'offre voisine (Bricoma page 10) ; la
règle automatique de `mesurer.mjs` est trop indulgente. Les V2 sont lisibles et centrées sur l'offre.

### Coûts mensuels projetés

| Poste | Carrefour | Bricoma | Total |
|---|---|---|---|
| Minutes de runner (≈ 2 vagues/mois Carrefour, 1 brochure/mois Bricoma, installation 45 s) | ≈ 10 min | ≈ 4 min | ≈ 15 min |
| Stockage des visuels (≈ 0,6 Mo par offre retenue, V3 pleine page) | 0 (méthode figée) ; ≈ 130 Mo au diagnostic | 0 | 0 à 130 Mo |
| Offres publiables par mois | 0 (≈ 210 au diagnostic) | 0 (≈ 7 au diagnostic, prix non fiables) | 0 |
| Frais | 0 | 0 | 0 |

## 5. Verdict (phase 5)

Critères fixés d'avance, méthode figée :

| Critère | Carrefour | Bricoma |
|---|---|---|
| 1. Zéro prix faux | ✅ 0 sur 4 (❌ 4 sur 244 au diagnostic) | ❌ 5 sur 9 |
| 2. Titres faux < 2 % et justes ≥ 90 % | ❌ 25 % faux, 75 % justes | ❌ 100 % faux |
| 3. V3 faux < 5 % et V1 fausse = 0 | ❌ 3 sur 4 | ❌ (contrôle visuel) |
| 4. Zéro paramètre d'enseigne dans l'extraction | ✅ | ✅ |
| 5. Zéro frais et moins de 2 h par catalogue | ✅ (107 s au plus) | ✅ (146 s au plus) |

| Enseigne | Statut | Piste |
|---|---|---|
| Carrefour (Hyper, Market, Express) | Écartée (méthode) | source ouverte et datée : la plus proche du seuil |
| Bricoma | Écartée (méthode) | source ouverte ; une seule brochure en cours (chauffage, fin 31/12/2026) |
| Marjane / Marjane Market | Bloquée | règle WAF propre au site : contact direct avec l'enseigne |
| Atacadao, Acima, Electroplanet, Kitea | Bloquées | Web Bot Auth + demande « Verified Bots » Cloudflare, ou contact |
| Label'Vie | Bloquée (robots.txt) | contact ; ses catalogues Carrefour passent déjà par carrefour.ma |
| BIM, Aswak Assalam | Écartées | catalogues en images uniquement (OCR complet hors périmètre) |
| Cosmos Electro, Biougnach, Yatout Home | Écartées | pas de catalogue en ligne |

**Concession la plus proche (non mise en œuvre)** : pour Carrefour seulement, remplacer le double
contrôle EasyOCR par une seconde lecture de la couche texte par un extracteur indépendant (pdftotext
contre PyMuPDF), ne retenir que les prix barrés barrés d'un trait dessiné ou suivis d'une devise, et
borner la zone V3 à la cellule complète de l'offre (photo comprise). À valider par un nouvel essai figé
sur un jeu neuf ; les critères 1 à 3 restent inchangés.

## Fichiers

`scripts/audit/pgen/` : `sonder.mjs`, `enseignes.json`, `acquisition.mjs`, `couche.sh`, `rendu.py`,
`spec-rendu.json`, `methode.py`, `verite.json`, `mesurer.mjs`, `spec-essai.json`, `resultats-essai.json`,
`mesures.json`, `mesures-diagnostic.json`, `exemples/` (6 visuels joints au commentaire de la PR).
