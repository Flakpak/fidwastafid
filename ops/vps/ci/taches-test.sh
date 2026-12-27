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
install -m 0644 "$ici/../bin/fws-sante-images" /usr/local/sbin/fws-sante-images
SECRETS=/etc/fidwastafid/secrets
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }

echo "== migrations propres au serveur"
attendues="$(find packages/db/migrations-serveur -name '*.sql' | wc -l)"
[ "$(sql "select count(*) from schema_migrations_serveur")" = "$attendues" ] || ko "migrations serveur non appliquées ($attendues attendues)"
[ "$(sql "select to_regnamespace('vault') is null")" = "t" ] || ko "schéma vault encore présent"
[ "$(sql "select to_regprocedure('http_prive.poster(text,http_prive.http_header[],text)') is null")" = "t" ] || ko "http_prive.poster encore présente"
[ "$(sql "select to_regprocedure('public.verifier_declenchements()') is null")" = "t" ] || ko "verifier_declenchements encore présente"
ok "vault, http_prive.poster et verifier_declenchements retirés"
[ "$(sql "select count(*) from cron.job")" = "0" ] || ko "tâches pg_cron présentes avant activation"
ok "aucune tâche pg_cron avant activation"

echo "== refus avant activation"
rm -rf /var/lib/fidwastafid/taches
for t in pipeline controle resume purges espace securite surveillance; do
  if /usr/local/sbin/fws-taches "$t" >"$tmp/refus" 2>&1; then ko "$t accepté avant activation"; fi
  grep -q "non activées" "$tmp/refus" || ko "$t : message de refus inattendu"
done
ok "7 tâches refusées avant activation"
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

echo "== securite et surveillance : liste fermée, hors fenêtres interdites, sans noter dans la base (APRES-BASCULE-1)"
install -d /usr/local/lib && install -m 0755 "$ici/../../securite/fenetres.sh" /usr/local/lib/fws-fenetres
avant="$(sql "select count(*) from public.declenchements")"
permis="$(date -u -d '2026-12-23 09:17 UTC' +%s)"; interdit="$(date -u -d '2026-12-23 05:07 UTC' +%s)"
for couple in securite:securite-quotidienne.yml surveillance:surveillance-site.yml; do
  t="${couple%%:*}"; w="${couple#*:}"
  : > "$tmp/journal"
  FWS_MAINTENANT="$permis" /usr/local/sbin/fws-taches "$t" >/dev/null || ko "$t : refusé à une heure permise"
  [ "$(cat "$tmp/journal")" = "/repos/Flakpak/fidwastafid/actions/workflows/$w/dispatches AUTH {\"ref\":\"main\"}" ] || { cat "$tmp/journal"; ko "$t : requête inattendue"; }
  : > "$tmp/journal"
  FWS_MAINTENANT="$interdit" /usr/local/sbin/fws-taches "$t" > "$tmp/refus" || ko "$t : une fenêtre interdite ne doit pas mettre l'unité en échec"
  [ ! -s "$tmp/journal" ] && grep -q "non déclenché : fenêtre interdite" "$tmp/refus" || ko "$t : déclenché dans une fenêtre interdite"
  echo 422 > "$tmp/code"
  if FWS_MAINTENANT="$permis" /usr/local/sbin/fws-taches "$t" >/dev/null 2>&1; then ko "$t : une réponse autre que 204 n'a pas fait échouer la tâche"; fi
  echo 204 > "$tmp/code"
done
: > "$tmp/journal"; mv "$SECRETS/github-dispatch" "$tmp/jeton-ecarte"
for t in pipeline securite surveillance; do
  if FWS_MAINTENANT="$permis" /usr/local/sbin/fws-taches "$t" >/dev/null 2>&1; then ko "$t : jeton absent, la tâche devait échouer"; fi
