# Copie de la sauvegarde sur le NAS (lot BACKUP-1, 47ᵉ amendement)

Le NAS Synology (DS220+, Container Manager) va **chercher** chaque nuit la dernière sauvegarde
chiffrée publiée par `db-backup.yml` (artefact GitHub `fidwastafid_<run>.sql.gz.gpg`, AES256).
Le NAS n'est jamais exposé à Internet et **ne détient pas** la phrase de chiffrement : il vérifie
que le fichier est chiffré, sans le déchiffrer.

| Fichier | Rôle |
|---|---|
| `lancer.sh` | Commande du Planificateur de tâches : construit l'image locale si besoin, lance le conteneur |
| `Dockerfile` | Image alpine (bash, curl, jq, gnupg, coreutils, unzip) |
| `recuperer-sauvegarde.sh` | Récupération, vérification, rangement, rotation, journal, alertes |
| `config.example` | Modèle de `config` (noms des variables seulement) |
| `tests/` | Tests sur le poste : `bash ops/nas/tests/lancer-tests.sh` (Docker, faux curl, aucun réseau) |

## Ce que fait une exécution

| Étape | Détail |
|---|---|
| Recherche | Derniers runs réussis de `db-backup.yml`, premier qui porte un artefact `db-backup-*` non expiré |
| Fraîcheur | Artefact de plus de 36 h : échec (la sauvegarde GitHub du jour manque) |
| Téléchargement | Seulement si aucun fichier `*_<run>.sql.gz.gpg` n'est déjà présent |
| Vérification | Premier paquet gpg « symkey », algorithme AES256, données chiffrées ; taille > 500 Ko ; SHA-256 dans `<fichier>.sha256` |
| Rangement | `quotidien/AAAA-MM-JJ_<run>.sql.gz.gpg` ; une copie par mois dans `mensuel/` (le 1ᵉʳ, ou au premier succès suivant si le 1ᵉʳ a échoué) |
| Rotation | 30 quotidiennes, 12 mensuelles |
| Journal | `journal.log` du dossier des sauvegardes, 90 dernières lignes, sans jeton ni webhook |
| Échec | Discord : « Sauvegarde NAS en échec : {étape} », code de sortie 1 (le Planificateur le marque en échec) |
| Lundi | Discord : « Sauvegarde NAS : {n} quotidiennes, {m} mensuelles, dernière du {date}, {taille} » |

## Installation

1. Copier ce dossier sur le NAS, par exemple `/volume1/docker/fidwastafid-sauvegarde/`.
2. Créer `config` à partir de `config.example` (File Station ou éditeur de texte de DSM), remplir
   les trois valeurs sans guillemets, puis droits 600 : `chmod 600 config` (le script refuse
   sinon).
3. Planificateur de tâches de DSM, utilisateur `root`, tous les jours à 06:00, commande :

   ```
   bash /volume1/docker/fidwastafid-sauvegarde/lancer.sh
   ```

   Adapter le chemin si le dossier est ailleurs. La première exécution construit l'image
   (une à deux minutes) ; une mise à jour du script reconstruit l'image d'elle-même.

## Changer la version d'Alpine (SEC-AUTO-2)

Alpine 3.21 n'est plus maintenue depuis le 01/11/2026 ; les deux images passent à la 3.25 (maintenue jusqu'au 01/11/2028).
Essais avant toute copie : `bash ops/nas/tests/lancer-tests.sh` et `bash ops/nas/tests/test-base-image.sh`.

Sur le NAS, une seule action : remplacer `Dockerfile` et `Dockerfile.base` dans `/volume1/docker/fidwastafid-sauvegarde/`, après avoir
gardé les anciens sous `Dockerfile.avant` et `Dockerfile.base.avant`. Les deux tâches du Planificateur reconstruisent l'image à leur
prochain passage (une à deux minutes, Internet nécessaire). Les lancer une fois à la main et vérifier le code 0 et `journal.log`.

Retour arrière : remettre les deux anciens fichiers sous leur nom, puis relancer les deux tâches. L'ancienne image est reconstruite ;
les sauvegardes déjà rangées ne sont jamais touchées. Point qu'un essai sur le poste ne prouve pas : le noyau du NAS est ancien ; un
outil récent peut y refuser de démarrer. Le premier passage à la main le montre tout de suite.

## Restaurer depuis le NAS

Copier le fichier `.sql.gz.gpg` voulu sur le poste, puis, avec la phrase `BACKUP_PASSPHRASE`
du gestionnaire de mots de passe : `gpg --decrypt fichier.sql.gz.gpg > fichier.sql.gz`, et suivre
`docs/RUNBOOK-restauration.md`.

## Jeton GitHub

Jeton à grain fin, dépôt `Flakpak/fidwastafid` seul, permission Actions en lecture seule. Son
échéance est inscrite au DEX ; à l'expiration, l'exécution échoue à « lecture des runs GitHub »
et l'alerte part sur Discord.

## Base du serveur (DATA-4a)

Seconde tâche, à côté de la précédente (qui reste en place jusqu'à la bascule) : `lancer-base.sh` récupère chaque
nuit, par Tailscale, les archives chiffrées (`dump`, `wal`, `base`) du serveur et les range dans
`base-serveur/` (30 jours) et `base-serveur-mensuel/` (12 mois). Fichiers : `lancer-base.sh`, `recuperer-base.sh`,
`Dockerfile.base`. Configuration : le même `config`, plus `FWS_SOURCE` et `HC_NAS_URL`. DSM 7 n'autorise les
connexions sortantes par Tailscale qu'après la tâche de démarrage `tailscale configure-host` (DEX).
