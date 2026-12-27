# Passage de Next.js 15.5.31 à 16.5.3 : étude (SEC-AUTO-2)

Étude du 27/12/2026, dans des conteneurs jetables, sur le code de la branche `ops/sec-auto-2`. Rien n'est fusionné, la production n'est pas touchée.
Échéance (registre) : 20/01/2027, en ligne visé le 09/01/2027. Fin des correctifs de la 15 : 31/01/2027 (https://nextjs.org/support-policy).

## Résultat

Le site se construit et fonctionne avec la 16 après deux corrections obligatoires (une ligne chacune ou presque). Les pages ont le même texte.

| Mesure | Résultat |
|---|---|
| Installation (pnpm, Better Auth 1.7.30, React 19.2.8) | réussie ; Better Auth déclare Next 16 compatible |
| Erreurs de types | 1 (`cacheDonnees.ts`) |
| Erreurs de forme (eslint) | 0 |
| `next build` sans rien changer | échec : réglage webpack présent, Turbopack par défaut |
| `next build --webpack` après correction de `revalidateTag` | réussi |
| Turbopack | échec : les imports internes « .js » vers des fichiers « .ts » ne sont pas résolus |
| Essais du site | 25 sur 26 ; le dernier échoue à cause de son montage, pas du site |
| 36 adresses comparées entre la 15 et la 16 (même base) | mêmes codes, même CSP, même nombre de caractères de texte partout |
| Navigateur (accueil, tri, connexion) | page active, polices chargées, aucune erreur dans la console |

## Ce qui casse

| Sujet | Constat | Correction | Bloquant |
|---|---|---|---|
| Webpack personnalisé | la construction s'arrête d'elle-même | `next build --webpack` dans `apps/web/package.json` | oui |
| Cache | `revalidateTag(tag)` exige un second argument | `revalidateTag(tag, { expire: 0 })` : purge immédiate, comme aujourd'hui | oui |
| CSP à nonce, page 404 | **la page « introuvable » est fabriquée à la construction : 0 script sur 11 porte le nonce, le navigateur les bloquerait tous** | rendu à la demande (`await connection()` dans la mise en page) : 7 scripts sur 7 avec le bon nonce, vérifié | oui |
| Middleware | nom abandonné, encore accepté avec un avertissement | renommer en `proxy.ts` (et deux essais) : essayé, réussi | non |
| Images générées (`/icon`, `/icon-512`, `/apple-icon`, `/opengraph-image`) | durée de cache d'un an remplacée par « à revalider » | en-tête à remettre dans `next.config.ts`, ou à accepter | non, à décider |
| Essai `middlewareMatcher` | « AsyncLocalStorage » absent hors de Next | une ligne de préparation dans l'essai | non |
| Polices, images des deals, `sharp`, sortie « standalone » | aucun écart | aucune | non |
| Better Auth | version compatible, pages de compte affichées | connexion réelle à prouver en recette | à prouver |
| Turbopack | plus de 100 imports à changer | chantier à part, sans échéance : webpack reste disponible dans la 16 | non |

Non prouvé ici : connexion, inscription et réinitialisation complètes ; purge du cache après une modification ; image Docker finale (Alpine)
et analyse Trivy ; charge. Ces points sont dans le plan.

## Estimation

| Partie | Taille |
|---|---|
| Code | 5 à 8 fichiers, moins de 40 lignes |
| Essais | 3 fichiers à adapter, 1 à ajouter : « toute page, 404 comprise, a ses scripts avec le nonce » |
| Travail | un lot court, sans migration de base ni texte visible |

## Plan

1. Branche `deps/next-16` : version, `--webpack`, `revalidateTag`, 404 à la demande, `proxy.ts`, essais. Essais locaux complets.
2. Recette : connexion, inscription, mot de passe oublié, vote, commentaire, envoi d'une photo, administration, page 404, purge du cache.
3. Contrôle visuel de Kamel, puis fusion un jour sans contrôle de collecte.
4. Installation par le déploiement habituel, avec son contrôle de santé et son retour automatique.
5. Registre et `dependabot.yml` mis à jour dans la même PR.

## Retour arrière

- Avant fusion : fermer la branche.
- Après mise en ligne : l'image précédente reste sur le serveur ; retour automatique si la santé échoue, manuel sinon, puis PR « revert ».
- Aucune donnée ni aucun format de cookie n'est changé. Le cache du site peut être vidé sans perte.
- La 15.5 reçoit des correctifs jusqu'au 31/01/2027 : un retour est possible jusque-là, pas après.
