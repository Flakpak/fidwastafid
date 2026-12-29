# ops/vps — socle du serveur (SOCLE-1)

Provisionnement idempotent du serveur Debian 13 (OVH VPS-2). Aucun secret dans ce dossier.

| Fichier | Rôle |
|---|---|
| `provision.sh` | installe et règle le serveur, par fonctions (`socle_*`) ; `--fonction <nom>`, `--retirer-initial` |
| `verifier.sh` | preuves (`PREUVE|nom|OK/KO|détail`) ; `--sondes-demarrer` / `--sondes-arreter` pour le scan externe |
| `bin/fws-appliquer` | seul point d'entrée privilégié : `fws-appliquer <commit de main>` ou `--secret <nom>` (valeur sur l'entrée standard) |
| `bin/fws-verifier` | lance `verifier.sh` figé dans `/opt/fidwastafid/ops` (options : `--lynis`, `--derive`, `--derive-reference`, `--sante-test`, `--sondes-demarrer`, `--sondes-arreter`) |
| `bin/fws-sante`, `fws-derive`, `fws-cloudflare-maj`, `fws-alerte` | supervision (minuteries systemd), mise à jour des plages Cloudflare, message Discord |
| `etc/` | configuration : nftables (table `inet fws`), sudoers, sshd, Docker, journald, auditd, sysctl |
| `systemd/` | unités et minuteries |

Règles : jamais de `flush ruleset` ; port 22 uniquement sur `tailscale0` ; 443 uniquement depuis les plages Cloudflare ;
`kamel` n'a sudo que pour `fws-appliquer` et `fws-verifier`. La CI (`ops-vps.yml`, appelé par `ci.yml`) lance shellcheck, `nft -c`, `visudo -c`, `sshd -t`. Les mêmes essais sur le poste : `bash ops/essais/local.sh`.
Détails d'exploitation : DEX (hors dépôt).
# SITE-1 (15/12/2026) : voir aussi etc/compose-fws.yml, etc/Caddyfile-fws, bin/fws-deployer, bin/fws-maintenance — le fonctionnement est décrit au DAT §12 et au DEX §9-§11 (hors dépôt).

# REC-1 (15/12/2026) : recette sur le serveur — pile Compose séparée `fws-recette` (`etc/compose-recette.yml`), servie sur l'adresse Tailscale, port 8444 (`etc/Caddyfile-fws`, `etc/nftables-fws.conf`).
# Commandes (sudo, par `fws-appliquer`) : `--recette-charger` (copie anonymisée de la production), `--recette-deployer <branche>` (image signée de la branche, construite à la demande : `gh workflow run recette-image.yml --ref <branche>`), `--recette-arreter`.
# Scripts : `bin/fws-recette-charger`, `bin/fws-recette-deployer`, `bin/fws-recette-arreter`, `bin/fws-recette-commun` ; SQL : `etc/recette-*.sql`. Preuves : `fws-verifier --recette`. Le fonctionnement est décrit au DAT §12.10 et au DEX §11.11 (hors dépôt).

## Caddy (CADDY-1, 20/12/2026)
Image : `caddy:2.11.9-alpine` épinglée par condensat dans `etc/compose-fws.yml` (service `caddy`). C'est l'unique définition de la version ;
la CI la lit avec `ci/caddy-image.sh`. Essai : `ci/caddy-essai.sh <image> [strict|rapport]` (vrai Caddyfile, certificats fabriqués, faux site) ;
coupure : `ci/caddy-coupure.sh <image ancienne>`. Workflow : `caddy-essai.yml`. Installation et retour arrière : voir la PR CADDY-1.

## Correctifs de sécurité automatiques (SEC-AUTO-1, amendement 62)
Depuis ce lot, la version de Caddy est définie dans `ops/caddy/version.env` (série, plancher, image d'amorçage épinglée) ; `etc/compose-fws.yml`
utilise l'étiquette locale `fws-caddy:actuel` (`pull_policy: never`) que déplace `bin/fws-caddy-deployer` (minuterie de 10 minutes : signature
cosign de `caddy-image.yml` sur `main`, configuration validée avant l'arrêt, santé 443, retour arrière `fws-caddy:precedent`, Discord).
Fenêtres interdites : `ops/securite/fenetres.sh` (installé en `/usr/local/lib/fws-fenetres`). Analyse quotidienne : `securite-quotidienne.yml`,
déclenchée par le serveur à 09:17 UTC (`fws-taches securite`), cron GitHub en secours
(décisions testées : `ops/securite/tests/`). PostgreSQL : analyse et alerte seulement. Essais : `ci/caddy-deployer-test.sh`.

### Redémarrage de Caddy et raison d'un refus (CADDY-4)
- `provision.sh` ne redémarre Caddy que si ce qu'il a lu à son dernier démarrage a changé : image, Compose, Caddyfile, certificat, clé,
  autorité Cloudflare. Empreintes dans `/var/lib/fidwastafid/caddy-empreinte` (root, 0600), notées par celui qui démarre Caddy
  (`provision.sh` ou `fws-caddy-deployer`, fonctions de `bin/fws-caddy-commun`). Empreinte absente ou douteuse, conteneur arrêté ou démarré
  par autre chose (redémarrage du serveur, mise à jour de Docker) : Caddy redémarre une fois.
- Refus d'une image : le message Discord dit si c'est l'image ou la configuration ; la raison donnée par Caddy est dans
  `fws-verifier --logs-site`, sans secret. Le refus est réessayé quand le déployeur, la configuration ou les certificats ont changé.
- Pas de rechargement à chaud : `caddy reload` demande l'interface d'administration, désactivée. Le signal USR1 marche sans elle, mais le
  conteneur garde l'ancien fichier (`install` crée un nouveau fichier, le montage suit l'ancien) et annonce pourtant un succès.
