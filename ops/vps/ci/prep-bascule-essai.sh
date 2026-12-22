#!/usr/bin/env bash
# PREP-BASCULE — essais des commandes « compte admin de la production » et « essai signé de la production », refus compris, sur la
# base d'essai basculée de bascule-essai-complet.sh (vrai PostgreSQL, vraies migrations). Appelé par lui, jamais sur le serveur.
# Simulés : le conteneur web (faux serveur sur 127.0.0.1:3000 qui vérifie lui-même la signature et le jeton, puis écrit le nonce)
# et sa recréation. Le programme d'appel signé est celui de la commande, exécuté par le node de la machine d'essai.
set -euo pipefail
[ "${CI:-}" = "true" ] && [ -s /etc/fidwastafid/ci-essai ] || { echo "refusé hors CI" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
: "${FWS_APP_ENV:?}" "${FWS_BASCULE_MAINTENANCE:?}"
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
t="$(mktemp -d)"
faux_pid=""
nettoyer() { [ -z "$faux_pid" ] || kill "$faux_pid" 2>/dev/null || true; rm -rf "$t"; }
trap nettoyer EXIT
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }
install -m 0755 "$ici/../bin/fws-recette-admin" "$ici/../bin/fws-ingestion" "$ici/../bin/fws-recette-commun" \
  "$ici/../bin/fws-donnees-commun" /usr/local/sbin/

# ── A. Compte administrateur de la production ─────────────────────────────────────────────────────────────────────────
U1=00000000-0000-4000-8000-0000000000a1; U2=00000000-0000-4000-8000-0000000000a2
sql "insert into auth_app.\"user\" (id, name, email, \"emailVerified\") values ('$U1', 'prep-un', 'prep.un@essai.test', true), ('$U2', 'prep-deux', 'prep.deux@essai.test', false);
     insert into public.users (id, public_id, pseudo) values ('$U1', 'prepaaaaaa', 'prep-un'), ('$U2', 'prepbbbbbb', 'prep-deux')" >/dev/null
admin() { /usr/local/sbin/fws-appliquer "$@" > "$t/admin.log" 2>&1; }
admins() { sql "select count(*) from public.admins where id in ('$U1', '$U2')"; }

cp "$FWS_APP_ENV" "$t/app-env.serveur"
sed -i 's#^DATABASE_URL=.*#DATABASE_URL=postgres://x:y@db.essai.supabase.co:5432/postgres#' "$FWS_APP_ENV"
admin --admin production prep.un@essai.test && ko "admin accepté alors que DATABASE_URL n'est pas celle du serveur"
cp "$t/app-env.serveur" "$FWS_APP_ENV"
grep -q "DATABASE_URL n'est pas la base du serveur" "$t/admin.log" || { cat "$t/admin.log"; ko "motif du refus (base)"; }
admin --admin production inconnu@essai.test && ko "compte inexistant accepté"
grep -q 'aucun compte in\*\*\*@essai.test' "$t/admin.log" || { cat "$t/admin.log"; ko "motif du refus (compte)"; }
admin --admin production prep.deux@essai.test && ko "adresse non confirmée acceptée"
grep -q "n'est pas confirmée" "$t/admin.log" || { cat "$t/admin.log"; ko "motif du refus (confirmation)"; }
admin --admin recette prep.un@essai.test && ko "--admin accepte une autre cible que production"
admin --admin-totp-reinit prep.un@essai.test production && ko "réinitialisation d'un compte non admin acceptée"
[ "$(admins)" = 0 ] || ko "un refus a écrit dans admins"
ok "compte admin : base hors serveur, compte absent, adresse non confirmée, autre cible, TOTP d'un non-admin : refusés, rien d'écrit"

admin --admin production PREP.un@essai.test || { cat "$t/admin.log"; ko "ajout admin en échec"; }
[ "$(sql "select count(*) from public.admins where id = '$U1'")" = 1 ] && [ "$(admins)" = 1 ] || ko "compte absent de admins"
! grep -qi 'prep\.un@' "$t/admin.log" || ko "adresse en clair dans la sortie"
admin --admin production prep.un@essai.test || ko "second ajout en échec"
sql "insert into auth_app.admin_totp (user_id, secret, actif) values ('$U1', 'x', true);
     insert into auth_app.\"session\" (id, \"expiresAt\", token, \"userId\") values (gen_random_uuid(), now() + interval '1 day', 'jeton-session-essai', '$U1')" >/dev/null
