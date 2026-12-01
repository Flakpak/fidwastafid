#!/usr/bin/env bash
# PREUVE TEMPORAIRE (CRON-1, phase 5 bis, étape 1) — retirée avant la PR.
set -euo pipefail
q() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qAt "$@"; }

echo "== rôle : $(q -c 'select current_user')"
q -c "create schema http_prive authorization postgres"
q -c "revoke all on schema http_prive from public, anon, authenticated, service_role"
q -c "create extension http with schema http_prive"
echo "== extension : $(q -c "select extversion||' '||extnamespace::regnamespace||' ext='||extowner::regrole from pg_extension where extname='http'")"
echo "== schéma : $(q -c "select nspowner::regrole||' '||coalesce(nspacl::text,'defaut') from pg_namespace where nspname='http_prive'")"
echo "== fonctions : $(q -c "select distinct proowner::regrole from pg_proc where pronamespace='http_prive'::regnamespace")"

q <<'SQL'
create function public.preuve_http(p_url text) returns integer
language plpgsql security definer set search_path = '' as $$
declare r http_prive.http_response;
begin
  perform http_prive.http_reset_curlopt();
  perform http_prive.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000');
  perform http_prive.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '10000');
  r := http_prive.http_post(p_url, '{"text":"preuve"}', 'application/json');
  return r.status;
end $$;
SQL
echo "== http_post depuis une fonction SECURITY DEFINER : HTTP $(q -c "select public.preuve_http('https://api.github.com/markdown')")"
echo "== options curl posées : $(q -c "select public.preuve_http('https://api.github.com/markdown'); select string_agg(curlopt||'='||value, ' ') from http_prive.http_list_curlopt()" | tr '\n' ' ')"

for u in https://expired.badssl.com/ https://self-signed.badssl.com/ https://wrong.host.badssl.com/; do
  if s=$(q -c "select public.preuve_http('$u')" 2>&1); then echo "== CERTIFICAT INVALIDE ACCEPTÉ : $u -> $s"; exit 1; else echo "== certificat refusé : $u -> $(echo "$s" | head -1)"; fi
done

# Rôle de TEST, sans aucun droit, propre à cette base jetable.
q -c "create role role_test_ci_sans_droit login password 'test-ci'"
URL_TEST=${DATABASE_URL/postgres:fidwastafid@/role_test_ci_sans_droit:test-ci@}
if s=$(psql "$URL_TEST" -v ON_ERROR_STOP=1 -qAt -c "select (http_prive.http_post('https://api.github.com/markdown','{}','application/json')).status" 2>&1); then
  echo "== ÉCHEC : le rôle de test a pu appeler http_post ($s)"; exit 1
else
  echo "== rôle de test : $(echo "$s" | head -1)"
  echo "$s" | grep -qE "permission denied for schema http_prive" || { echo "== ÉCHEC : erreur inattendue"; exit 1; }
fi
echo "== USAGE : $(q -c "select string_agg(rolname||'='||has_schema_privilege(oid,'http_prive','usage'), ' ' order by rolname) from pg_roles where rolname not like 'pg\_%'")"
q -c "begin; drop extension pg_net; select 'net restant : '||count(*) from pg_namespace where nspname='net'; rollback"
echo "== drop extension pg_net par postgres : possible (annulé)"
