#!/usr/bin/env bash
# Essai des tâches du serveur (DATA-4b) sur la base d'essai de base-test.sh (runner CI, jamais le serveur) :
# migrations propres au serveur, pg_cron en processus de fond, refus avant activation, envois (GitHub et Discord
# simulés en HTTPS local), échec d'envoi visible, purges, espace.
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"
install -m 0755 "$ici/../bin/fws-taches" /usr/local/sbin/fws-taches
SECRETS=/etc/fidwastafid/secrets
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }

echo "== migrations propres au serveur"
[ "$(sql "select count(*) from schema_migrations_serveur")" = "1" ] || ko "migration serveur non appliquée"
[ "$(sql "select to_regnamespace('vault') is null")" = "t" ] || ko "schéma vault encore présent"
[ "$(sql "select to_regprocedure('http_prive.poster(text,http_prive.http_header[],text)') is null")" = "t" ] || ko "http_prive.poster encore présente"
[ "$(sql "select to_regprocedure('public.verifier_declenchements()') is null")" = "t" ] || ko "verifier_declenchements encore présente"
ok "vault, http_prive.poster et verifier_declenchements retirés"
[ "$(sql "select count(*) from cron.job")" = "0" ] || ko "tâches pg_cron présentes avant activation"
ok "aucune tâche pg_cron avant activation"

echo "== refus avant activation"
rm -rf /var/lib/fidwastafid/taches
for t in pipeline controle resume purges espace; do
  if /usr/local/sbin/fws-taches "$t" >"$tmp/refus" 2>&1; then ko "$t accepté avant activation"; fi
  grep -q "non activées" "$tmp/refus" || ko "$t : message de refus inattendu"
done
ok "5 tâches refusées avant activation"
if /usr/local/sbin/fws-taches activer >"$tmp/refus" 2>&1; then ko "activer sans --supabase-desactive accepté"; fi
grep -q "deux planificateurs" "$tmp/refus" || ko "refus d'activation : message inattendu"
ok "activation refusée sans confirmation de la désactivation de pg_cron Supabase"

echo "== simulateur HTTPS (GitHub et Discord)"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$tmp/cle.pem" -out "$tmp/cert.pem" -days 1 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
echo 204 > "$tmp/code"; : > "$tmp/journal"
port=18443
python3 "$ici/taches-simulateur.py" "$port" "$tmp/cert.pem" "$tmp/cle.pem" "$tmp/journal" "$tmp/code" &
sim=$!
trap 'kill $sim 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -s -o /dev/null --cacert "$tmp/cert.pem" -X POST "https://localhost:$port/sonde" && break; sleep 0.5; done
: > "$tmp/journal"
export CI=true FWS_CA_ESSAI="$tmp/cert.pem" FWS_GITHUB_API="https://localhost:$port"
( umask 077; printf 'ghp_essai_ci_0000\n' > "$SECRETS/github-dispatch"; printf 'https://localhost:%s/api/webhooks/1/essai\n' "$port" > "$SECRETS/discord-alerte" )
install -d -m 0750 /var/lib/fidwastafid/taches && : > /var/lib/fidwastafid/taches/active
printf 'DISQUE_ATTENTION_PCT=101\nDISQUE_ANOMALIE_PCT=102\n' > /etc/fidwastafid/espace.conf

echo "== pipeline : déclenchement signé et noté"
/usr/local/sbin/fws-taches pipeline
grep -q '^/repos/Flakpak/fidwastafid/actions/workflows/pipeline-quotidien.yml/dispatches AUTH {"ref":"main"}$' "$tmp/journal" || { cat "$tmp/journal"; ko "requête de déclenchement inattendue"; }
[ "$(sql "select count(*) from public.declenchements where workflow='pipeline-quotidien.yml' and status_code=204")" = "1" ] || ko "demande non notée"
ok "déclenchement envoyé (jeton en en-tête, corps {\"ref\":\"main\"}) et noté (204)"
echo 401 > "$tmp/code"
if /usr/local/sbin/fws-taches pipeline 2>/dev/null; then ko "un refus GitHub (401) n'a pas fait échouer la tâche"; fi
[ "$(sql "select count(*) from public.declenchements where workflow='pipeline-quotidien.yml' and status_code=401")" = "1" ] || ko "échec non noté"
ok "refus GitHub (401) : tâche en échec et demande notée"
echo 204 > "$tmp/code"

