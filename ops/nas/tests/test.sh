#!/usr/bin/env bash
# Tests de recuperer-sauvegarde.sh, dans l'image elle-même, avec un faux curl (aucun réseau,
# aucun jeton) : récupération nominale, déjà présente, rotation 31 → 30 et 13 → 12, fichier
# non chiffré refusé, taille minimale, échec GitHub alerté, résumé du lundi, fraîcheur,
# droits de la configuration, journal sans secret et limité à 90 lignes.
# Lancement : ops/nas/tests/lancer-tests.sh
# Les variables lues dans les conditions passées à eval (code, F, fuite) semblent inutilisées.
# shellcheck disable=SC2034
set -u
SCRIPT=/usr/local/bin/recuperer-sauvegarde.sh
export PATH="/tests/bouchon:$PATH"
JETON="jeton-de-test-ne-doit-pas-apparaitre"
WEBHOOK="https://discord.test/webhook-de-test-secret"
PHRASE="phrase-de-test"
RUN=47920150924
ART=16104661514
CREE="2026-12-08T03:08:24Z"
MAINTENANT_OK="$(date -u -d '2026-12-08T05:00:00Z' +%s)"
MARDI=2026-12-08
LUNDI=2026-12-14

echecs=0
verifier() { if eval "$2"; then echo "  ✓ $1"; else echo "  ✗ $1"; echecs=$((echecs + 1)); fi; }

TMP="$(mktemp -d)"
export GNUPGHOME="$TMP/gnupg"; mkdir -m 700 "$GNUPGHOME"

# Artefacts de test : un vrai paquet gpg AES256 de 600 Ko, un petit, un fichier en clair.
head -c 614400 /dev/urandom > "$TMP/dump.sql.gz"
head -c 102400 /dev/urandom > "$TMP/petit.sql.gz"
chiffrer() { gpg --batch --quiet --pinentry-mode loopback --passphrase "$PHRASE" \
  --symmetric --cipher-algo AES256 --output "$2" "$1"; }
