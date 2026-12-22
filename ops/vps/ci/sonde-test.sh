#!/usr/bin/env bash
# sonde-test.sh — essai de fws-sonde-site et de ses preuves dans verifier.sh (APRES-BASCULE-1), sur le runner CI, sans root.
# Site et Healthchecks.io simulés en HTTPS local : signal envoyé seulement quand tout est bon, second essai, maintenance de
# 2 heures au plus, secret absent, adresse du signal jamais affichée, unité jamais en échec.
set -uo pipefail
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"; E="$tmp/essai"; mkdir -p "$E/taches"
KO=0; ok() { echo "ok : $*"; }; ko() { echo "KO : $*" >&2; KO=$((KO + 1)); }
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$tmp/cle.pem" -out "$tmp/cert.pem" -days 1 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost" 2>/dev/null
port=18445
python3 "$ici/sonde-simulateur.py" "$port" "$tmp/cert.pem" "$tmp/cle.pem" "$E" & sim=$!
trap 'kill $sim 2>/dev/null || true; rm -rf "${tmp:?}"' EXIT
for _ in $(seq 1 30); do curl -s -o /dev/null --cacert "$tmp/cert.pem" "https://localhost:$port/sonde" && break; sleep 0.3; done

BON='<html><head><link rel="canonical" href="https://fidwastafid.com"/></head></html>'
SANTE='{"ok":true,"base":"ok","base_utilisee":"serveur"}'
remise() { # état nominal
  rm -rf "${E:?}"/*; : > "$E/active"; : > "$E/journal"; printf '%s' "$BON" > "$E/accueil.corps"; printf '%s' "$SANTE" > "$E/sante.corps"
  printf 'https://localhost:%s/ping/SENTINELLE\n' "$port" > "$E/hc-site"
}
lancer() { # dans $tmp/out ; code dans rc
  FWS_SONDE_ESSAI="$E" FWS_SONDE_SITE="https://localhost:$port" FWS_CA_ESSAI="$tmp/cert.pem" bash "$ici/../bin/fws-sonde-site" > "$tmp/out" 2>&1; rc=$?
}
signaux() { grep '^POST' "$E/journal" 2>/dev/null | tr '\n' ';'; }
attendre() { # description, signaux attendus, dernier résultat (- : aucun), texte attendu dans la sortie (vide : aucune sortie)
  local d; d="$(cut -d' ' -f2 "$E/sonde/dernier" 2>/dev/null || echo -)"
  if [ "$rc" -eq 0 ] && [ "$(signaux)" = "$2" ] && [ "$d" = "$3" ] && { if [ -n "$4" ]; then grep -qF -- "$4" "$tmp/out"; else [ ! -s "$tmp/out" ]; fi; } && ! grep -q SENTINELLE "$tmp/out"; then ok "$1"
  else ko "$1 (code $rc, signaux « $(signaux) », dernier « $d »)"; cat "$tmp/out" >&2; fi
}
UN='POST /ping/SENTINELLE ok;'

remise; lancer; attendre "site conforme : un signal" "$UN" ok ""
[ "$(grep -c '^GET' "$E/journal")" = "2" ] && ok "deux pages lues (accueil et /api/sante), un seul essai" || ko "nombre de lectures inattendu"
remise; echo 1 > "$E/accueil.pannes"; lancer; attendre "panne passagère : conforme au second essai, un signal" "$UN" ok "conforme au second essai (premier essai : accueil : code HTTP 502)"
remise; echo 503 > "$E/accueil.code"; lancer; attendre "accueil 503 : aucun signal, raison au journal, code 0" "" echec "accueil : code HTTP 503"
[ "$(grep -c '^GET / ' "$E/journal")" = "2" ] && ok "deux essais avant de conclure" || ko "essais : $(grep -c '^GET / ' "$E/journal")"
remise; echo '<html>autre page</html>' > "$E/accueil.corps"; lancer; attendre "élément attendu absent" "" echec "élément attendu absent"
remise; echo Caddy > "$E/accueil.serveur"; lancer; attendre "réponse qui ne vient pas de Cloudflare" "" echec "non servie par Cloudflare"
remise; echo 503 > "$E/sante.code"; lancer; attendre "/api/sante 503" "" echec "/api/sante : code HTTP 503"
remise; echo '{"ok":false,"base_utilisee":"serveur"}' > "$E/sante.corps"; lancer; attendre "/api/sante ok = false" "" echec "/api/sante : ok ou base"
remise; echo '{"ok":true,"base_utilisee":"supabase"}' > "$E/sante.corps"; lancer; attendre "base autre que le serveur" "" echec "/api/sante : ok ou base"
remise; echo 'pas du json' > "$E/sante.corps"; lancer; attendre "/api/sante illisible" "" echec "/api/sante : ok ou base"
remise; echo 404 > "$E/hc.code"; lancer; attendre "signal refusé : noté, sans unité en échec" "$UN" signal-non-recu "non reçu par Healthchecks.io (HTTP 404)"
remise; : > "$E/actif"; echo 503 > "$E/accueil.code"; lancer; attendre "maintenance récente : signal « maintenance », site non lu" "POST /ping/SENTINELLE maintenance;" maintenance ""
remise; touch -d '119 minutes ago' "$E/actif"; lancer; attendre "maintenance de 1 h 59 : signal encore envoyé" "POST /ping/SENTINELLE maintenance;" maintenance ""
remise; touch -d '121 minutes ago' "$E/actif"; lancer; attendre "maintenance de 2 h 01 : plus aucun signal" "" maintenance-trop-longue "depuis plus de 2 heures"
remise; rm "${E:?}/hc-site"; lancer; attendre "secret absent : rien n'est fait, sans erreur" "" - "secret hc-site absent"
[ ! -s "$E/journal" ] && ok "secret absent : aucune requête" || ko "requête envoyée sans secret"
remise; echo 'https://exemple.org/SENTINELLE' > "$E/hc-site"; lancer; attendre "secret de forme inattendue : aucun signal" "" secret-invalide "forme inattendue"
remise; rm "${E:?}/active"; lancer; attendre "tâches non activées : aucune action" "" - "tâches non activées"

echo "== le script vise l'adresse publique, jamais une adresse locale ni --resolve ; l'unité n'est jamais en échec"
sed -E '/^#/d' "$ici/../bin/fws-sonde-site" > "$tmp/code"
grep -q '^SITE=https://fidwastafid.com$' "$tmp/code" && ! grep -qE -- '127\.0\.0\.1|--resolve|--connect-to|discord|fws-alerte' "$tmp/code" && ok "adresse publique, aucun message Discord" || ko "adresse locale, --resolve ou Discord dans la sonde"
grep -q 'canonical: "/", languages: LANGUES_ALTERNATES' "$ici/../../../apps/web/src/app/page.tsx" && ok "l'accueil du site déclare toujours le lien canonique attendu par la sonde" || ko "lien canonique de l'accueil modifié : adapter CANONIQUE dans fws-sonde-site"
grep -q '^ExecStart=-/usr/local/sbin/fws-sonde-site$' "$ici/../systemd/fws-sonde-site.service" && ok "ExecStart=-" || ko "ExecStart sans « - »"

echo "== preuves de verifier.sh"
# shellcheck disable=SC1090
source <(awk '/^verifier_sonde\(\)/,/^}/; /^verifier_minuteries\(\)/,/^}/' "$ici/../verifier.sh")
preuve() { echo "$1|$2|$3"; }
V="$tmp/verif"; mkdir -p "$V/secrets" "$V/taches" "$V/sonde"; export FWS_VERIF_ESSAI="$V"
voir() { local r; r="$(verifier_sonde)"; if [[ "$r" == "$2"* ]]; then ok "$1"; else ko "$1 : $r"; fi; }
voir "tâches non activées" "site_sonde|OK|tâches non activées"
: > "$V/taches/active"; voir "secret absent signalé" "site_sonde|KO|secret hc-site ABSENT"
echo x > "$V/secrets/hc-site"; voir "aucun passage" "site_sonde|KO|aucun passage"
echo "$(($(date +%s) - 60)) ok" > "$V/sonde/dernier"; voir "passage récent conforme" "site_sonde|OK|dernier passage il y a 6"
echo "$(($(date +%s) - 60)) maintenance" > "$V/sonde/dernier"; voir "maintenance" "site_sonde|OK|"
echo "$(($(date +%s) - 60)) echec" > "$V/sonde/dernier"; voir "site en échec" "site_sonde|KO|"
echo "$(($(date +%s) - 900)) ok" > "$V/sonde/dernier"; voir "sonde muette depuis 15 min" "site_sonde|KO|dernier passage il y a 15 min"
export FWS_SANTE_IMAGES="$ici/../bin/fws-sante-images"
systemctl() { return 0; }
[ "$(verifier_minuteries)" = "base_minuteries_taches|OK|11 minuteries activées et actives" ] && ok "11 minuteries attendues" || ko "$(verifier_minuteries)"
systemctl() { [ "$3" != "fws-sonde-site.timer" ]; }
[[ "$(verifier_minuteries)" == "base_minuteries_taches|KO|"*fws-sonde-site* ]] && ok "minuterie manquante nommée" || ko "$(verifier_minuteries)"
unset -f systemctl
echo "SONDE|$([ "$KO" -eq 0 ] && echo "essai réussi" || echo "$KO écart(s)")"
[ "$KO" -eq 0 ]