echo "== pg_cron en processus de fond : un échec de tâche remonte au contrôle"
sql "select cron.schedule_in_database('fws-essai-echec', '* * * * *', 'select 1/0', 'fidwastafid', 'fws_taches')" >/dev/null
vu=""
for _ in $(seq 1 90); do
  vu="$(sql "select status from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'fws-essai-echec' order by d.start_time desc limit 1")"
  [ -n "$vu" ] && break
  sleep 2
done
[ "$vu" = "failed" ] || ko "pg_cron n'a pas exécuté la tâche d'essai (état : ${vu:-aucune exécution})"
ok "pg_cron a exécuté la tâche d'essai en tant que fws_taches (échec attendu relevé)"
: > "$tmp/journal"
/usr/local/sbin/fws-taches controle
grep -q 'fws-essai-echec : échec' "$tmp/journal" || { cat "$tmp/journal"; ko "l'échec de la tâche pg_cron n'apparaît pas dans le contrôle"; }
nb="$(wc -l < "$tmp/journal")"
attendu="$(sql "select count(*) from unnest(public.controle_messages())")"
[ "$nb" = "$attendu" ] || ko "$nb message(s) reçu(s), $attendu calculé(s) par la base"
ok "contrôle : $nb message(s) calculés par la base, tous reçus, dont l'échec de la tâche d'essai"
sql "delete from cron.job where jobname = 'fws-essai-echec'" >/dev/null

echo "== Discord : un envoi refusé fait échouer la tâche, tous les messages sont tentés"
echo 500 > "$tmp/code"; : > "$tmp/journal"
if /usr/local/sbin/fws-taches controle 2>/dev/null; then ko "un refus Discord (500) n'a pas fait échouer le contrôle"; fi
[ "$(wc -l < "$tmp/journal")" = "$(sql "select count(*) from unnest(public.controle_messages())")" ] || ko "tous les messages n'ont pas été tentés"
ok "refus Discord (500) : tâche en échec, tous les messages tentés"
echo 204 > "$tmp/code"
: > "$tmp/journal"
/usr/local/sbin/fws-taches resume
ok "résumé hebdomadaire : $(wc -l < "$tmp/journal") message(s) envoyé(s)"

echo "== webhook de forme inattendue refusé"
printf 'https://exemple.invalide/hook\n' > "$SECRETS/discord-alerte"
if /usr/local/sbin/fws-taches controle 2>/dev/null; then ko "webhook inattendu accepté"; fi
printf 'https://localhost:%s/api/webhooks/1/essai\n' "$port" > "$SECRETS/discord-alerte"
ok "refusé"

echo "== purges et espace"
/usr/local/sbin/fws-taches purges
/usr/local/sbin/fws-taches espace
ok "purges et surveillance de l'espace exécutées"

echo "== le jeton n'apparaît pas dans le journal du système"
[ "$(journalctl --no-pager -q 2>/dev/null | grep -c 'ghp_essai_ci_0000' || true)" = "0" ] || ko "le jeton apparaît dans le journal"
ok "jeton absent du journal"

echo "== texte du message d'écart et parité avec les messages d'origine"
cat > "$tmp/q1.sql" <<'SQL'
select count(*) from unnest(public.controle_messages()) m where m like '%aucun déclenchement par le serveur aujourd''hui%';
SQL
[ "$(psqlb -At -f - < "$tmp/q1.sql")" -ge 1 ] || ko "nouveau texte absent du contrôle"
cat > "$tmp/q2.sql" <<'SQL'
select count(*) from unnest(public.controle_messages()) m where m like '%pg_cron aujourd''hui%';
SQL
[ "$(psqlb -At -f - < "$tmp/q2.sql")" = "0" ] || ko "ancien texte encore présent"
# fonction d'origine (migration 0037), recréée sous un autre nom pour la comparaison
awk '/function http_prive.ecarts_du_jour/{p=1} p{print} p&&/^\$\$;/{exit}' packages/db/migrations/0037_http_synchrone.sql \
  | sed 's/http_prive\.ecarts_du_jour/ancien.ecarts_du_jour/' > "$tmp/ancien.sql"
sql "create schema if not exists ancien" >/dev/null
psqlb -f - < "$tmp/ancien.sql" >/dev/null
cat > "$tmp/parite.sql" <<'SQL'
select (select coalesce(array_agg(replace(m, 'aucun déclenchement pg_cron aujourd''hui', 'aucun déclenchement par le serveur aujourd''hui') order by m), '{}')
          from unnest(ancien.ecarts_du_jour()) m where m like '%pipeline-quotidien.yml%')
     = (select coalesce(array_agg(m order by m), '{}') from unnest(http_prive.ecarts_du_jour()) m);
