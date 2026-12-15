#!/usr/bin/env bash
# audience-test.sh — teste fws-audience contre une fausse API GraphQL locale (aucun réseau, aucun secret) :
# écriture du fichier du jour, agrégats seulement, idempotence, rattrapage, alerte en cas d'échec.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
T="$(mktemp -d)"
trap 'kill "${PID:-0}" 2>/dev/null || true; rm -rf "$T"' EXIT
mkdir -p "$T/etc" "$T/dest" "$T/bin"
cp etc/audience.graphql etc/audience.jq etc/audience-compte.json etc/audience-corps.jq etc/audience-sites.graphql etc/audience-sites.jq "$T/etc/"
printf 'SITE_TAG=0123456789abcdef0123456789abcdef\nDEPUIS=%s\n' "$(date -u -d '3 days ago' +%F)" > "$T/etc/audience.conf"
echo "jeton-de-test" > "$T/secret"
printf '#!/bin/sh\necho "ALERTE: $*" >> %s/alertes\n' "$T" > "$T/bin/fws-alerte"
chmod +x "$T/bin/fws-alerte"
sed -e "s#^DEST=.*#DEST=$T/dest#" -e "s#^ETC_OPS=.*#ETC_OPS=$T/etc#" -e "s#^SECRET=.*#SECRET=$T/secret#" \
    -e "s#/usr/local/sbin/fws-alerte#$T/bin/fws-alerte#" -e 's#install -d -m 0750 -o root -g root#install -d -m 0750#' \
    bin/fws-audience > "$T/fws-audience"

cat > "$T/api.mjs" <<'JS'
import http from 'node:http';
let mode = 'ok';
http.createServer((rq, rs) => { let b = ''; rq.on('data', d => b += d); rq.on('end', () => {
  if (rq.url === '/mode-ko') { mode = 'ko'; rs.end('x'); return; }
  rs.setHeader('content-type', 'application/json');
  if (mode === 'ko') { rs.end(JSON.stringify({ errors: [{ message: 'authentication error' }], data: null })); return; }
  if (b.includes('accountTag } } }')) { rs.end(JSON.stringify({ data: { viewer: { accounts: [{ accountTag: 'acc1' }] } } })); return; }
  const g = (c, dimensions, v) => [{ count: c, sum: { visits: v }, dimensions }];
  rs.end(JSON.stringify({ data: { viewer: { accounts: [{ total: [{ count: 120, sum: { visits: 80 } }],
    pages: g(70, { requestPath: '/' }, 50), provenances: g(20, { refererHost: '' }, 10),
    pays: g(100, { countryName: 'MA' }, 60), appareils: g(120, { deviceType: 'mobile' }, 80) }] } } }));
}); }).listen(8799, '127.0.0.1');
JS
node "$T/api.mjs" & PID=$!
for _ in {1..50}; do curl -fsS -o /dev/null http://127.0.0.1:8799/ping && break; sleep 0.2; done
curl -fsS -o /dev/null http://127.0.0.1:8799/ping || { echo "fausse API injoignable"; exit 1; }
export FWS_AUDIENCE_API=http://127.0.0.1:8799/

ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }

bash "$T/fws-audience" >/dev/null
hier="$(date -u -d yesterday +%F)"
[ "$(find "$T/dest" -name '*.json' | wc -l)" -eq 3 ] && ok "rattrapage : trois journées écrites" || ko "rattrapage"
jq -e '.visites == 80 and .pages_vues == 120 and .pays[0].valeur == "MA" and .provenances[0].valeur == "(direct)" and .pages[0].chemin == "/"' "$T/dest/$hier.json" >/dev/null && ok "contenu : visites, pages vues, pages, provenances, pays" || ko "contenu"
! grep -qiE '"(ip|adresse|identifiant|user|cookie)' "$T/dest/$hier.json" && ok "aucune clé d'identifiant ou d'adresse" || ko "identifiants"
[ "$(stat -c %a "$T/dest/$hier.json")" = "640" ] && ok "fichier en 0640" || ko "permissions"
bash "$T/fws-audience" >/dev/null
[ "$(find "$T/dest" -name '*.json' | wc -l)" -eq 3 ] && ok "relance idempotente : toujours trois fichiers" || ko "idempotence"
bash "$T/fws-audience" --jour "$hier" >/dev/null
[ "$(find "$T/dest" -name '*.json' | wc -l)" -eq 3 ] && ok "--jour réécrit sans doublon" || ko "--jour"
curl -fsS http://127.0.0.1:8799/mode-ko >/dev/null
if bash "$T/fws-audience" >/dev/null 2>&1; then ko "l'échec doit sortir en erreur"; else ok "API en erreur : sortie en échec"; fi
grep -q "ALERTE: ❌ Historique d'audience en échec" "$T/alertes" && ok "alerte Discord déclenchée" || ko "alerte"
! grep -q "jeton-de-test" "$T/alertes" && ok "le jeton n'apparaît pas dans l'alerte" || ko "fuite du jeton"
echo "Tous les tests passent"
