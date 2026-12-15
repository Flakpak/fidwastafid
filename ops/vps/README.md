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
`kamel` n'a sudo que pour `fws-appliquer` et `fws-verifier`. La CI (`ops-vps.yml`) lance shellcheck, `nft -c`, `visudo -c`, `sshd -t`.
Détails d'exploitation : DEX (hors dépôt).
# SITE-1 (15/12/2026) : voir aussi etc/compose-fws.yml, etc/Caddyfile-fws, bin/fws-deployer, bin/fws-maintenance — le fonctionnement est décrit au DAT §12 et au DEX §9-§11 (hors dépôt).