done
mv "$tmp/jeton-ecarte" "$SECRETS/github-dispatch"
[ ! -s "$tmp/journal" ] || ko "une requête est partie sans jeton"
if FWS_MAINTENANT=illisible /usr/local/sbin/fws-taches securite >/dev/null 2>&1; then ko "fenêtres illisibles : déclenchement accepté"; fi
[ "$(sql "select count(*) from public.declenchements")" = "$avant" ] || ko "un déclenchement a été noté dans la base"
ok "les deux workflows sont déclenchés aux heures permises seulement ; 422, jeton absent (aucune requête) et fenêtres illisibles : tâche en échec ; rien de noté en base"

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

echo "== clics vers les enseignes (CLICS-1) : détail 25 mois au plus, totaux par jour gardés, une fois par mois"
[ "$(cat /var/lib/fidwastafid/taches/retention-clics)" = "$(date -u +%Y-%m)" ] || ko "passage du mois non noté"
clic() { # jour offre page
  sql "insert into public.clics (jour, page, bouton, langue, appareil, deal_id, offre, titre, categorie, origine, prix, age_jours, score, enseigne)
       values ('$1', '$3', 'carte', 'fr', 'mobile', 1, '$2', 'Essai', 'Autre', 'collecte', 10, 0, 0, 'essai')" >/dev/null
}
# passage simulé du 01/02/2029 : limite au 08/02/2027
clic 2027-02-07 offreessaa accueil; clic 2027-02-07 offreessaa accueil; clic 2027-02-07 offreessaa fiche; clic 2027-02-08 offreessaa accueil
sql "insert into public.clics_jour (jour, offre, page, affichages, titre, categorie, enseigne) values ('2027-02-07', 'offreessaa', 'accueil', 50, 'Essai', 'Autre', 'essai')" >/dev/null
avant="$(sql "select sum(affichages) || '/' || sum(clics) from analytique.v_clics_jour")"
[ "$(sql "select totaux || '/' || supprimes from public.retention_clics_au('2029-02-01')")" = "2/3" ] || ko "rétention : 2 totaux et 3 lignes attendus"
[ "$(sql "select string_agg(jour::text, ',') from public.clics")" = "2027-02-08" ] || ko "le jour de la limite devait rester seul"
[ "$(sql "select sum(affichages) || '/' || sum(clics) from analytique.v_clics_jour")" = "$avant" ] && [ "$avant" = "50/4" ] || ko "totaux changés par la rétention ($avant)"
[ "$(sql "select totaux || '/' || supprimes from public.retention_clics_au('2029-02-01')")" = "0/0" ] || ko "second passage : rien ne devait changer"
# un passage par mois pendant 5 ans : juste avant chaque passage, même avec 6 jours de retard, aucune ligne n'a 25 mois
sql "delete from public.clics; delete from public.clics_jour" >/dev/null
[ "$(sql "select count(*) from generate_series('2027-01-01'::date, '2031-12-01', '1 month') m
           where (date_trunc('month', m) - interval '24 months')::date + 7 + interval '25 months' < (m + interval '1 month' + interval '6 days')")" = "0" ] || ko "une ligne pourrait dépasser 25 mois"
clic 2024-01-01 offreessaa accueil
/usr/local/sbin/fws-taches purges
[ "$(sql "select count(*) from public.clics")" = "1" ] || ko "second passage dans le même mois"
echo 2000-01 > /var/lib/fidwastafid/taches/retention-clics
/usr/local/sbin/fws-taches purges
[ "$(sql "select count(*) from public.clics")/$(sql "select sum(clics) from public.clics_jour")" = "0/1" ] || ko "passage du mois non fait par la tâche"
sql "delete from public.clics_jour" >/dev/null
ok "3 anciennes lignes remplacées par 2 totaux, mêmes sommes avant et après ; une fois par mois ; jamais 25 mois"