- Essai : `ci/caddy-empreinte-test.sh [image]` (vrais `fws-appliquer`, `provision.sh`, déployeur et conteneurs, machine jetable).

## Sonde du site (APRES-BASCULE-1)
`bin/fws-sonde-site` (`fws-sonde-site.timer`, toutes les 5 minutes) ouvre `https://fidwastafid.com` et `/api/sante` par Cloudflare, puis envoie un
signal à Healthchecks.io (secret `hc-site`). Site en échec deux fois de suite, ou maintenance de plus de 2 heures : aucun signal, c'est
Healthchecks.io qui alerte. Preuves : `fws-verifier --site` (`site_sonde`) et `--secrets`. Essai : `ci/sonde-test.sh`.

## Changement d'image de la base, avec retour automatique (PG-RETOUR)
`fws-base demarrer` (donc `fws-appliquer`) : même condensat, rien ne redémarre. Condensat nouveau (`bin/fws-base-image`) :

| Étape | Si elle échoue |
|---|---|
| Fenêtre interdite, sauvegarde, collecte ou restauration en cours, base en service en défaut | image gardée, message, le reste de l'installation continue, nouvel essai au prochain lancement |
| Essai de l'image dans un conteneur jetable, sans réseau ni données : version, pg_cron et autres extensions, règles de tri | condensat refusé et noté, une alerte Discord, base non touchée |
| `fws-sauvegarde dump` | image non changée |
| Remplacement, puis contrôles (90 s) : healthy, lecture, `fws_web`, 6 tâches pg_cron, WAL archivé, `/api/sante` | ancienne image remise et contrôlée, condensat refusé, une alerte |
| L'ancienne échoue aussi | alerte « intervention nécessaire », rien d'effacé ni restauré ; minuteries et SSH installés quand même, code non nul |

- Script arrêté au milieu : relancer `fws-appliquer --base demarrer`, il termine ou annule (`base-image-changement` dans `/var/lib/fidwastafid`).
- Retour manuel : `fws-appliquer --base image-precedente` ; l'image quittée n'est plus installée. Ancienne image jamais supprimée.
- État : `fws-verifier --base` (image, précédente, condensat refusé). Pour réessayer un condensat refusé : publier une nouvelle image.
- Essai : `ci/base-image-test.sh <ancienne> <nouvelle> passage|refus|echecs|coupures`, sur une machine jetable ; GitHub joue la version `court`.

## Redémarrage du serveur (REDEM-1)
- Un seul mécanisme : la minuterie `fws-redemarrage.timer` (03:30 Europe/Paris, `Persistent=false`, donc jamais de rattrapage) lance `fws-redemarrer si-necessaire`. `Automatic-Reboot` d'unattended-upgrades est désactivé.
- Commandes (liste fermée, par `fws-appliquer --redemarrer`) : `etat` (lecture seule), `maintenant`, `si-necessaire`. Un déploiement, une sauvegarde, une restauration ou un chargement de recette en cours (verrous de `/run`) font refuser le redémarrage.
- Secours si le serveur ne répond plus en SSH : console KVM d'OVH.
- Alertes de `fws-sante` : une anomalie est signalée à son apparition, rappelée une fois par 24 h au plus, et sa fin est annoncée. État dans `/var/lib/fidwastafid/sante` (un fichier par anomalie ; marqué seulement si l'envoi Discord a réussi).

## Accès au dépôt et aux images avec une clé (PRIVE-1)

Deux clés facultatives, en lecture seule, posées par `fws-appliquer --secret` et retirées par `--secret-retirer` : `depot-lecture` (jeton
GitHub à grain fin, ce dépôt, Contents en lecture) et `images-lecture` (jeton classique, `read:packages` ; ghcr.io n'accepte pas l'autre
type). Sans clé et tant que tout est public, rien ne change. Clé absente alors qu'il en faut une, ou refusée : code 3, une alerte par
24 h, rien n'est appliqué ni déployé, le site en service n'est pas touché. Bibliothèque : `bin/fws-github-commun`. Contrôle en lecture
seule : `fws-verifier --acces-github [public|prive]` (avec et sans clé, échéances ; alerte 30 jours avant par `fws-sante`). Essai :
`ci/acces-github-lancer.sh`.

Nouveaux paquets privés : `fws-web`, `fws-caddy`, `fws-postgres`, en remplacement de `fidwastafid-*` (publics). Les workflows publient la
même image sous les deux noms le temps de la bascule, après `ops/images/paquet-prive.sh` (paquet créé vide par `main`, et refusé s'il se
lit sans clé). Le serveur garde les anciens noms jusqu'à `fws-appliquer --paquets nouveaux`, qui exige lecture avec la clé, signature et
refus sans clé pour les trois ; `--paquets etat` donne ces preuves sans rien changer, `--paquets anciens` revient en arrière. À condensat
égal, aucun conteneur n'est redémarré. Avant de supprimer les anciens paquets, retirer leur publication des workflows.
