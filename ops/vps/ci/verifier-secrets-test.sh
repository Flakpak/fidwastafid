#!/usr/bin/env bash
# verifier-secrets-test.sh — essai de « verifier.sh --secrets [--github] » (SECRETS-1), sur le runner CI (jamais le serveur).
# Fichiers de secrets d'essai (valeurs repérables) dans un dossier temporaire ; GitHub simulé en HTTPS local.
# Vérifie : verdicts (présent, droits root 0600, forme), AUCUNE valeur ni début ni longueur dans la sortie, aucun fichier modifié,
# un seul GET en lecture et aucun POST, comportement sur 200/401/403/erreur réseau, usage, remplacement du dossier refusé hors CI.
set -uo pipefail
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERIF="$ici/../verifier.sh"
tmp="$(mktemp -d)"
D="$tmp/secrets"; install -d -m 0755 "$D"
KO=0
trap 'sudo rm -rf "${tmp:?}"' EXIT
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; KO=$((KO + 1)); }

GH='github_pat_SENTINELLE_ESSAI_0123456789abcdef'
# hôtes séparés du chemin : le contrôle « aucun secret dans ops/ » du workflow cherche l'adresse d'un webhook en toutes lettres
HOTE_DISCORD='https://discord.com'; HOTE_DISCORDAPP='https://discordapp.com'
DC="$HOTE_DISCORD/api/webhooks/123456789/SENTINELLE_discord_essai"
RS='re_SENTINELLE_resend_essai_0123456789'
HC='https://hc-ping.com/SENTINELLE-hc-essai'
DL='github_pat_SENTINELLEdepot0123456789'; IL='ghp_SENTINELLEimages0123456789'

poser() { # nom contenu mode propriétaire
  printf '%s\n' "$2" | sudo tee "$D/$1" >/dev/null
  sudo chmod "${3:-600}" "$D/$1"; sudo chown "${4:-root}:${4:-root}" "$D/$1"
}
tout_poser() { poser github-dispatch "$GH"; poser discord-alerte "$DC"; poser resend-api-key "$RS"; poser hc-site "$HC"; poser depot-lecture "$DL"; poser images-lecture "$IL"; }
lancer() { # [arguments de verifier.sh] → sortie dans $tmp/out, code dans $rc
  # shellcheck disable=SC2024  # les redirections se font volontairement en tant que runner (le dossier $tmp lui appartient)
  sudo env CI=true FWS_SECRETS_ESSAI="$D" FWS_GITHUB_API="${API:-https://localhost:1}" FWS_CA_ESSAI="${CA:-}" bash "$VERIF" "$@" > "$tmp/out" 2> "$tmp/err"
  rc=$?
}
sans_valeur() { # aucune valeur (ni début, ni fin) dans la sortie standard ni d'erreur
  if grep -qE 'SENTINELLE|github_pat_S|re_S|discord\.com/api/webhooks/1|123456789' "$tmp/out" "$tmp/err"; then ko "$1 : une valeur de secret apparaît"; else ok "$1 : aucune valeur dans la sortie"; fi
}
attendre() { # description code_attendu motif...
  local d="$1" c="$2"; shift 2
  local bon=1
  [ "$rc" -eq "$c" ] || bon=0
  for m in "$@"; do grep -qF -- "$m" "$tmp/out" || bon=0; done
  if [ "$bon" -eq 1 ]; then ok "$d (code $rc)"; else ko "$d (code $rc)"; cat "$tmp/out" "$tmp/err" >&2; fi
}

echo "== tout conforme : 6 secrets OK, sortie exacte (aucune valeur, aucune longueur)"
tout_poser
somme_avant="$(sudo sh -c "cd '$D' && ls -l --time-style=full-iso . && sha256sum *" | sha256sum)"
lancer --secrets
cat > "$tmp/attendu" <<'EOF'
PREUVE|secret_github-dispatch|OK|présent ; root 0600 ; forme conforme (préfixe github_pat_)
PREUVE|secret_discord-alerte|OK|présent ; root 0600 ; forme conforme (adresse de webhook Discord)
PREUVE|secret_resend-api-key|OK|présent ; root 0600 ; forme conforme (préfixe re_)
PREUVE|secret_hc-site|OK|présent ; root 0600 ; forme conforme (adresse de signal Healthchecks.io)
PREUVE|secret_depot-lecture|OK|présent ; root 0600 ; forme conforme (préfixe github_pat_)
PREUVE|secret_images-lecture|OK|présent ; root 0600 ; forme conforme (préfixe ghp_)
BILAN|échecs=0
EOF
if diff -u "$tmp/attendu" "$tmp/out" >&2 && [ "$rc" -eq 0 ]; then ok "sortie exacte, code 0"; else ko "sortie ou code inattendu (code $rc)"; fi
sans_valeur "conforme"
[ "$(sudo sh -c "cd '$D' && ls -l --time-style=full-iso . && sha256sum *" | sha256sum)" = "$somme_avant" ] && ok "aucun fichier modifié (contenu, droits, dates)" || ko "un fichier a été modifié"

