#!/usr/bin/env bash
# recuperer-sauvegarde.sh — copie sur le NAS de la sauvegarde chiffrée de la base (lot BACKUP-1,
# 47e amendement). Tourne dans le conteneur construit par lancer.sh, chaque nuit.
#
# 1. Trouve, par l'API GitHub, le dernier artefact de sauvegarde d'un run réussi de db-backup.yml.
# 2. Le télécharge s'il n'est pas déjà présent (nom du run dans le nom du fichier).
# 3. Vérifie, SANS déchiffrer (le NAS n'a pas la phrase), que c'est un paquet gpg chiffré
#    symétriquement en AES256, de plus de 500 Ko ; calcule son SHA-256.
# 4. Le range dans quotidien/AAAA-MM-JJ_<run>.sql.gz.gpg ; en garde un par mois dans mensuel/.
# 5. Garde 30 quotidiennes et 12 mensuelles ; journal local de 90 lignes.
# Tout échec : message Discord « Sauvegarde NAS en échec : {étape} » et code de sortie 1.
# Le lundi, en cas de succès : résumé sur Discord.
#
# Aucune valeur de jeton ni de webhook n'est écrite dans le journal ni affichée : les erreurs
# de curl sont tues, seules les étapes sont nommées.

set -uo pipefail

CONFIG="${CONFIG:-/config/config}"
DOSSIER="${DOSSIER:-/sauvegardes}"
GITHUB_API="${GITHUB_API:-https://api.github.com}"
DEPOT="Flakpak/fidwastafid"
WORKFLOW="db-backup.yml"
TAILLE_MIN=512000                     # > 500 Ko
AGE_MAX_HEURES=36                     # au-delà, la sauvegarde GitHub du jour manque
GARDER_QUOTIDIENNES=30
GARDER_MENSUELLES=12
LIGNES_JOURNAL=90
# Surcharges réservées aux tests : jour de référence (lundi, mois) et horloge (fraîcheur).
AUJOURDHUI="${AUJOURDHUI:-$(date -u +%Y-%m-%d)}"
MAINTENANT="${MAINTENANT:-$(date -u +%s)}"

JOURNAL="$DOSSIER/journal.log"
TRAVAIL="$(mktemp -d)"
trap 'rm -rf "$TRAVAIL"' EXIT

journal() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >> "$JOURNAL" 2>/dev/null
  printf '%s\n' "$*"
}

tronquer_journal() {
  [ -f "$JOURNAL" ] || return 0
  tail -n "$LIGNES_JOURNAL" "$JOURNAL" > "$JOURNAL.tmp" 2>/dev/null && mv "$JOURNAL.tmp" "$JOURNAL"
}

# Envoie un message sur Discord. Vrai si Discord a répondu 200 ou 204.
discord() {
  local corps code
  [ -n "${DISCORD_WEBHOOK_URL:-}" ] || return 1
  corps="$(jq -cn --arg c "$1" '{content: $c}')"
  code="$(curl -sS -o /dev/null -w '%{http_code}' -m 20 \
            -H 'Content-Type: application/json' -d "$corps" "$DISCORD_WEBHOOK_URL" 2>/dev/null)" || code="000"
  [ "$code" = "204" ] || [ "$code" = "200" ]
}

echec() {
  journal "ÉCHEC : $1"
  if ! discord "Sauvegarde NAS en échec : $1"; then
    journal "ÉCHEC : message Discord non envoyé"
  fi
  tronquer_journal
  exit 1
}

# --- Configuration -----------------------------------------------------------------------
# Lue ligne à ligne, jamais exécutée. Une variable déjà présente dans l'environnement
# (tests) l'emporte sur un fichier absent.
lire_config() {
  local cle valeur
  while IFS='=' read -r cle valeur || [ -n "$cle" ]; do
    valeur="${valeur%$'\r'}"
    valeur="${valeur#\"}"; valeur="${valeur%\"}"
    case "$cle" in
      GITHUB_TOKEN|DISCORD_WEBHOOK_URL|DOSSIER_SAUVEGARDES) printf -v "$cle" '%s' "$valeur" ;;
    esac
  done < "$CONFIG"
}

mkdir -p "$DOSSIER" 2>/dev/null || { printf 'ÉCHEC : dossier des sauvegardes inaccessible\n'; exit 1; }

if [ -e "$CONFIG" ]; then
  [ -r "$CONFIG" ] || echec "lecture de la configuration"
  lire_config
  droits="$(stat -c '%a' "$CONFIG" 2>/dev/null)"
  [ "$droits" = "600" ] || echec "droits de la configuration ($droits au lieu de 600)"