echo "== limites de débit et empreintes des traces : 24 heures, à chaque passage, nombres seuls dans le journal"
sql "insert into public.rate_limits (cle, compte, fenetre_debut) values
     ('essai:recente:203.0.113.9', 5, now() - interval '23 hours 59 minutes'), ('essai:ancienne:203.0.113.9', 5, now() - interval '24 hours 1 minute'),
     ('essai:stock:203.0.113.9', 5, now() - interval '100 days')" >/dev/null
sql "insert into public.journal_audit (action, cible_type, cible_id, details, created_at) values
     ('limitation', 'connexion', 'essai-empreinte-23h', '{\"portee\": \"ip\"}', now() - interval '23 hours'),
     ('limitation', 'connexion', 'essai-empreinte-25h', '{\"portee\": \"ip\"}', now() - interval '25 hours'),
     ('limitation', 'envoi_courriel', 'essai-empreinte-stock', '{\"portee\": \"adresse\"}', now() - interval '100 days'),
     ('update_deal', 'deal', 'essai-action-admin', '{\"essai\": 1}', now() - interval '100 days')" >/dev/null
autres="select md5(coalesce(string_agg(j::text, '|' order by id), '')) from public.journal_audit j where action <> 'limitation'"
traces="select string_agg(cible_type || ' ' || coalesce(cible_id, 'vide') || ' ' || (details->>'portee') || ' ' || floor(extract(epoch from now() - created_at) / 3600), ',' order by created_at desc) from public.journal_audit where action = 'limitation'"
autres_avant="$(sql "$autres")"
/usr/local/sbin/fws-taches purges > /tmp/purge-limites.txt 2>&1
[ "$(sql "select string_agg(cle || ' ' || compte, ',') from public.rate_limits where cle like 'essai:%'")" = "essai:recente:203.0.113.9 5" ] || ko "seule la ligne récente devait rester, compteur intact"
[ "$(sql "$traces")" = "connexion essai-empreinte-23h ip 23,connexion vide ip 25,envoi_courriel vide adresse 2400" ] || ko "traces de limitation : $(sql "$traces")"
[ "$(sql "$autres")" = "$autres_avant" ] || ko "une autre ligne de journal_audit a changé"
grep -q "limites de débit : 2 ligne(s) .*, 2 empreinte(s)" /tmp/purge-limites.txt || ko "nombres absents du journal : $(cat /tmp/purge-limites.txt)"
# second passage dans la même heure : rien à faire ; une ligne devenue ancienne part au passage suivant, sans attendre le lendemain
/usr/local/sbin/fws-taches purges > /tmp/purge-limites2.txt 2>&1
grep -q "limites de débit : 0 ligne(s) .*, 0 empreinte(s)" /tmp/purge-limites2.txt || ko "second passage : $(cat /tmp/purge-limites2.txt)"
sql "update public.rate_limits set fenetre_debut = now() - interval '25 hours' where cle like 'essai:%'" >/dev/null
/usr/local/sbin/fws-taches purges > /tmp/purge-limites3.txt 2>&1
grep -q "limites de débit : 1 ligne(s) .*, 0 empreinte(s)" /tmp/purge-limites3.txt || ko "passage suivant : $(cat /tmp/purge-limites3.txt)"
[ "$(cat /tmp/purge-limites.txt /tmp/purge-limites2.txt /tmp/purge-limites3.txt | grep -c '203\.0\.113\|essai-empreinte' || true)" = "0" ] || ko "contenu des tables dans le journal"
[ ! -e /var/lib/fidwastafid/taches/purge-rate-limits ] || ko "témoin quotidien encore écrit"
sql "delete from public.journal_audit where cible_id like 'essai-%' or (action = 'limitation' and cible_id is null)" >/dev/null
ok "récentes gardées, anciennes effacées à chaque passage, autres actions du journal intactes"

echo "== le jeton n'apparaît pas dans le journal du système"
[ "$(journalctl --no-pager -q 2>/dev/null | grep -c 'ghp_essai_ci_0000' || true)" = "0" ] || ko "le jeton apparaît dans le journal"
ok "jeton absent du journal"

