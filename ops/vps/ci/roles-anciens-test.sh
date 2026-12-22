#!/usr/bin/env bash
# Essai des rôles d'un serveur DÉJÀ INSTALLÉ (runner CI, jamais le serveur) : la base est démarrée avec les rôles d'origine
# (base-roles.sql du 16/12/2026, commit 5c69f77), puis le vrai « fws-base demarrer » est joué. Prouve que les options changées après la
# création (fws_taches : LOGIN ; fws_proprietaire : BYPASSRLS) atteignent ces rôles, que l'activation réelle des tâches réussit et que
# pg_cron exécute une tâche en tant que fws_taches. Lancé par base-test.sh AVANT la base vierge ; tout est effacé à la fin.
#   usage (root, depuis la racine du dépôt) : ops/vps/ci/roles-anciens-test.sh <image PostgreSQL>
set -euo pipefail
image="${1:?image}"
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
[ ! -e "$RACINE/postgres" ] || { echo "une base existe déjà : refusé" >&2; exit 2; }
ORIGINE=5c69f77
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }

# les deux requêtes de fws-verifier --base, telles quelles
for v in SQL_ROLE_TACHES SQL_ROLE_PROPRIETAIRE; do
  ligne="$(sed -n "s/^ *local $v=\(.*\)\$/\1/p" "$ici/../verifier.sh")"
  [ -n "$ligne" ] || ko "$v introuvable dans verifier.sh"
  eval "$v=$ligne"
done
verdicts() { echo "$(sql "$SQL_ROLE_TACHES") $(sql "$SQL_ROLE_PROPRIETAIRE")"; }
SQL_OPTIONS="select rolname, rolcanlogin, rolbypassrls, rolconnlimit, rolsuper, rolinherit, rolreplication, rolcreaterole, rolcreatedb from pg_roles where rolname like 'fws\\_%' or rolname in ('anon', 'authenticated', 'service_role', 'lecture_analytique') order by rolname"

echo "== base démarrée avec les rôles d'origine ($ORIGINE)"
secret_creer base-pg-postgres
install -d -m 0700 -o root -g root "$RACINE/postgres"
install -d -m 0700 -o 999 -g 999 "$RACINE/wal"
printf 'PG_IMAGE=%s\n' "$image" > "$BASE_IMAGES"
dcb up -d --wait postgres >/dev/null
git show "$ORIGINE:ops/vps/etc/base-roles.sql" > "$tmp/roles-origine.sql"
psqlb -f - < "$tmp/roles-origine.sql" >/dev/null
[ "$(verdicts)" = "f f" ] || ko "rôles d'origine : les deux contrôles de fws-verifier devraient échouer ($(verdicts))"
sql "$SQL_OPTIONS" > "$tmp/origine"
sql "create extension if not exists pg_cron" >/dev/null
if sql "select cron.schedule_in_database('essai-origine', '* * * * *', 'select 1', 'fidwastafid', 'fws_taches')" >"$tmp/refus" 2>&1; then
  ko "pg_cron accepte fws_taches sans LOGIN : l'essai ne reproduit pas le défaut"
fi
grep -q 'can not log in' "$tmp/refus" || { cat "$tmp/refus"; ko "refus de pg_cron : message inattendu"; }
ok "défaut reproduit : les deux contrôles échouent et pg_cron refuse fws_taches"

echo "== fws-base demarrer sur ces rôles"
/usr/local/sbin/fws-base demarrer
[ "$(verdicts)" = "t t" ] || ko "attributs non remis au niveau ($(verdicts))"
[ "$(sql "select rolpassword is null from pg_authid where rolname = 'fws_taches'")" = "t" ] || ko "fws_taches a un mot de passe"
sql "$SQL_OPTIONS" > "$tmp/apres"
changes="$(diff "$tmp/origine" "$tmp/apres" | sed -n 's/^> \([a-z_]*\)|.*/\1/p' | sort | tr '\n' ' ' || true)"
[ "$changes" = "fws_planif fws_proprietaire fws_taches " ] || { diff "$tmp/origine" "$tmp/apres" || true; ko "rôles changés : $changes"; }
ok "LOGIN et BYPASSRLS posés, fws_taches sans mot de passe ; seul ajout : fws_planif (nouveau rôle), aucun autre rôle changé"
psqlb -f - < "$OPS/vps/etc/base-roles.sql" >/dev/null
sql "$SQL_OPTIONS" | cmp -s - "$tmp/apres" || ko "rejouer base-roles.sql change encore quelque chose"
ok "base-roles.sql rejoué : aucun changement"

echo "== activation réelle des tâches (systemctl simulé)"
install -m 0755 "$ici/../bin/fws-taches" /usr/local/sbin/fws-taches
( umask 077; printf 'ghp_essai_ci_0000\n' > "$SECRETS/github-dispatch"; printf 'https://localhost:1/api/webhooks/1/essai\n' > "$SECRETS/discord-alerte" )
printf '#!/usr/bin/env bash\nexit 0\n' > /usr/local/bin/systemctl
chmod +x /usr/local/bin/systemctl
FWS_CA_ESSAI=essai /usr/local/sbin/fws-taches activer --supabase-desactive >"$tmp/activer" 2>&1 || { cat "$tmp/activer"; ko "activation en échec"; }
[ "$(sql "select count(*) from cron.job where active and username = 'fws_taches'")" = "6" ] || ko "6 tâches de fws_taches attendues"
ok "activation réussie : 6 tâches pg_cron actives, toutes en tant que fws_taches"
sql "select cron.schedule_in_database('essai-role', '* * * * *', 'select public.purger_ingestion_nonces()', 'fidwastafid', 'fws_taches')" >/dev/null
vu=""
for _ in $(seq 1 90); do
  vu="$(sql "select d.username || ' ' || d.status from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'essai-role' and d.status in ('succeeded', 'failed') order by d.start_time desc limit 1")"
  [ -n "$vu" ] && break
  sleep 1
done
[ "$vu" = "fws_taches succeeded" ] || ko "tâche non exécutée par fws_taches (état : ${vu:-aucune exécution})"
ok "pg_cron a exécuté une vraie fonction planifiée en tant que fws_taches (succeeded)"

echo "== remise à zéro : l'essai suivant part d'une base vierge"
dcb down -v >/dev/null 2>&1
rm -f /usr/local/bin/systemctl "$BASE_IMAGES" "$SECRETS"/base-pg-* "$SECRETS/github-dispatch" "$SECRETS/discord-alerte"
rm -rf /var/lib/fidwastafid/taches "${RACINE:?}/postgres" "${RACINE:?}/wal" "${tmp:?}"
echo "ROLES|essai complet réussi"