echo "== discordapp.com accepté, fin de ligne Windows acceptée"
poser discord-alerte "$HOTE_DISCORDAPP/api/webhooks/42/SENTINELLE_x"
printf '%s\r\n' "$RS" | sudo tee "$D/resend-api-key" >/dev/null
lancer --secrets
attendre "discordapp.com et CRLF : conformes" 0 "PREUVE|secret_discord-alerte|OK|" "PREUVE|secret_resend-api-key|OK|"
sans_valeur "discordapp"
tout_poser

echo "== absent, vide"
sudo rm -f "${D:?}/resend-api-key"; : | sudo tee "${D:?}/discord-alerte" >/dev/null
lancer --secrets
attendre "absent et vide en échec" 2 "PREUVE|secret_resend-api-key|KO|absent" "PREUVE|secret_discord-alerte|KO|présent mais vide" "PREUVE|secret_github-dispatch|OK|"
sans_valeur "absent/vide"
tout_poser

echo "== hc-site absent : signalé clairement"
sudo rm -f "${D:?}/hc-site"
lancer --secrets
attendre "hc-site absent en échec, les autres conformes" 1 "PREUVE|secret_hc-site|KO|absent" "PREUVE|secret_github-dispatch|OK|"
tout_poser

echo "== droits trop larges, propriétaire autre que root"
sudo chmod 644 "$D/github-dispatch"; sudo chown "$(id -un)" "$D/resend-api-key"
lancer --secrets
attendre "droits 644 et propriétaire non root en échec" 2 "PREUVE|secret_github-dispatch|KO|présent ; droits 644 propriétaire root (attendu root 0600)" "PREUVE|secret_resend-api-key|KO|présent ; droits 600 propriétaire $(id -un) (attendu root 0600)" "PREUVE|secret_discord-alerte|OK|"
sans_valeur "droits"
tout_poser

echo "== formes inattendues"
poser github-dispatch "ghp_ancien_jeton_classique_SENTINELLE"
poser discord-alerte "https://exemple.org/api/webhooks/1/SENTINELLE"
poser resend-api-key "sk_SENTINELLE"
poser hc-site "https://exemple.org/SENTINELLE"
lancer --secrets
attendre "quatre formes inattendues en échec" 4 "PREUVE|secret_hc-site|KO|présent ; root 0600 ; forme inattendue (attendu : adresse de signal Healthchecks.io)" "PREUVE|secret_github-dispatch|KO|présent ; root 0600 ; forme inattendue (attendu : préfixe github_pat_)" "PREUVE|secret_discord-alerte|KO|présent ; root 0600 ; forme inattendue (attendu : adresse de webhook Discord)" "PREUVE|secret_resend-api-key|KO|présent ; root 0600 ; forme inattendue (attendu : préfixe re_)"
sans_valeur "formes"
tout_poser

echo "== PRIVE-1 : clés de lecture absentes, puis interverties"
sudo rm -f "${D:?}/depot-lecture" "${D:?}/images-lecture"
lancer --secrets
attendre "clés de lecture absentes" 2 "PREUVE|secret_depot-lecture|KO|absent" "PREUVE|secret_images-lecture|KO|absent"
poser depot-lecture "$IL"; poser images-lecture "$DL"
lancer --secrets
attendre "clés de lecture interverties" 2 "PREUVE|secret_depot-lecture|KO|présent ; root 0600 ; forme inattendue (attendu : préfixe github_pat_)" "PREUVE|secret_images-lecture|KO|présent ; root 0600 ; forme inattendue (attendu : préfixe ghp_)"
sans_valeur "clés de lecture"
tout_poser

