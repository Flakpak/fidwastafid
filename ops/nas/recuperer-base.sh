#!/usr/bin/env bash
# recuperer-base.sh — récupération par le NAS des sauvegardes chiffrées de la base du serveur (DATA-4a),
# par Tailscale, en lecture seule. Le NAS ne déchiffre rien et ne détient aucune clé.
#
# 1. Lit le MANIFESTE du serveur (empreintes), télécharge les archives absentes, vérifie chaque empreinte.
# 2. Signale au serveur chaque archive reçue (GET /recu?…, visible dans son journal).
# 3. Contrôle que le NAS n'atteint aucun autre port du serveur (22, 8443, 8444) : liste de contrôle Tailscale.
# 4. Garde 30 jours d'archives et un dump par mois pendant 12 mois.
# Tout échec : Discord, battement Healthchecks en échec, code de sortie 1.
set -uo pipefail
CONFIG="${CONFIG:-/config/config}"
MAINTENANT="${MAINTENANT:-$(date -u +%s)}"
PORTS_INTERDITS="${PORTS_INTERDITS:-22 8443 8444}"

lire() { sed -n "s/^$1=//p" "$CONFIG" 2>/dev/null | tail -n 1 | tr -d '\r"'; }
FWS_SOURCE="${FWS_SOURCE:-$(lire FWS_SOURCE)}"
HC_NAS_URL="${HC_NAS_URL:-$(lire HC_NAS_URL)}"
DISCORD_WEBHOOK_URL="${DISCORD_WEBHOOK_URL:-$(lire DISCORD_WEBHOOK_URL)}"
DOSSIER="${DOSSIER:-/sauvegardes}"

CIBLE="$DOSSIER/base-serveur"
MENSUEL="$DOSSIER/base-serveur-mensuel"
JOURNAL="$DOSSIER/journal-base.log"

journal() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$JOURNAL"; }
battement() { # suffixe, message
  [ -n "${HC_NAS_URL:-}" ] || return 0
  curl -sS -o /dev/null -m 20 --retry 3 --data-raw "$2" "$HC_NAS_URL$1" 2>/dev/null || journal "battement Healthchecks non envoyé"
}
echec() {
  journal "ÉCHEC : $1"
  [ -z "${DISCORD_WEBHOOK_URL:-}" ] || curl -sS -o /dev/null -m 20 -H 'Content-Type: application/json' \
    -d "{\"content\":\"Sauvegarde NAS (base du serveur) en échec : $1\"}" "$DISCORD_WEBHOOK_URL" 2>/dev/null
  battement /fail "$1"
  exit 1
}

[ -n "$FWS_SOURCE" ] || echec "FWS_SOURCE absent de la configuration"
[ -n "${HC_NAS_URL:-}" ] || journal "AVERTISSEMENT : HC_NAS_URL absent, aucun battement"
mkdir -p "$CIBLE" "$MENSUEL" || echec "création des dossiers"

manifeste="$(curl -sS -f -m 60 "$FWS_SOURCE/MANIFESTE")" || echec "lecture du manifeste (Tailscale ou serveur injoignable)"
[ -n "$manifeste" ] || echec "manifeste vide"

recues=0
while read -r sha chemin; do
  # chemins d'une forme fermée : rien d'autre n'est écrit sur le NAS
  [[ "$sha" =~ ^[0-9a-f]{64}$ && "$chemin" =~ ^((dump|wal|base)/(dump|wal|base)-|images/images-n[01]-)[0-9]{8}T[0-9]{6}Z\.tar\.age$ ]] || echec "ligne inattendue dans le manifeste"
  dest="$CIBLE/$chemin"
  [ -f "$dest" ] && continue
  # une archive sortie de la rétention du NAS n'est pas retéléchargée
  h="${chemin##*-}"; h="${h%%.*}"
  [[ "$h" < "$(date -u -d "@$((MAINTENANT - 30 * 86400))" +%Y%m%dT%H%M%SZ)" ]] && continue
  mkdir -p "$(dirname "$dest")" || echec "création d'un dossier"
  curl -sS -f -m 900 -o "$dest.tmp" "$FWS_SOURCE/$chemin" || echec "téléchargement de $chemin"
  [ "$(sha256sum "$dest.tmp" | cut -d' ' -f1)" = "$sha" ] || { rm -f "${dest:?}.tmp"; echec "empreinte différente : $chemin"; }
  [ "$(head -c 21 "$dest.tmp")" = "age-encryption.org/v1" ] || echec "fichier non chiffré : $chemin"
  mv "$dest.tmp" "$dest" || echec "écriture sur le NAS"
  printf '%s  %s\n' "$sha" "$(basename "$dest")" > "$dest.sha256"
  curl -sS -o /dev/null -m 20 "$FWS_SOURCE/recu?fichier=$chemin&sha256=$sha" 2>/dev/null
  journal "Copiée : $chemin (sha256 $sha)"
  recues=$((recues + 1))