echo "== texte du message d'écart et parité avec les messages d'origine"
sql "delete from public.declenchements" >/dev/null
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

echo "== purges du serveur : rapport seulement, mêmes conditions que les scripts d'origine"
norm() { # conditions « where » d'une requête : sans commentaires, paramètres nommés, espaces réduits
  sed -E 's/--.*$//' | tr '\n' ' ' | sed -E "s/\\\$1/p_delai_jours/g; s/any\(\\\$2::text\[\]\)/any(array['rejete', 'auto_draft']::text[])/; s/[[:space:]]+/ /g; s/ ?\) ?/)/g; s/ ?\( ?/(/g; s/^ //; s/ $//"
}
extraire() { # fichier début fin : de « where » jusqu'à « order by » (exclus)
  awk -v d="$2" 'index($0, d) {p = 1} p {print} p && /order by/ {exit}' "$1" | sed -E '/order by/d'
}
for couple in "purger-images.mjs|where d.supprime_le is not null|purge_images_rapport" "purger-lignes.mjs|where d.supprime_le is null|purge_lignes_rapport"; do
  IFS='|' read -r mjs debut fonction <<<"$couple"
  a="$(extraire "apps/pipeline/$mjs" "$debut" | sed -E 's/^ *where //; s/^ *and / and /' | norm)"
  b="$(awk -v f="function public.$fonction" 'index($0, f) {p = 1} p {print} p && /\$\$;/ {exit}' packages/db/migrations-serveur/0002_purges_rapport.sql | extraire /dev/stdin "$debut" | sed -E 's/^ *where //; s/^ *and / and /' | norm)"
  [ -n "$a" ] && [ "$a" = "$b" ] || { echo "origine : $a"; echo "serveur : $b"; ko "conditions de $fonction différentes de $mjs"; }
done
ok "conditions de sélection identiques (texte normalisé) à purger-images.mjs et purger-lignes.mjs"
/usr/local/sbin/fws-taches purge-images | grep -q '^PURGE-IMAGES|à blanc|' || ko "rapport purge-images absent"
/usr/local/sbin/fws-taches purge-lignes | grep -q '^PURGE-LIGNES|à blanc|' || ko "rapport purge-lignes absent"
[ "$(sql "select count(*) from deals where image_purgee_le is not null")" = "0" ] || ko "une purge a écrit"
ok "purge-images et purge-lignes : rapport seulement, aucune écriture"

echo "== fws-sante : tâches déclarées actives mais pg_cron ou une minuterie manquent"
FWS_TACHES_ACTIVE=/var/lib/fidwastafid/taches/active
export FWS_TACHES_ACTIVE
# shellcheck source=/dev/null
. /usr/local/sbin/fws-sante-images
declare -A ANOM=()
taches_minuterie_active() { [ "$1" != "fws-purges-lignes" ]; }
taches_nb_cron_actives() { echo 6; }
rm -f "${FWS_TACHES_ACTIVE:?}"; ANOM=(); taches_anomalies; [ "${#ANOM[@]}" -eq 0 ] || ko "alerte alors que les tâches ne sont pas déclarées actives"
: > "$FWS_TACHES_ACTIVE"
ANOM=(); taches_anomalies
[ "${#ANOM[@]}" -eq 1 ] && [ -n "${ANOM[taches-minuterie:fws-purges-lignes]:-}" ] || ko "minuterie manquante non signalée (${!ANOM[*]})"
taches_minuterie_active() { return 0; }
taches_nb_cron_actives() { echo 0; }
ANOM=(); taches_anomalies; [ -n "${ANOM[taches-pgcron]:-}" ] || ko "pg_cron sans tâches non signalé"
taches_nb_cron_actives() { echo 6; }
ANOM=(); taches_anomalies; [ "${#ANOM[@]}" -eq 0 ] || ko "fausse alerte quand tout est en place"
# vraie base : après une restauration qui perd fws.taches_actives, la base n'a plus ses tâches
sql "select public.activer_taches_internes()" >/dev/null
taches_nb_cron_actives() { psqlb -At -c 'select count(*) from cron.job where active'; }
ANOM=(); taches_anomalies; [ "${#ANOM[@]}" -eq 0 ] || ko "alerte avec 6 tâches pg_cron actives (${!ANOM[*]})"
sql "select cron.unschedule(jobid) from cron.job where jobname = 'fws-indicateurs'" >/dev/null
ANOM=(); taches_anomalies; [ -n "${ANOM[taches-pgcron]:-}" ] || ko "5 tâches pg_cron sur 6 non signalées"
sql "select public.desactiver_taches_internes()" >/dev/null
ok "alerte si tâches déclarées actives sans leurs 6 tâches pg_cron ou sans l'une des 11 minuteries ; aucune fausse alerte"
unset -f taches_minuterie_active taches_nb_cron_actives

