# Polices du site (POLICES-1)

Les polices sont dans le dépôt : la construction de l'image ne télécharge plus rien (ni `fonts.googleapis.com`, ni `fonts.gstatic.com`).
Les modules `src/app/polices-base.ts`, `src/app/polices.ts` et `src/app/ar/polices.ts` les chargent avec `next/font/local`.
Un contrôle de CI (`tests/policesLocales.ts`, lancé par `pnpm test`) échoue si le chargeur Google de `next/font` réapparaît dans le code,
si un fichier de ce dossier n'est pas décrit ici avec son SHA-256 exact, ou si un chemin cité par un module n'existe pas.

## Source

| Élément | Valeur |
|---|---|
| Origine | Google Fonts, fichiers woff2 que le chargeur Google de `next/font` (Next.js 15.5.29) téléchargeait à chaque construction |
| Récupération | construction de `main` (`ec141eb`) le 21/12/2026, fichiers copiés tels quels depuis `.next/static/media`, sans aucune modification |
| Versions | Anton 2.116 ; Alexandria 5.100 ; IBM Plex Sans Arabic 1.101 ; Scheherazade New 4.500 (champ « version » de la table `name` de chaque fichier) |
| Licence | SIL Open Font License 1.1 pour les quatre familles : `OFL-<famille>.txt` (la ligne de copyright est celle de la table `name` des fichiers) |

## Fichiers

| Famille | Sous-ensemble | Graisse | Fichier | Octets | Version | SHA-256 |
|---|---|---|---|---|---|---|
| Alexandria | arabic | 600, 700, 800 (fichier unique à axe de graisse) | `alexandria-arabic.woff2` | 31188 | Version 5.100 | `ef0ea68f2c0a45efe1a6fa5a63bdf8d95429cdbc741fa77e597119c66b02b894` |
| Alexandria | latin-ext | 600, 700, 800 (fichier unique à axe de graisse) | `alexandria-latin-ext.woff2` | 28384 | Version 5.100 | `bd327a51636577e24a7168512d2df11db2275ac141cc2f1fc8f0c1765ecc3d86` |
| Alexandria | latin | 600, 700, 800 (fichier unique à axe de graisse) | `alexandria-latin.woff2` | 30128 | Version 5.100 | `3c87a4fbe5f104fdc9ed5e3636d07aaa8336da7981e4dfbefcfd6a6f41ef1895` |
| Alexandria | vietnamese | 600, 700, 800 (fichier unique à axe de graisse) | `alexandria-vietnamese.woff2` | 10760 | Version 5.100 | `f2aae11fe5c691a261f0494f8d3b8d9c7a7f6378e1ac3f8dd34f637f9fa07856` |
| Anton | latin | 400 | `anton-latin-400.woff2` | 12004 | Version 2.116 | `23aab0b2692a0c89eb7997d3c7cf5bda41276d6cd4ab6cc0edc3edfcece32b09` |
| Anton | latin-ext | 400 | `anton-latin-ext-400.woff2` | 21296 | Version 2.116 | `ae1a8ac1c2899a66eed47a851201bb78a56664bf8da6d34a9ee226582d15ac19` |
| Anton | vietnamese | 400 | `anton-vietnamese-400.woff2` | 5188 | Version 2.116 | `889f979804fc6c2ddb3c9577805caf156bfd092a5b6e58d680535d65267b933e` |
| IBM Plex Sans Arabic | arabic | 400 | `ibm-plex-sans-arabic-arabic-400.woff2` | 33512 | Version 1.101 | `4ed189e8653e9303ec1e1448a6025f838ecd19fe4a5f4f7889b8394b3c5378fb` |
| IBM Plex Sans Arabic | arabic | 600 | `ibm-plex-sans-arabic-arabic-600.woff2` | 35884 | Version 1.101 | `0ccee44455f545eb6b4083f77e5d15e7c9cd514007870167c8c69d1ba7631e26` |
| IBM Plex Sans Arabic | arabic | 700 | `ibm-plex-sans-arabic-arabic-700.woff2` | 33628 | Version 1.101 | `c6e0419cba62fba9e573686eaa1b503cae2f332e4ab1b0acff5cde599dee5d7a` |
| IBM Plex Sans Arabic | cyrillic | 400 | `ibm-plex-sans-arabic-cyrillic-400.woff2` | 732 | Version 1.101 | `5c9741e33dad3a2ea5ca6394b2a47183912d9fd935551c7be41025359ff29173` |
| IBM Plex Sans Arabic | cyrillic | 600 | `ibm-plex-sans-arabic-cyrillic-600.woff2` | 712 | Version 1.101 | `d02babf28f675a50e4e2392119095a157a59d59b116384ecc4c8fd9cf949ebd0` |
| IBM Plex Sans Arabic | cyrillic | 700 | `ibm-plex-sans-arabic-cyrillic-700.woff2` | 736 | Version 1.101 | `8927966971938a5d3b82ae78df9f48ef092b9cbc4592340aa690da071860c81d` |
| IBM Plex Sans Arabic | latin | 400 | `ibm-plex-sans-arabic-latin-400.woff2` | 13944 | Version 1.101 | `4a917a99a5b6acbe3b56887d1a8396fcd7d2112e0e4796f252c0859106679153` |
| IBM Plex Sans Arabic | latin | 600 | `ibm-plex-sans-arabic-latin-600.woff2` | 15092 | Version 1.101 | `08b108227ae9cd53d2b8e9fc442e06a1f4884e5cf2d26c9216ec386227de74fd` |
| IBM Plex Sans Arabic | latin | 700 | `ibm-plex-sans-arabic-latin-700.woff2` | 14208 | Version 1.101 | `1b848320d4a6ae56cec60b521703b649a677d9ab70be2dfa0fe43088efa50073` |
| IBM Plex Sans Arabic | latin-ext | 400 | `ibm-plex-sans-arabic-latin-ext-400.woff2` | 3908 | Version 1.101 | `1943ec196b3bc10d7fbba7a7ddf64377dc83ea09185094ee1e7cc323d051c5cb` |
| IBM Plex Sans Arabic | latin-ext | 600 | `ibm-plex-sans-arabic-latin-ext-600.woff2` | 3908 | Version 1.101 | `d5cc998662aa00718e478fa5dde0a21f8382b46dd2d9bd5ccc6767c4daf33182` |
| IBM Plex Sans Arabic | latin-ext | 700 | `ibm-plex-sans-arabic-latin-ext-700.woff2` | 3848 | Version 1.101 | `503aac7b4b3319c1fbd73b2092104af7356eedac3e60383a38682709d82665fa` |
| Scheherazade New | arabic | 400 | `scheherazade-new-arabic-400.woff2` | 79168 | Version 4.500 | `b344c349d55712493f3ed173f04e3a493c459cd9c40196c5129fb52336f9b717` |
| Scheherazade New | arabic | 700 | `scheherazade-new-arabic-700.woff2` | 89488 | Version 4.500 | `8fa3c746805c27aa2f3bce8a82a16349f354125460a15d3b21d7f228a1467eab` |
| Scheherazade New | latin | 400 | `scheherazade-new-latin-400.woff2` | 13864 | Version 4.500 | `cc4abcfa9d5d7477fb16adc3b7a4233fb4a8ff9571cfa52dd20e7444437d5271` |
| Scheherazade New | latin | 700 | `scheherazade-new-latin-700.woff2` | 13108 | Version 4.500 | `4be03104d6454d1269191892fa7d338fb73c20284d6436a36a33aff1e4c635ec` |
| Scheherazade New | latin-ext | 400 | `scheherazade-new-latin-ext-400.woff2` | 2176 | Version 4.500 | `393f91e0beed16a1745828d3c74a94ec0f9b546a3b6e21ce5e948334c2541d6f` |
| Scheherazade New | latin-ext | 700 | `scheherazade-new-latin-ext-700.woff2` | 2168 | Version 4.500 | `dec5c60d4f82da7fbb3152e86cbd78bfc4fd387fa9fa9af987230c6cece47368` |

