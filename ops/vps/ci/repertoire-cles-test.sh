#!/usr/bin/env bash
# repertoire-cles-test.sh — essai de « verifier.sh --repertoire-cles » (BOT-2), sur le runner CI (jamais le serveur).
# Aucun réseau : « curl » est remplacé par un site simulé qui signe avec openssl, sans le code du site ; « sleep » est abrégé.
set -uo pipefail
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"; export tmp
trap 'sudo rm -rf "${tmp:?}"' EXIT
KO=0
mkdir "$tmp/bin" "$tmp/secrets"
openssl genpkey -algorithm ed25519 -out "$tmp/cle.pem" 2>/dev/null

cat > "$tmp/bin/sleep" <<'S'
#!/usr/bin/env bash
echo "$1" >> "$tmp/pauses"
S
cat > "$tmp/bin/curl" <<'S'
#!/usr/bin/env bash
# site simulé : curl … -D <en-têtes> -o <corps> … <adresse> ; $MODE choisit le défaut
while [ $# -gt 0 ]; do case "$1" in -D) e="$2"; shift 2 ;; -o) c="$2"; shift 2 ;; -w|--max-time) shift 2 ;; http*) echo "$1" >> "$tmp/adresses"; shift ;; *) shift ;; esac; done
[ "$MODE" = "panne" ] && exit 6
if [ "$MODE" = "503" ]; then : > "$e"; : > "$c"; printf 503; exit 0; fi
if [ "$MODE" = "figee" ] && [ -e "$tmp/fige.e" ]; then cp "$tmp/fige.e" "$e"; cp "$tmp/fige.c" "$c"; printf 200; exit 0; fi
url64() { base64 -w0 | tr '+/' '-_' | tr -d '='; }
x="$(openssl pkey -in "$tmp/cle.pem" -pubout -outform DER | tail -c 32 | url64)"
keyid="$(printf '{"crv":"Ed25519","kty":"OKP","x":"%s"}' "$x" | openssl dgst -sha256 -binary | url64)"
t="$(date +%s)"; [ "$MODE" = "perimee" ] && t=$((t - 301))
p="(\"@authority\";req);alg=\"ed25519\";keyid=\"$keyid\";nonce=\"$(openssl rand -base64 64 | tr -d '\n')\";tag=\"http-message-signatures-directory\";created=$t;expires=$((t + 300))"
hote=fidwastafid.com; [ "$MODE" = "autre-hote" ] && hote=www.fidwastafid.com
printf '"@authority";req: %s\n"@signature-params": %s' "$hote" "$p" > "$tmp/base"
s="$(openssl pkeyutl -sign -inkey "$tmp/cle.pem" -rawin -in "$tmp/base" | base64 -w0)"
{ printf 'HTTP/2 200\r\ncontent-type: application/http-message-signatures-directory+json\r\n'
  [ "$MODE" = "sans-no-store" ] || printf 'cache-control: no-store\r\n'
  case "$MODE" in cache) printf 'cf-cache-status: HIT\r\n' ;; age) printf 'age: 12\r\n' ;; *) printf 'cf-cache-status: DYNAMIC\r\n' ;; esac
  printf 'signature-input: sig1=%s\r\nsignature: sig1=:%s:\r\n\r\n' "$p" "$s"; } > "$e"
printf '{"keys":[{"kty":"OKP","crv":"Ed25519","x":"%s"}]}' "$x" > "$c"
cp "$e" "$tmp/fige.e"; cp "$c" "$tmp/fige.c"
printf 200
S
chmod +x "$tmp/bin/"*

# verifier.sh fixe son PATH : les deux remplaçants sont placés devant, dans une copie d'essai
sed "s#^export PATH=#export PATH=$tmp/bin:#" "$ici/../verifier.sh" > "$tmp/verifier.sh"
essai() { # mode attendu(OK|KO) motif
  rm -f "$tmp"/fige.* "$tmp/pauses" "$tmp/adresses"
  local out; out="$(MODE="$1" FWS_SECRETS_ESSAI="$tmp/secrets" bash "$tmp/verifier.sh" --repertoire-cles 2>&1)"
  if [ "$(wc -l <<<"$out")" -eq 1 ] && grep -qF "PREUVE|site_repertoire_cles|$2|" <<<"$out" && grep -qF -- "$3" <<<"$out" && ! grep -q SENTINELLE <<<"$out"; then echo "ok : $1 → $2"
  else echo "KO : $1 → $2 attendu : $out" >&2; KO=$((KO + 1)); fi
}

echo "APP_ENV=production" > "$tmp/secrets/app-env"
essai conforme OK "absent de app-env"
[ ! -e "$tmp/adresses" ] && echo "ok : clé absente, aucune lecture" || { echo "KO : lecture sans clé" >&2; KO=$((KO + 1)); }
echo 'WEB_BOT_AUTH_PRIVATE_KEY={"d":"SENTINELLE"}' >> "$tmp/secrets/app-env"
essai conforme OK "signatures différentes et valides"
if [ "$(cat "$tmp/pauses")" = "10" ] && [ "$(sort -u "$tmp/adresses")" = "https://fidwastafid.com/.well-known/http-message-signatures-directory" ] && [ "$(wc -l < "$tmp/adresses")" -eq 2 ]; then echo "ok : deux lectures de l'adresse publique, 10 s d'écart"
else echo "KO : lectures ou écart inattendus" >&2; KO=$((KO + 1)); fi
essai figee KO "même signature"
essai perimee KO "plus de 5 minutes"
essai autre-hote KO "signature invalide"
essai cache KO "cache par Cloudflare"
essai age KO "cache par Cloudflare"
essai sans-no-store KO "no-store absent"
essai 503 KO "HTTP 503"
essai panne KO "HTTP"
[ "$KO" -eq 0 ] || { echo "$KO échec(s)" >&2; exit 1; }
echo "répertoire de clés : essais conformes"