admin --admin-totp-reinit prep.un@essai.test production || { cat "$t/admin.log"; ko "réinitialisation TOTP en échec"; }
[ "$(sql "select (select count(*) from auth_app.admin_totp where user_id = '$U1') + (select count(*) from auth_app.\"session\" where \"userId\" = '$U1')")" = 0 ] || ko "TOTP ou sessions restants"
[ "$(sql "select count(*) from public.journal_audit where admin_id = '$U1' and action = 'totp_reinitialise'")" = 1 ] || ko "trace d'audit absente"
! grep -q 'prep\.un@' "$t/admin.log" || ko "adresse en clair dans la sortie"
ok "compte admin confirmé ajouté (rejouable), TOTP réinitialisé et tracé, adresse masquée"

# ── B. Essai signé de la production ───────────────────────────────────────────────────────────────────────────────────
cat > "$t/faux.py" <<'PY'
import hashlib, hmac, http.server, json, os, re, subprocess, sys
env_f, mode_f = sys.argv[1], sys.argv[2]
def env(nom):
    for l in open(env_f):
        if l.startswith(nom + "="):
            return l.rstrip("\n").split("=", 1)[1]
    return ""
def sql(q):
    return subprocess.run(["docker", "exec", "-i", "-u", "postgres", "fws-base-postgres-1", "psql", "-X", "-q", "-At",
                           "-v", "ON_ERROR_STOP=1", "-d", "fidwastafid", "-c", q], check=True, capture_output=True, text=True).stdout.strip()
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def rep(self, code, corps):
        d = json.dumps(corps).encode()
        self.send_response(code); self.send_header("Content-Length", str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_GET(self):
        ouvert = env("INGESTION_ACTIVE") == "on"
        if self.path == "/api/sante":
            return self.rep(200, {"ok": True, "ingestion": "ok" if ouvert else "ferme"})
        if self.path != "/api/v1/ingestion/runs/jour" or not ouvert:
            return self.rep(503, {})
        mode = open(mode_f).read().strip() if os.path.exists(mode_f) else ""
        if mode == "panne":
            return self.rep(500, {})
        h, n = self.headers.get("X-FWS-Horodatage", ""), self.headers.get("X-FWS-Nonce", "")
        texte = "\n".join(["GET", self.path, h, n, hashlib.sha256(b"").hexdigest()]).encode()
        attendue = hmac.new(env("INGESTION_CLE_SIGNATURE").encode(), texte, hashlib.sha256).hexdigest()
        jeton = self.headers.get("Authorization", "").removeprefix("Bearer ")
        emp = hashlib.sha256(jeton.encode()).hexdigest()
        ident = sql("select id from public.ingestion_jetons where actif and empreinte = '%s'" % emp)
        if not (hmac.compare_digest(attendue, self.headers.get("X-FWS-Signature", "")) and ident and re.fullmatch(r"[A-Za-z0-9_-]{16,128}", n)):
            return self.rep(401, {})
        if mode != "sans-ecriture":
            sql("insert into public.ingestion_nonces (nonce, jeton_id) values ('%s', %s)" % (n, ident))
        return self.rep(200, {})
http.server.HTTPServer(("127.0.0.1", 3000), H).serve_forever()
PY
python3 "$t/faux.py" "$FWS_APP_ENV" "$t/mode" & faux_pid=$!
for _ in $(seq 1 20); do curl -s -o /dev/null http://127.0.0.1:3000/api/sante && break; sleep 0.5; done
printf '#!/usr/bin/env bash\necho recree >> "%s"\n' "$t/recreations" > "$t/recreer.sh"; chmod +x "$t/recreer.sh"
export FWS_ESSAI_WEB_RECREER="$t/recreer.sh"
FWS_ESSAI_NODE="$(command -v node)"; export FWS_ESSAI_NODE

sql "insert into public.ingestion_jetons (nom, empreinte) values ('collecte', '$(printf 'c%.0s' {1..64})') on conflict (nom) do update set actif = true" >/dev/null
collecte() { sql "select empreinte || actif::text || coalesce(dernier_usage::text, '') from public.ingestion_jetons where nom = 'collecte'"; }
collecte_avant="$(collecte)"
jeton_essai() { sql "select coalesce(string_agg(empreinte || actif::text, ','), 'aucun') from public.ingestion_jetons where nom = 'essai-bascule'"; }
jeton_avant="$(jeton_essai)"
interrupteur() { grep -m1 '^INGESTION_ACTIVE=' "$FWS_APP_ENV" | cut -d= -f2-; }
essai() { /usr/local/sbin/fws-appliquer --ingestion essai-production > "$t/essai.log" 2>&1; }
intact() { [ "$(jeton_essai)" = "$jeton_avant" ] && [ ! -e "$t/recreations" ]; }

mv "$FWS_BASCULE_MAINTENANCE" "$t/temoin"
essai && ko "essai accepté hors maintenance"
mv "$t/temoin" "$FWS_BASCULE_MAINTENANCE"
grep -q "n'est pas en maintenance" "$t/essai.log" && intact || { cat "$t/essai.log"; ko "refus hors maintenance"; }
cp "$FWS_APP_ENV" "$t/app-env.serveur"
for v in DATABASE_URL INGESTION_DATABASE_URL; do
  sed -i "s#^$v=.*#$v=postgres://x:y@db.essai.supabase.co:5432/postgres#" "$FWS_APP_ENV"
  essai && ko "essai accepté avec $v hors du serveur"
  grep -q "$v n'est pas la base du serveur" "$t/essai.log" && intact || { cat "$t/essai.log"; ko "refus $v"; }
  cp "$t/app-env.serveur" "$FWS_APP_ENV"
done
ok "essai signé : refusé hors maintenance et avec une base hors du serveur, rien d'écrit"

# les valeurs secrètes ne sortent jamais
sans_secret() { ! grep -qF "$(grep -m1 '^INGESTION_CLE_SIGNATURE=' "$FWS_APP_ENV" | cut -d= -f2-)" "$t/essai.log" && ! grep -qE '[A-Za-z0-9_-]{43}' "$t/essai.log"; }
essai || { cat "$t/essai.log"; ko "essai signé en échec"; }
grep -q 'appel signé : HTTP 200 ; une ligne de plus' "$t/essai.log" || { cat "$t/essai.log"; ko "preuve absente"; }
[ "$(interrupteur)" = off ] || ko "INGESTION_ACTIVE non remis à off"
[ "$(sql "select actif::text from public.ingestion_jetons where nom = 'essai-bascule'")" = false ] || ko "jeton d'essai non révoqué"
[ "$(collecte)" = "$collecte_avant" ] || ko "jeton « collecte » modifié"
[ "$(wc -l < "$t/recreations")" = 2 ] || ko "web recréé $(wc -l < "$t/recreations") fois au lieu de 2"
sans_secret || ko "un secret apparaît dans la sortie"
ok "essai signé : HTTP 200, une ligne de plus, jeton révoqué, INGESTION_ACTIVE=off, « collecte » intact, aucun secret affiché"

for mode in panne sans-ecriture; do
  echo "$mode" > "$t/mode"
  essai && ko "essai réussi malgré « $mode »"
  [ "$(interrupteur)" = off ] || { cat "$t/essai.log"; ko "$mode : INGESTION_ACTIVE non remis à off"; }
  [ "$(sql "select actif::text from public.ingestion_jetons where nom = 'essai-bascule'")" = false ] || ko "$mode : jeton non révoqué"
  sans_secret || ko "$mode : un secret apparaît dans la sortie"
done
[ "$(collecte)" = "$collecte_avant" ] || ko "jeton « collecte » modifié"
ok "essai signé en échec (HTTP 500, ou aucune ligne écrite) : code d'échec, jeton révoqué, INGESTION_ACTIVE=off"

# données d'essai retirées (le jeton « collecte » reste : la bascule suivante exige un jeton actif)
sql "delete from public.ingestion_nonces where jeton_id in (select id from public.ingestion_jetons where nom = 'essai-bascule');
     delete from public.ingestion_jetons where nom = 'essai-bascule';
     delete from public.journal_audit where admin_id in ('$U1', '$U2');
     delete from public.admins where id in ('$U1', '$U2');
     delete from public.users where id in ('$U1', '$U2');
     delete from auth_app.\"user\" where id in ('$U1', '$U2')" >/dev/null
echo "PREP-BASCULE-ESSAI|réussi"