Total : 25 fichiers, 499 032 octets. Alexandria est une police à axe de graisse : un seul fichier par sous-ensemble sert les graisses 600, 700 et 800.

## Montage (rendu identique à l'ancien chargement Google)

Google servait chaque famille en plusieurs `@font-face` par sous-ensemble (arabe, vietnamien, latin étendu, latin, et cyrillique pour IBM Plex), chacun avec
sa plage Unicode ; le navigateur ne télécharge que les fichiers dont il a besoin. `next/font/local` ne sait poser une plage Unicode que pour tout
l'appel : il y a donc **un appel par sous-ensemble** (14 appels, 33 `@font-face`), dont les plages sont recopiées à l'identique de la construction
précédente par un script (next/font exige des littéraux). Chaque famille réunit ses sous-ensembles dans une variable CSS (`globals.css`, `ar.css`),
**du dernier sous-ensemble déclaré au premier** (quand deux plages se recouvrent, le dernier `@font-face` l'emportait), suivie de la police de repli ajustée
(`… Fallback`, mêmes valeurs `ascent-override`, `descent-override`, `size-adjust` que celles calculées jadis par next/font). Réglages conservés :

| Famille | Graisses | Affichage | Préchargement | Repli ajusté | Variable ou classe |
|---|---|---|---|---|---|
| Scheherazade New | 400, 700 | swap | oui, sous-ensemble arabe seulement | oui (Times New Roman) | `--font-scheherazade` |
| Anton | 400 | swap | non | oui (Arial) | classe `police-anton` |
| Alexandria | 600, 700, 800 | swap | non | oui (Arial) | `--ar-police-titre` |
| IBM Plex Sans Arabic | 400, 600, 700 | swap | non | oui (Arial) | `--ar-police-texte` |

## Remplacer ou ajouter une police

1. Déposer le fichier woff2 ici, avec la licence de sa famille.
2. Ajouter sa ligne au tableau ci-dessus (taille et SHA-256 : `sha256sum fichier.woff2`).
3. Déclarer l'appel `next/font/local` dans le module concerné, puis lancer `pnpm --filter @fidwastafid/web test`.