echo "== activation par la commande (systemctl simulé) : la sauvegarde des images est activée, arrêtée et listée"
install -d "$tmp/bin"; : > "$tmp/systemctl.log"
cat > /usr/local/bin/systemctl <<SYS
#!/usr/bin/env bash
echo "\$*" >> "$tmp/systemctl.log"
case "\$1" in is-enabled) echo enabled ;; is-active) echo active ;; esac
exit 0
SYS
chmod +x /usr/local/bin/systemctl
rm -f /var/lib/fidwastafid/taches/active
/usr/local/sbin/fws-taches activer --supabase-desactive >"$tmp/sortie-activer" 2>&1 || { cat "$tmp/sortie-activer"; ko "activer en échec"; }
grep -q "enable --now .*fws-images-sauvegarde.timer" "$tmp/systemctl.log" || ko "activer n'active pas fws-images-sauvegarde.timer"
grep -q "TACHES|fws-images-sauvegarde|" "$tmp/sortie-activer" || ko "etat ne liste pas fws-images-sauvegarde.timer"
/usr/local/sbin/fws-taches desactiver >/dev/null
grep -q "disable --now .*fws-images-sauvegarde.timer" "$tmp/systemctl.log" || ko "desactiver n'arrête pas fws-images-sauvegarde.timer"
rm -f /usr/local/bin/systemctl
ok "activer, etat et desactiver traitent aussi fws-images-sauvegarde.timer"
install -d -m 0750 /var/lib/fidwastafid/taches && : > /var/lib/fidwastafid/taches/active

echo "== la requête SQL_TACHES_ACTIVES de verifier.sh, telle quelle, sur la base d'essai"
ligne="$(sed -n 's/^ *local SQL_TACHES_ACTIVES=\(.*\)$/\1/p' "$ici/../verifier.sh")"
[ -n "$ligne" ] || ko "SQL_TACHES_ACTIVES introuvable dans verifier.sh"
eval "SQL_TACHES_ACTIVES=$ligne"
sql "select public.desactiver_taches_internes()" >/dev/null
sortie="$(psqlb -At -c "$SQL_TACHES_ACTIVES" 2>&1)" || ko "SQL_TACHES_ACTIVES en erreur : $sortie"
[ -z "$sortie" ] || ko "tâches non activées : réponse « $sortie » au lieu de vide"
sql "select public.activer_taches_internes()" >/dev/null
sortie="$(psqlb -At -c "$SQL_TACHES_ACTIVES" 2>&1)" || ko "SQL_TACHES_ACTIVES en erreur : $sortie"
[ "$sortie" = "on" ] || ko "tâches activées : réponse « $sortie » au lieu de « on »"
sql "select public.desactiver_taches_internes()" >/dev/null
ok "SQL_TACHES_ACTIVES s'exécute sans erreur : vide avant activation, « on » après"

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
rm -rf /var/lib/fidwastafid/taches /etc/fidwastafid/espace.conf "${SECRETS:?}/github-dispatch" "${SECRETS:?}/discord-alerte"
echo "TACHES|essai complet réussi"