mkdir -p "$TMP/bon" "$TMP/petit" "$TMP/clair"
chiffrer "$TMP/dump.sql.gz" "$TMP/bon/fidwastafid_$RUN.sql.gz.gpg"
chiffrer "$TMP/petit.sql.gz" "$TMP/petit/fidwastafid_$RUN.sql.gz.gpg"
cp "$TMP/dump.sql.gz" "$TMP/clair/fidwastafid_$RUN.sql.gz.gpg"
for k in bon petit clair; do (cd "$TMP/$k" && zip -q "$TMP/$k.zip" ./*); done

# Prépare un cas : $1 contenu de l'artefact (bon|petit|clair), crée fixtures et dossier.
preparer() {
  CAS="$(mktemp -d)"; export FIXTURES="$CAS/fixtures" DOSSIER="$CAS/nas"
  mkdir -p "$FIXTURES" "$DOSSIER"
  # Deux runs réussis : le plus récent sans artefact (verrou quotidien), puis le bon.
  printf '{"workflow_runs":[{"id":111},{"id":%s}]}' "$RUN" > "$FIXTURES/runs.json"
  printf '{"artifacts":[]}' > "$FIXTURES/artefacts_111.json"
  printf '{"artifacts":[{"id":%s,"name":"db-backup-20261208_030824","created_at":"%s","expired":false}]}' \
    "$ART" "$CREE" > "$FIXTURES/artefacts_$RUN.json"
  cp "$TMP/$1.zip" "$FIXTURES/artefact_$ART.zip"
  printf 'GITHUB_TOKEN=%s\nDISCORD_WEBHOOK_URL=%s\nDOSSIER_SAUVEGARDES=/volume1/test\n' "$JETON" "$WEBHOOK" > "$CAS/config"
  chmod 600 "$CAS/config"
  export CONFIG="$CAS/config" GITHUB_API="https://api.github.test" AUJOURDHUI="$MARDI" MAINTENANT="$MAINTENANT_OK"
}
lancer() { "$SCRIPT" > "$CAS/sortie.txt" 2>&1; echo $?; }
discord_contient() { grep -q "$1" "$FIXTURES/discord.log" 2>/dev/null; }

echo "Récupération nominale"
preparer bon
code="$(lancer)"
F="$DOSSIER/quotidien/2026-12-08_$RUN.sql.gz.gpg"
verifier "code 0" '[ "$code" = 0 ]'
verifier "fichier rangé sous quotidien/AAAA-MM-JJ_<run>" '[ -f "$F" ]'
verifier "identique au fichier de l'artefact" 'cmp -s "$F" "$TMP/bon/fidwastafid_$RUN.sql.gz.gpg"'
verifier "SHA-256 écrit et juste" '(cd "$DOSSIER/quotidien" && sha256sum -c --quiet "2026-12-08_$RUN.sql.gz.gpg.sha256")'
verifier "mensuelle du mois créée" '[ -f "$DOSSIER/mensuel/2026-12-08_$RUN.sql.gz.gpg" ]'
verifier "aucun message Discord un mardi réussi" '[ ! -s "$FIXTURES/discord.log" ]'
verifier "déchiffrable avec la phrase (contrôle du test)" \
  'gpg --batch --quiet --pinentry-mode loopback --passphrase "$PHRASE" --decrypt "$F" | cmp -s - "$TMP/dump.sql.gz"'

echo "Déjà présente"
rm "$FIXTURES/artefact_$ART.zip"
code="$(lancer)"
verifier "code 0 sans nouveau téléchargement" '[ "$code" = 0 ] && grep -q "Déjà présente" "$DOSSIER/journal.log"'
verifier "toujours une seule quotidienne" '[ "$(ls "$DOSSIER"/quotidien/*.gpg | wc -l)" = 1 ]'

echo "Rotation 31 → 30 quotidiennes, 13 → 12 mensuelles"
preparer bon
mkdir -p "$DOSSIER/quotidien" "$DOSSIER/mensuel"
for i in $(seq 1 30); do j="$(date -u -d "2026-11-08 - $i day" +%Y-%m-%d)"; : > "$DOSSIER/quotidien/${j}_$i.sql.gz.gpg"; : > "$DOSSIER/quotidien/${j}_$i.sql.gz.gpg.sha256"; done
for i in $(seq 1 12); do m="$(date -u -d "2026-11-01 - $i month" +%Y-%m)"; : > "$DOSSIER/mensuel/${m}-01_$i.sql.gz.gpg"; done
code="$(lancer)"
verifier "code 0" '[ "$code" = 0 ]'
verifier "30 quotidiennes" '[ "$(ls "$DOSSIER"/quotidien/*.gpg | wc -l)" = 30 ]'
verifier "12 mensuelles" '[ "$(ls "$DOSSIER"/mensuel/*.gpg | wc -l)" = 12 ]'
verifier "la plus ancienne quotidienne et son SHA-256 supprimés" '! ls "$DOSSIER"/quotidien/2026-10-09_30.* >/dev/null 2>&1'
verifier "la plus ancienne mensuelle supprimée" '! ls "$DOSSIER"/mensuel/2025-11-01_12.* >/dev/null 2>&1'
verifier "la nouvelle est gardée" '[ -f "$DOSSIER/quotidien/2026-12-08_$RUN.sql.gz.gpg" ]'

echo "Fichier non chiffré refusé"
preparer clair
code="$(lancer)"
verifier "code 1" '[ "$code" = 1 ]'
verifier "rien rangé" '[ -z "$(ls -A "$DOSSIER/quotidien")" ]'
verifier "alerte « Sauvegarde NAS en échec : vérification du chiffrement »" 'discord_contient "Sauvegarde NAS en échec : vérification du chiffrement"'

echo "Taille minimale"
preparer petit
code="$(lancer)"
verifier "code 1 et alerte taille" '[ "$code" = 1 ] && discord_contient "Sauvegarde NAS en échec : taille de la sauvegarde"'

echo "Échec de l'API GitHub"
preparer bon
rm "$FIXTURES/runs.json"
code="$(lancer)"
verifier "code 1 et alerte" '[ "$code" = 1 ] && discord_contient "Sauvegarde NAS en échec : lecture des runs GitHub"'

echo "Discord injoignable pendant un échec"
preparer bon
rm "$FIXTURES/runs.json"; echo 500 > "$FIXTURES/discord_code"
code="$(lancer)"
verifier "code 1, échec d'envoi journalisé" '[ "$code" = 1 ] && grep -q "message Discord non envoyé" "$DOSSIER/journal.log"'

echo "Sauvegarde GitHub trop ancienne"
preparer bon
MAINTENANT="$(date -u -d '2026-12-09T18:00:00Z' +%s)"; export MAINTENANT
code="$(lancer)"
verifier "code 1 et alerte fraîcheur" '[ "$code" = 1 ] && discord_contient "trop ancienne"'

echo "Résumé du lundi"
preparer bon
export AUJOURDHUI="$LUNDI"
code="$(lancer)"
verifier "code 0" '[ "$code" = 0 ]'
verifier "message « Sauvegarde NAS : 1 quotidiennes, 1 mensuelles, dernière du 08/12/2026, … »" \
  'discord_contient "Sauvegarde NAS : 1 quotidiennes, 1 mensuelles, dernière du 08/12/2026, "'

echo "Configuration lisible par d'autres"
preparer bon
chmod 644 "$CONFIG"
code="$(lancer)"
verifier "code 1 et alerte droits" '[ "$code" = 1 ] && discord_contient "droits de la configuration (644 au lieu de 600)"'

echo "Journal"
preparer bon
seq 1 200 | sed 's/^/ancienne ligne /' > "$DOSSIER/journal.log"
lancer > /dev/null
verifier "90 lignes au plus" '[ "$(wc -l < "$DOSSIER/journal.log")" -le 90 ]'
fuite=0
while IFS= read -r f; do
  grep -qe "$JETON" -e "webhook-de-test-secret" "$f" && fuite=1
done < <(find / -path /proc -prune -o \( -name journal.log -o -name sortie.txt -o -name discord.log \) -print 2>/dev/null)
verifier "ni jeton ni webhook dans les journaux, sorties et messages" '[ "$fuite" = 0 ]'

echo
if [ "$echecs" -eq 0 ]; then echo "Tous les tests passent."; else echo "$echecs test(s) en échec."; fi
[ "$echecs" -eq 0 ]