SQL
cas=(
  "delete from public.declenchements"
  "delete from public.declenchements; insert into public.declenchements(workflow,status_code,erreur,demande_le) values ('pipeline-quotidien.yml',204,null,now())"
  "delete from public.declenchements; insert into public.declenchements(workflow,status_code,erreur,demande_le) values ('pipeline-quotidien.yml',500,null,now())"
  "delete from public.declenchements; insert into public.declenchements(workflow,status_code,erreur,demande_le) values ('pipeline-quotidien.yml',null,'timeout',now())"
  "delete from public.declenchements; insert into public.declenchements(workflow,status_code,erreur,demande_le) values ('pipeline-quotidien.yml',null,null,now())"
)
for s in "${cas[@]}"; do
  sql "$s" >/dev/null
  [ "$(psqlb -At -f - < "$tmp/parite.sql")" = "t" ] || { sql "select unnest(ancien.ecarts_du_jour())"; sql "select unnest(http_prive.ecarts_du_jour())"; ko "parité des messages : $s"; }
done
sql "delete from public.declenchements; drop schema ancien cascade" >/dev/null
ok "5 cas (aucun, 204, 500, erreur, ni code ni erreur) : messages identiques octet par octet à ceux d'origine, au seul remplacement de texte validé près"

echo "== activation par la commande (systemctl simulé) : la sauvegarde des images est activée, arrêtée et listée"
install -d "$tmp/bin"; : > "$tmp/systemctl.log"
cat > "$tmp/bin/systemctl" <<SYS
#!/usr/bin/env bash
echo "\$*" >> "$tmp/systemctl.log"
case "\$1" in is-enabled) echo enabled ;; is-active) echo active ;; esac
exit 0
SYS
chmod +x "$tmp/bin/systemctl"
rm -f /var/lib/fidwastafid/taches/active
PATH="$tmp/bin:$PATH" /usr/local/sbin/fws-taches activer --supabase-desactive >"$tmp/sortie-activer" 2>&1 || { cat "$tmp/sortie-activer"; ko "activer en échec"; }
grep -q "enable --now .*fws-images-sauvegarde.timer" "$tmp/systemctl.log" || ko "activer n'active pas fws-images-sauvegarde.timer"
grep -q "TACHES|fws-images-sauvegarde.timer|" "$tmp/sortie-activer" || ko "etat ne liste pas fws-images-sauvegarde.timer"
PATH="$tmp/bin:$PATH" /usr/local/sbin/fws-taches desactiver >/dev/null
grep -q "disable --now .*fws-images-sauvegarde.timer" "$tmp/systemctl.log" || ko "desactiver n'arrête pas fws-images-sauvegarde.timer"
ok "activer, etat et desactiver traitent aussi fws-images-sauvegarde.timer"
install -d -m 0750 /var/lib/fidwastafid/taches && : > /var/lib/fidwastafid/taches/active

echo "== activation interne de pg_cron (sans minuteries) puis désactivation"
sql "select public.activer_taches_internes()" >/dev/null
[ "$(sql "select count(*) from cron.job")" = "6" ] || ko "6 tâches pg_cron attendues après activation : $(sql "select count(*) from cron.job")"
sql "select jobname || ' ' || schedule from cron.job order by jobname" | sed 's/^/   /'
/usr/local/sbin/fws-base demarrer >/dev/null
[ "$(sql "select count(*) from cron.job")" = "6" ] || ko "un redémarrage de la base a retiré les tâches activées"
sql "select public.desactiver_taches_internes()" >/dev/null
/usr/local/sbin/fws-base demarrer >/dev/null
[ "$(sql "select count(*) from cron.job")" = "0" ] || ko "tâches pg_cron restantes après désactivation"
ok "6 tâches planifiées à l'activation, conservées au redémarrage, retirées à la désactivation"
sql "delete from public.declenchements" >/dev/null
sql "delete from cron.job_run_details" >/dev/null
rm -rf /var/lib/fidwastafid/taches /etc/fidwastafid/espace.conf "$SECRETS/github-dispatch" "$SECRETS/discord-alerte"
echo "TACHES|essai complet réussi"