fi
[ -n "${DISCORD_WEBHOOK_URL:-}" ] || echec "webhook Discord absent de la configuration"
[ -n "${GITHUB_TOKEN:-}" ] || echec "jeton GitHub absent de la configuration"

api() {
  curl -sS -f -m 30 \
    -H "Authorization: Bearer $GITHUB_TOKEN" \
    -H 'Accept: application/vnd.github+json' \
    -H 'X-GitHub-Api-Version: 2022-11-28' \
    "$GITHUB_API$1" 2>/dev/null
}

mkdir -p "$DOSSIER/quotidien" "$DOSSIER/mensuel" || echec "création des dossiers"
rm -f "$DOSSIER"/quotidien/*.tmp "$DOSSIER"/mensuel/*.tmp 2>/dev/null

# --- 1. Dernier artefact de sauvegarde -----------------------------------------------------
# Un run réussi peut n'avoir aucun artefact (verrou quotidien, artefact expiré ou supprimé) :
# on remonte les 20 derniers runs réussis jusqu'au premier qui en a un.
runs="$(api "/repos/$DEPOT/actions/workflows/$WORKFLOW/runs?status=success&per_page=20")" \
  || echec "lecture des runs GitHub"
ids="$(printf '%s' "$runs" | jq -r '.workflow_runs[].id' 2>/dev/null)" || echec "lecture des runs GitHub"

ARTEFACT=""
for run in $ids; do
  arts="$(api "/repos/$DEPOT/actions/runs/$run/artifacts")" || echec "lecture des artefacts GitHub"
  ARTEFACT="$(printf '%s' "$arts" | jq -c --arg run "$run" \
    '[.artifacts[] | select(.expired == false and (.name | startswith("db-backup-")))][0]
     | select(. != null) | {id, name, created_at, run: $run}' 2>/dev/null)"
  [ -n "$ARTEFACT" ] && break
done
[ -n "$ARTEFACT" ] || echec "aucun artefact de sauvegarde disponible sur GitHub"

ART_ID="$(jq -r '.id' <<<"$ARTEFACT")"
RUN="$(jq -r '.run' <<<"$ARTEFACT")"
CREE="$(jq -r '.created_at' <<<"$ARTEFACT")"
CREE_S="$(date -u -d "$CREE" +%s 2>/dev/null)" || echec "date de l'artefact illisible"
JOUR="$(date -u -d "$CREE" +%Y-%m-%d)"
AGE_H=$(( (MAINTENANT - CREE_S) / 3600 ))
[ "$AGE_H" -le "$AGE_MAX_HEURES" ] \
  || echec "dernière sauvegarde GitHub trop ancienne ($JOUR, il y a ${AGE_H} h)"

NOM="${JOUR}_${RUN}.sql.gz.gpg"
CIBLE="$DOSSIER/quotidien/$NOM"

# --- 2 et 3. Téléchargement et vérification -----------------------------------------------
if compgen -G "$DOSSIER/quotidien/*_${RUN}.sql.gz.gpg" > /dev/null; then
  journal "Déjà présente : run $RUN"
else
  # -L suit la redirection vers le stockage de GitHub ; curl n'y renvoie pas l'en-tête
  # Authorization (autre hôte).
  curl -sS -f -L -m 600 -o "$TRAVAIL/artefact.zip" \
    -H "Authorization: Bearer $GITHUB_TOKEN" \
    -H 'Accept: application/vnd.github+json' \
    "$GITHUB_API/repos/$DEPOT/actions/artifacts/$ART_ID/zip" 2>/dev/null \
    || echec "téléchargement de l'artefact"

  mkdir -p "$TRAVAIL/x"
  unzip -q -o "$TRAVAIL/artefact.zip" -d "$TRAVAIL/x" 2>/dev/null || echec "décompression de l'artefact"
  mapfile -t fichiers < <(find "$TRAVAIL/x" -type f)
  [ "${#fichiers[@]}" -eq 1 ] || echec "contenu de l'artefact (${#fichiers[@]} fichiers au lieu de 1)"
  F="${fichiers[0]}"
  case "$F" in *.sql.gz.gpg) ;; *) echec "nom du fichier de l'artefact" ;; esac

  # Chiffrement : premier paquet = clé de session symétrique (symkey), algorithme 9 = AES256,
  # suivi de données chiffrées. Une phrase vide fait échouer le déchiffrement : le contenu
  # n'est jamais lu.
  mkdir -m 700 "$TRAVAIL/gnupg"
  paquets="$(GNUPGHOME="$TRAVAIL/gnupg" gpg --batch --no-tty --list-packets \
               --pinentry-mode loopback --passphrase '' "$F" 2>/dev/null || true)"
  # Entrées en <<< et non en tube : sous pipefail, grep -m/-q ferme le tube tôt et le
  # SIGPIPE de printf ferait échouer la vérification au hasard (fausse alerte).
  premier="$(grep -m1 '^:' <<<"$paquets" || true)"
  case "$premier" in
    ":symkey enc packet: version "*", cipher 9,"*|":symkey enc packet: version "*", cipher 9") ;;
    *) echec "vérification du chiffrement (fichier non chiffré en AES256 par phrase)" ;;
  esac
  grep -qE '^:(encrypted data|aead encrypted) packet:' <<<"$paquets" \
    || echec "vérification du chiffrement (aucune donnée chiffrée)"

  TAILLE="$(stat -c '%s' "$F")"
  [ "$TAILLE" -gt "$TAILLE_MIN" ] || echec "taille de la sauvegarde ($TAILLE octets, minimum $TAILLE_MIN)"

  SHA="$(sha256sum "$F" | cut -d' ' -f1)"
  cp "$F" "$CIBLE.tmp" && mv "$CIBLE.tmp" "$CIBLE" || echec "écriture sur le NAS"
  printf '%s  %s\n' "$SHA" "$NOM" > "$CIBLE.sha256" || echec "écriture sur le NAS"
  journal "Copiée : $NOM ($TAILLE octets, sha256 $SHA)"
fi

# --- 4. Une mensuelle par mois ------------------------------------------------------------
# Le premier jour du mois, ou au premier succès suivant si ce jour-là a échoué : la
# mensuelle du mois manque, la quotidienne la plus récente du mois y est copiée.
MOIS="${JOUR:0:7}"
if ! compgen -G "$DOSSIER/mensuel/${MOIS}-*.sql.gz.gpg" > /dev/null; then
  DERNIERE="$(find "$DOSSIER/quotidien" -name "${MOIS}-*.sql.gz.gpg" | sort | tail -n 1)"
  if [ -n "$DERNIERE" ]; then
    base="$(basename "$DERNIERE")"
    cp "$DERNIERE" "$DOSSIER/mensuel/$base.tmp" && mv "$DOSSIER/mensuel/$base.tmp" "$DOSSIER/mensuel/$base" \
      || echec "copie mensuelle"
    [ -f "$DERNIERE.sha256" ] && cp "$DERNIERE.sha256" "$DOSSIER/mensuel/$base.sha256"
    journal "Mensuelle : $base"
  fi
fi

# --- 5. Rotation --------------------------------------------------------------------------
tourner() { # $1 dossier, $2 nombre à garder
  local f
  find "$1" -maxdepth 1 -name '*.sql.gz.gpg' | sort | head -n "-$2" | while read -r f; do
    rm -f "$f" "$f.sha256" && journal "Supprimée (rotation) : $(basename "$f")"
  done
}
tourner "$DOSSIER/quotidien" "$GARDER_QUOTIDIENNES" || echec "rotation des quotidiennes"
tourner "$DOSSIER/mensuel" "$GARDER_MENSUELLES" || echec "rotation des mensuelles"

N_Q="$(find "$DOSSIER/quotidien" -maxdepth 1 -name '*.sql.gz.gpg' | wc -l)"
N_M="$(find "$DOSSIER/mensuel" -maxdepth 1 -name '*.sql.gz.gpg' | wc -l)"
journal "OK : $N_Q quotidiennes, $N_M mensuelles"

# --- Résumé du lundi ----------------------------------------------------------------------
if [ "$(date -u -d "$AUJOURDHUI" +%u)" = "1" ]; then
  DERNIERE="$(find "$DOSSIER/quotidien" -maxdepth 1 -name '*.sql.gz.gpg' | sort | tail -n 1)"
  D_JOUR="$(basename "$DERNIERE" | cut -c1-10)"
  D_DATE="${D_JOUR:8:2}/${D_JOUR:5:2}/${D_JOUR:0:4}"
  D_TAILLE="$(numfmt --to=iec --suffix=o "$(stat -c '%s' "$DERNIERE")")"
  discord "Sauvegarde NAS : $N_Q quotidiennes, $N_M mensuelles, dernière du $D_DATE, $D_TAILLE" \
    || echec "envoi du résumé du lundi sur Discord"
  journal "Résumé du lundi envoyé"
fi

tronquer_journal
exit 0
