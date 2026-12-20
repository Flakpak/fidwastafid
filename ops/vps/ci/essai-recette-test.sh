#!/usr/bin/env bash
# essai-recette-test.sh — essais de « fws-appliquer --ingestion essai-recette » et « essai-recette-fin » (DATA-3b), sans
# serveur ni secret réel : la bibliothèque de la recette est remplacée par des doublures qui journalisent les appels.
#   - formats contrôlés AVANT toute écriture ; aucune autre cible que la recette ; rien d'affiché ni de journalisé ;
#   - essai-recette : la clé et le jeton temporaires remplacent ceux de la recette (0600), l'empreinte va en base ;
#   - essai-recette-fin : de nouveaux secrets sont générés, les temporaires ont disparu.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }
mkdir -p "$T/secrets"
echo "DATABASE_URL=postgres://x:y@h:5432/d" > "$T/secrets/app-env"

cat > "$T/commun.sh" <<SH
SECRETS=$T/secrets
journal() { echo "\$*" >> $T/journal; }
echec() { echo "ECHEC : \$*" >&2; exit 1; }
verrouiller() { :; }
recette_ingestion_active() { cat >/dev/null; echo "\${ACTIVE:-on}"; }
psqlsu() { cat > $T/sql-recu; echo "psql \$*" >> $T/appels; }
dcr() { echo "dcr \$*" >> $T/appels; }
attendre_sante_web() { return 0; }
recette_env_ecrire() { echo "env-ecrit" >> $T/appels; }
secret_hex_creer() { [ -s "\$SECRETS/\$1" ] || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "\$SECRETS/\$1"; }
secret_jeton_creer() { [ -s "\$SECRETS/\$1" ] || head -c 32 /dev/urandom | base64 -w0 | tr '+/' '-_' | tr -d '=' > "\$SECRETS/\$1"; }
SH
sed -e "s#^\. /usr/local/sbin/fws-recette-commun#. $T/commun.sh#" -e 's#^\[ "\$(id -u)" -eq 0 \].*##' \
    -e 's#chown root:root#true#g' bin/fws-ingestion > "$T/fws-ingestion"
sed -i 's#^APP_ENV="\$SECRETS/app-env"#APP_ENV="$SECRETS/app-env"#' "$T/fws-ingestion"

CLE="$(printf 'ab%.0s' {1..32})"
JETON="$(printf 'Z%.0s' {1..43})"
lance() { bash "$T/fws-ingestion" "$@" 2>"$T/err" >"$T/out"; }
rien_ecrit() { [ ! -e "$T/secrets/recette-ingestion-cle" ] && [ ! -e "$T/secrets/recette-ingestion-jeton" ]; }

# 1. formats : clé trop courte, jeton trop court, clé en majuscules, ligne en trop, entrée vide
for cas in "court|$JETON" "$CLE|court" "${CLE^^}|$JETON" "$CLE|${JETON}x" ""; do
  rm -f "$T/appels"
  printf '%s\n' "${cas/|/$'\n'}" | lance essai-recette && ko "format accepté : ${cas:0:6}…" || true
  rien_ecrit && [ ! -e "$T/appels" ] || ko "écriture malgré un format inattendu"
done
ok "formats inattendus (clé, jeton, entrée vide) : refus avant toute écriture"
printf '%s\n%s\nextra\n' "$CLE" "$JETON" | lance essai-recette && ko "ligne en trop acceptée" || true
rien_ecrit && ok "ligne en trop : refus, rien d'écrit" || ko "écriture avec ligne en trop"

# 2. autre cible
printf '%s\n%s\n' "$CLE" "$JETON" | lance essai-recette production && ko "cible acceptée" || true
printf '%s\n%s\n' "$CLE" "$JETON" | lance essai-recette-fin production && ko "cible acceptée (fin)" || true
rien_ecrit && ok "toute autre cible que la recette : refus" || ko "écriture avec une autre cible"

# 3. API de recette fermée
printf '%s\n%s\n' "$CLE" "$JETON" | ACTIVE=off lance essai-recette && ko "API fermée acceptée" || true
rien_ecrit && ok "API de recette fermée : refus, rien d'écrit" || ko "écriture API fermée"

# 4. essai nominal
rm -f "$T/appels" "$T/journal"
printf '%s\n%s\n' "$CLE" "$JETON" | lance essai-recette || { cat "$T/err"; ko "essai nominal"; }
[ "$(cat "$T/secrets/recette-ingestion-cle")" = "$CLE" ] && [ "$(cat "$T/secrets/recette-ingestion-jeton")" = "$JETON" ] && ok "clé et jeton temporaires posés" || ko "secrets non posés"
if [ "$(uname -s)" != Linux ] || { [ "$(stat -c %a "$T/secrets/recette-ingestion-cle")" = 600 ] && [ "$(stat -c %a "$T/secrets/recette-ingestion-jeton")" = 600 ]; }; then ok "droits 0600"; else ko "droits"; fi
EMP="$(printf '%s' "$JETON" | sha256sum | cut -d' ' -f1)"
grep -q "empreinte=$EMP" "$T/appels" && ok "l'empreinte du jeton (jamais le jeton) va en base" || ko "empreinte absente"
grep -q "env-ecrit" "$T/appels" && grep -q "dcr up -d --no-deps --force-recreate web" "$T/appels" && ok "recette-env réécrit, web de recette recréé" || ko "recréation"
if grep -qF -e "$CLE" -e "$JETON" "$T/out" "$T/err" "$T/journal" "$T/appels" "$T/sql-recu"; then ko "secret affiché, journalisé ou passé en argument"; else ok "aucun secret dans la sortie, le journal ni les arguments"; fi

# 5. fin
printf '' | lance essai-recette-fin || { cat "$T/err"; ko "fin"; }
NC="$(cat "$T/secrets/recette-ingestion-cle")"; NJ="$(cat "$T/secrets/recette-ingestion-jeton")"
[[ "$NC" =~ ^[0-9a-f]{64}$ ]] && [[ "$NJ" =~ ^[A-Za-z0-9_-]{43}$ ]] && [ "$NC" != "$CLE" ] && [ "$NJ" != "$JETON" ] && ok "essai-recette-fin : nouveaux secrets générés, temporaires remplacés" || ko "secrets après la fin"
if grep -qF -e "$NC" -e "$NJ" "$T/out" "$T/err" "$T/journal" "$T/appels"; then ko "secret neuf affiché"; else ok "aucun secret neuf affiché"; fi
echo "essai-recette : tout est passé"