echo "== dossier d'essai refusé hors CI : le vrai dossier est lu"
# shellcheck disable=SC2024  # redirections en tant que runner, voulu
sudo env -u CI FWS_SECRETS_ESSAI="$D" bash "$VERIF" --secrets > "$tmp/out" 2> "$tmp/err"; rc=$?
if grep -q 'forme conforme' "$tmp/out"; then ko "FWS_SECRETS_ESSAI pris en compte hors CI"; else ok "hors CI, FWS_SECRETS_ESSAI est ignoré (code $rc)"; fi

echo "== usage"
lancer --secrets --autre
[ "$rc" -eq 2 ] && grep -q 'usage : --secrets \[--github\]' "$tmp/err" && ok "option inconnue : usage, code 2" || ko "option inconnue acceptée (code $rc)"

echo "== --github : un seul GET en lecture, aucun POST"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$tmp/cle.pem" -out "$tmp/cert.pem" -days 1 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
echo 204 > "$tmp/code"; echo 200 > "$tmp/code-get"; : > "$tmp/journal"
port=18444
SIM_CODE_GET="$tmp/code-get" python3 "$ici/taches-simulateur.py" "$port" "$tmp/cert.pem" "$tmp/cle.pem" "$tmp/journal" "$tmp/code" &
sim=$!
trap 'kill $sim 2>/dev/null || true; sudo rm -rf "${tmp:?}"' EXIT
for _ in $(seq 1 30); do curl -s -o /dev/null --cacert "$tmp/cert.pem" "https://localhost:$port/sonde" && break; sleep 0.5; done
: > "$tmp/journal"
export API="https://localhost:$port" CA="$tmp/cert.pem"
tout_poser
lancer --secrets --github
attendre "HTTP 200 : permission Actions accordée, workflow actif" 0 "PREUVE|github_workflows|OK|GET liste des workflows : HTTP 200, permission Actions (lecture) accordée ; pipeline-quotidien.yml : active ; écriture non éprouvée (aucun POST)" "BILAN|échecs=0"
sans_valeur "github 200"
[ "$(cat "$tmp/journal")" = "GET /repos/Flakpak/fidwastafid/actions/workflows AUTH" ] && ok "une seule requête : GET de la liste des workflows, jeton en en-tête" || { ko "requêtes inattendues"; cat "$tmp/journal" >&2; }
! grep -qvE '^GET ' "$tmp/journal" && ok "aucun POST, aucun dispatch" || ko "une requête qui n'est pas un GET"
if sed -n '/^verifier_secrets_github()/,/^}/p' "$VERIF" | grep -Eq 'request =|-X |--data|--json|curl .* -d |dispatches'; then ko "le code de verifier_secrets_github contient un POST"; else ok "le code de verifier_secrets_github ne contient aucun POST ni dispatch"; fi

for c in 401 403 404 500; do
  echo "$c" > "$tmp/code-get"; : > "$tmp/journal"
  lancer --secrets --github
  attendre "HTTP $c : échec" 1 "PREUVE|github_workflows|KO|GET liste des workflows : HTTP $c"
  sans_valeur "github $c"
done
echo 200 > "$tmp/code-get"

echo "== --github : jeton de forme inattendue ou absent : aucun appel"
poser github-dispatch "ghp_ancien_SENTINELLE"; : > "$tmp/journal"
lancer --secrets --github
attendre "forme inattendue : aucun appel" 2 "PREUVE|github_workflows|KO|aucun appel"
[ ! -s "$tmp/journal" ] && ok "aucune requête envoyée" || ko "une requête a été envoyée avec un jeton de forme inattendue"
sudo rm -f "${D:?}/github-dispatch"
lancer --secrets --github
attendre "jeton absent : aucun appel" 2 "PREUVE|github_workflows|KO|aucun appel"
tout_poser

echo "== --github : GitHub injoignable"
API="https://localhost:1" lancer --secrets --github
attendre "erreur réseau : échec" 1 "PREUVE|github_workflows|KO|GET liste des workflows : aucune réponse (erreur réseau)"
sans_valeur "github réseau"

echo "SECRETS|verifier|$([ "$KO" -eq 0 ] && echo "essai réussi" || echo "$KO écart(s)")"
[ "$KO" -eq 0 ]