done <<<"$manifeste"

# fraîcheur : un dump toutes les 6 h sur le serveur
dernier="$(find "$CIBLE/dump" -name 'dump-*.tar.age' 2>/dev/null | sort | tail -n 1)"
[ -n "$dernier" ] || echec "aucun dump reçu"
h="${dernier##*-}"; h="${h%%.*}"
[[ "$h" > "$(date -u -d "@$((MAINTENANT - 13 * 3600))" +%Y%m%dT%H%M%SZ)" ]] || echec "dernier dump trop ancien ($h)"

# images (DATA-4b) : la dernière sauvegarde complète antérieure à 30 jours et tout ce qui la suit restent (chaîne complète)
pleine_images=""
for f in "$CIBLE"/images/images-n0-*.tar.age; do
  [ -f "$f" ] || continue
  h="${f##*-}"; h="${h%%.*}"
  [[ "$h" > "$(date -u -d "@$((MAINTENANT - 30 * 86400))" +%Y%m%dT%H%M%SZ)" ]] || pleine_images="$h"
done

# un dump par mois, gardé 12 mois
for f in "$CIBLE"/dump/dump-*.tar.age; do
  [ -f "$f" ] || continue
  h="${f##*-}"; mois="${h:0:6}"
  compgen -G "$MENSUEL/dump-${mois}*.tar.age" >/dev/null || { cp "$f" "$MENSUEL/" && cp "$f.sha256" "$MENSUEL/" && journal "Mensuelle : $(basename "$f")"; }
done

# rotation : 30 jours (la dernière base reste), 12 mensuelles
limite="$(date -u -d "@$((MAINTENANT - 30 * 86400))" +%Y%m%dT%H%M%SZ)"
derniere_base="$(find "$CIBLE/base" -name 'base-*.tar.age' 2>/dev/null | sort | tail -n 1)"
for f in "$CIBLE"/dump/*.tar.age "$CIBLE"/wal/*.tar.age "$CIBLE"/base/*.tar.age; do
  [ -f "$f" ] || continue
  h="${f##*-}"; h="${h%%.*}"
  if [[ "$h" < "$limite" ]] && [ "$f" != "$derniere_base" ]; then rm -f "${f:?}" "${f:?}.sha256" && journal "Supprimée (rotation) : $(basename "$f")"; fi
done
if [ -n "$pleine_images" ]; then
  for f in "$CIBLE"/images/images-*.tar.age; do
    [ -f "$f" ] || continue
    h="${f##*-}"; h="${h%%.*}"
    if [[ "$h" < "$pleine_images" ]]; then rm -f "${f:?}" "${f:?}.sha256" && journal "Supprimée (rotation images) : $(basename "$f")"; fi
  done
fi
find "$MENSUEL" -maxdepth 1 -name 'dump-*.tar.age' | sort | head -n -12 | while read -r f; do rm -f "${f:?}" "${f:?}.sha256"; done

# le NAS ne doit joindre aucun autre port du serveur (liste de contrôle Tailscale)
hote="${FWS_SOURCE#*://}"; hote="${hote%%[:/]*}"
resultat=""; ouverts=""
for p in $PORTS_INTERDITS; do
  if timeout 5 bash -c "exec 3<>/dev/tcp/$hote/$p" 2>/dev/null; then resultat="$resultat&p$p=ouvert"; ouverts="$ouverts $p"
  else resultat="$resultat&p$p=ferme"; fi
done
curl -sS -o /dev/null -m 20 "$FWS_SOURCE/controle?${resultat#&}" 2>/dev/null
[ -z "$ouverts" ] || echec "ports du serveur joignables depuis le NAS (liste de contrôle Tailscale) :$ouverts"

n="$(find "$CIBLE" -name '*.tar.age' | wc -l)"
journal "OK : $recues nouvelle(s), $n archive(s) gardée(s)"
battement "" "OK : $recues nouvelles, $n archives, dernier dump $(basename "$dernier")"
tail -n 300 "$JOURNAL" > "$JOURNAL.tmp" && mv "$JOURNAL.tmp" "$JOURNAL"
exit 0
