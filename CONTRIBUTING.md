# Contribuer à Fidwastafid

Les règles complètes sont dans `docs/CONTRAT-V1.md` (souverain) et dans la skill de projet `.claude/skills/fidwastafid-regles/SKILL.md`. Ce fichier les résume ; en cas d'écart, ces deux sources font foi.

## Avant le code

| Règle | Détail |
|---|---|
| Amendement d'abord | Tout changement de règle est d'abord amendé dans `docs/CONTRAT-V1.md` (numéro = dernier + 1), puis ajouté à `docs/decisions/INDEX.md`, dans la même PR ou avant le code |
| Faits d'abord | Logs, base, requêtes réelles avant tout diagnostic |
| Essais | Critères fixés avant, code figé dans un commit avant de lancer, aucun réglage après avoir vu les résultats ; ce qui tournera dans le pipeline est testé depuis un runner GitHub |

## Branches et commits

| Élément | Convention |
|---|---|
| Branches | `feat/`, `fix/`, `docs/`, `audit/`, `ops/`, `chore/`, `ci/` suivis du nom du lot en minuscules (ex. `feat/bot-1a`) |
| Mise à jour de SUIVI | Petite PR séparée `docs/suivi-<lot>` |
| Commits | Conventional Commits : type anglais (`feat`, `fix`, `docs`, `ci`, `test`, `chore`, `perf`), sujet en français, portée entre parenthèses (ex. `feat(pipeline): ...`) |
| Nommage du code | Domaine métier en français (`purger-images.mjs`, `jourMaroc`) ; noms techniques imposés par les outils conservés |

## Pull requests

| Règle | Détail |
|---|---|
| Essais sur le poste d'abord | `bash ops/essais/local.sh`, puis un seul envoi quand tout est vert ; GitHub fait un passage complet, seule preuve qui autorise une fusion |
| Brouillon, puis prête | En brouillon : essais rapides. Image du site, base et Caddy ne tournent qu'à « prête à relire » (ou `gh workflow run ci.yml --ref <branche>`) ; la fusion est impossible sans eux. Règle : `.github/scripts/choisir-essais.mjs` |
| CI verte | Aucune fusion avec un contrôle rouge ; tout échec arrête l'enchaînement |
| Fusion | Par commit de fusion, jamais par squash ni rebase, et seulement sur demande explicite |
| Interfaces | Toute modification du site ou de l'admin : aperçu Vercel et contrôle visuel du propriétaire avant fusion |
| Textes visibles | Aucun texte visible par les visiteurs sans validation mot pour mot du propriétaire ; un texte non fourni est masqué et signalé, jamais inventé |
| Pas d'étape manuelle | Règles automatiques testées ; jamais de liste à valider à la main |

## Collecte

| Règle | Détail |
|---|---|
| Robot déclaré | User-Agent `FidwastafidBot/1.0 (+https://fidwastafid.com/robot)`, robots.txt lu avant toute requête |
| Aucun contournement | Blocage = source suspendue et alerte ; ni proxy, ni IP résidentielle, ni changement de User-Agent |
| Sites exclus | Aucune requête vers un site concurrent (sites de deals ou comparateurs) |
| Contenu | Seuil de remise et plafonds fixés par le contrat ; aucun produit lié à l'alcool ou au porc ; produit épuisé jamais inséré ; prix barré gonflé rejeté |
| Pipeline | Aucune modification la veille d'un contrôle de premier run ; aucun run manuel sans demande explicite |

## Base de données

| Règle | Détail |
|---|---|
| Migrations | Fichiers numérotés dans `packages/db/migrations` |
| Connexion | Port 5432 (session), jamais 6543 |
| RLS | Activée sur toute nouvelle table, dans la même migration (contrôlé en CI) |

## Coûts et secrets

| Règle | Détail |
|---|---|
| Zéro frais | Aucune API, aucun service ni modèle d'IA payant sans accord explicite du propriétaire |
| Secrets | Jamais dans le dépôt ; noms des variables dans `.env.example` |
| Aucun repli silencieux | Tout échec remonte explicitement (alerte Discord, rapport) |
