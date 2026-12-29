# BOT-1 — Dossier de demande « Verified Bots » (Cloudflare)

Préparé le 06/12/2026 (lot BOT-1, 45ᵉ amendement). **Rien n'a été envoyé.** Ce dossier sert le jour où
la demande est déposée.

Sources lues (developers.cloudflare.com uniquement) :

- Web Bot Auth : <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>
  (mise à jour le 08/10/2026) ;
- Verified bots : <https://developers.cloudflare.com/bots/concepts/bot/verified-bots/> (12/11/2026) ;
  l'adresse « policy » renvoie au même contenu ;
- BotBase : <https://developers.cloudflare.com/bots/botbase/> (08/10/2026).

## Prérequis

| Prérequis | Constat | Conséquence |
|---|---|---|
| Compte Cloudflare | La demande se fait depuis le tableau de bord : « Log in to the Cloudflare dashboard, and select your account and domain ». | fidwastafid.com est servi par Vercel, pas par Cloudflare : il faut un compte Cloudflare (gratuit) au nom de Fidwastafid. Le rattachement d'un domaine n'est pas décrit comme obligatoire. |
| Accès au formulaire | Formulaire accessible depuis le tableau de bord Cloudflare, **BotBase > Submission form**, avec un compte gratuit (indication de Kamel, lot BOT-1 reprise). La documentation cite aussi « Manage Account > Configurations > Bot Submission Form » (page Web Bot Auth). | Chemin retenu : BotBase > Submission form, compte gratuit. |
| Frais | Aucun frais mentionné ; un compte gratuit suffit. | Zéro frais. |
| Identification honnête | Signature Web Bot Auth, ou liste d'adresses IP publiée avec un User-Agent stable, ou DNS inverse. | Remplie par la signature (les runners GitHub n'ont pas d'adresses propres). |
| Comportement non abusif | Respect de robots.txt et des directives d'exploration, rythme raisonnable, aucun contournement constaté. | Rempli : robots.txt respecté, blocages jamais contournés, au plus une requête par seconde sur un même site. |
| Répertoire de clés | `/.well-known/http-message-signatures-directory` en HTTPS, `application/http-message-signatures-directory+json`, réponse signée. | Livré par la PR BOT-1a ; en ligne sur fidwastafid.com après sa fusion seulement. |

## Champs du formulaire

La documentation ne nomme que trois champs (« Verification Method », « Validation Instructions » et les
User-Agents avec leur motif). Les autres valeurs ci-dessous sont prêtes au cas où le formulaire les
demande ; elles ne sont pas décrites par la documentation.

| Champ | Décrit par la doc | Valeur proposée |
|---|---|---|
| Verification Method | oui | Request Signature (Web Bot Auth) |
| Validation Instructions (URL du répertoire de clés) | oui | `https://fidwastafid.com/.well-known/http-message-signatures-directory` |
| User-Agent et motif | oui (facultatif) | `FidwastafidBot/1.0 (+https://fidwastafid.com/robot)` ; motif `FidwastafidBot` |
| Nom du robot | non | FidwastafidBot |
| URL de documentation | non | `https://fidwastafid.com/robot` |
| Catégorie | catégories listées | « Data Collection » (taxonomie actuelle) ; « Aggregator » dans les catégories historiques |
| Accès | Direct ou Intermediary (depuis le 01/07/2026) | Direct : un seul opérateur, Fidwastafid |
| Comportement vis-à-vis de robots.txt | non | robots.txt lu avant toute requête, redirections comprises ; chemin interdit jamais lu ; robots.txt en 401, 403, 429 ou 5xx = rien n'est lu sur le site ; règle `User-agent: FidwastafidBot` reconnue |
| Rythme | non | La collecte a lieu une fois par jour. Le dimanche, une lecture supplémentaire met à jour la liste des rayons d'une enseigne. Il ne dépasse pas une requête par seconde sur un même site. Si votre fichier robots.txt indique un délai Crawl-delay plus long, il l'applique. Délais plus longs conservés pour certaines sources (2 s pour Bringo et Kiabi). |
| Sites visités | non | Sites des enseignes marocaines référencées : bringo.ma, inwi.ma, universparadiscount.ma, kiabi.ma, backend.carrefour.ma (et ses PDF de catalogues), ab-maroc.com, aswakassalam.com, biougnach.ma |
| Blocage | non | Au premier refus (401, 403 ou vérification anti-robot), il arrête ses requêtes sur le site jusqu'à la prochaine lecture programmée. Il ne contourne aucun blocage. En cas d'erreur temporaire (429 ou 503), il attend en entier le délai Retry-After demandé, ou 10 secondes si aucun délai n'est indiqué, puis réessaie. Une requête est réessayée deux fois au plus. Si l'erreur persiste, ou si l'attente demandée dépasse le temps disponible, il laisse le site jusqu'à la prochaine lecture programmée. Les autres erreurs ne sont pas réessayées, sauf un fichier robots.txt sans réponse, comme indiqué plus haut. |
| Contact | non | contact@fidwastafid.com |

## Rythme

La page /robot indique « ne dépasse pas une requête par seconde sur un même site ». Le client commun
(`apps/pipeline/robots.mjs`) impose ce délai minimal d'une seconde entre deux envois vers un même hôte,
même en parallèle, pour tous les émetteurs du pipeline ; deux sites différents ne s'attendent pas. Les
délais plus longs déjà fixés pour une source restent inchangés (45ᵉ amendement).

## Dépôt

Ordre prévu : fusion de BOT-1a (répertoire de clés et page /robot en ligne), puis de BOT-1b (requêtes
signées), puis dépôt de la demande depuis le tableau de bord Cloudflare, BotBase > Submission form.

## Après acceptation

Les sites qui bloquent le robot par un score de robot (Atacadao, Acima, Electroplanet, Kitea) peuvent le
laisser passer ; une règle propre au site (cas de Marjane) continue de s'appliquer. Aucune source n'est
réactivée sans un lot dédié et la lecture de son robots.txt.
