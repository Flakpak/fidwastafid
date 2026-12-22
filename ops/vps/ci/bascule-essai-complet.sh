#!/usr/bin/env bash
# ESSAI COMPLET DE LA BASCULE (DATA-4b, point 9) — script unique, réutilisable tel quel pour la répétition du 26/12.
# Machine jetable (runner CI), jamais le serveur. Enchaîne, sur la base d'essai de base-test.sh :
#   export simulé → gel → restauration → migrations du serveur → images sur disque → « preparer » (rien n'est écrit) →
#   bascule (« serveur ») → dépôt par le rôle d'ingestion de app-env → vague publiée PAR pg_cron → image lue sur disque →
#   sauvegarde du serveur restaurée → sauvegarde et restauration d'une chaîne d'images → retour arrière AVANT la réouverture →
#   nouvelle bascule, réouverture, écriture, retour REFUSÉ puis accepté avec l'option qui nomme la perte → échec du site :
#   retour automatique.
# Simulés (dit dans le rapport) : la panne et la santé du site (bascule-web-simulateur.py ; la vraie route est essayée sur l'image
# construite), Supabase (aucune connexion), la signature HTTP du dépôt (essayée par test:ingestion).
#   usage (root, depuis la racine du dépôt) : bascule-essai-complet.sh <clé privée age de l'essai>
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
cle_age="${1:?clé privée age}"
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ -s /etc/fidwastafid/ci-essai ] || { echo "environnement d'essai absent" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
t="$(mktemp -d)"
image_pg="$(cat /etc/fidwastafid/ci-essai)"
sim_pid=""
nettoyer() {
  [ -z "$sim_pid" ] || kill "$sim_pid" 2>/dev/null || true
  rm -f "$SECRETS/resend-api-key" "$SECRETS/auth-better-secret" /var/lib/fidwastafid/taches/active
  psqlb -At -c "select public.desactiver_taches_internes()" >/dev/null 2>&1 || true
}
trap nettoyer EXIT
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }
sha() { sha256sum "$1" | cut -d' ' -f1; }

install -m 0755 "$ici/../bin/fws-bascule" "$ici/../bin/fws-images" "$ici/../bin/fws-appliquer" "$ici/../bin/fws-base-restaurer" /usr/local/sbin/
install -m 0644 "$ici/../bin/fws-sante-images" /usr/local/sbin/fws-sante-images
install -m 0755 "$ici/../bin/fws-taches" /usr/local/sbin/fws-taches

# ── 1. État d'avant : la production est chez Supabase (aucune connexion réelle) ─────────────────────────────────────────
APP_ENV="$t/app-env"
cat > "$APP_ENV" <<'ENV'
APP_ENV=production
DATABASE_URL=postgres://postgres.essai:mdp-supabase-essai@db.aswessai.supabase.co:5432/postgres
SUPABASE_URL=https://aswessai.supabase.co
SUPABASE_SECRET_KEY=cle-secrete-essai
INGESTION_ACTIVE=on
INGESTION_DATABASE_URL=postgres://postgres.essai:mdp-supabase-essai@db.aswessai.supabase.co:5432/postgres
ENV
printf 'INGESTION_CLE_SIGNATURE=%s\n' "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> "$APP_ENV"
chmod 0600 "$APP_ENV"
avant_sha="$(sha "$APP_ENV")"
printf 'cle-resend-essai' > "$SECRETS/resend-api-key"; chmod 0600 "$SECRETS/resend-api-key"
export CI=true FWS_APP_ENV="$APP_ENV" FWS_BASCULE_ETAT="$t/etat" FWS_BASCULE_MAINTENANCE="$t/maintenance" \
  FWS_SANTE_URL="http://127.0.0.1:18555/api/sante" FWS_BASCULE_ATTENTE=1
cat > "$t/recreer.sh" <<'SH'
#!/usr/bin/env bash
exit 0
SH
chmod +x "$t/recreer.sh"; export FWS_BASCULE_WEB_RECREER="$t/recreer.sh"
python3 "$ici/bascule-web-simulateur.py" 18555 "$APP_ENV" "$t/panne" & sim_pid=$!
for _ in $(seq 1 20); do curl -s -o /dev/null "$FWS_SANTE_URL" && break; sleep 0.5; done

# ── 2. Données de production simulées, jeton d'ingestion, images ───────────────────────────────────────────────────────
E="$(sql "insert into public.enseignes (slug, nom) values ('essai-bascule', 'Essai bascule') returning id")"
sql "insert into public.deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, statut, image_key, publication_prevue) values ('bbbbbbbbbb', 'Deal essai bascule', $E, 'maison', 'en_ligne', 50, 100, 'programme', 'deals/bbbbbbbbbb.webp', now() - interval '2 hours')" >/dev/null
sql "insert into public.ingestion_jetons (nom, empreinte) values ('essai-bascule', '$(printf 'a%.0s' {1..64})')" >/dev/null
export FWS_IMAGES_RACINE="$t/srv" FWS_IMAGES_ETAT="$t/etat-images" FWS_DEPOT="$t/depot" FWS_IMAGES_VERROU="$t/verrou" FWS_CLE_AGE=/etc/fidwastafid/sauvegardes-age.pub
mkdir -p "$t/srv/images/bb" "$t/depot"
{ printf 'RIFF\x24\x00\x00\x00WEBPVP8 '; head -c 300 /dev/urandom; } > "$t/srv/images/bb/bbbbbbbbbb.webp"
chmod -R a+rX "$t/srv"
ok "production simulée : 1 deal programmé, 1 jeton d'ingestion, 1 image"

# ── 3. Export final simulé (dump chiffré de la base) puis GEL ──────────────────────────────────────────────────────────
/usr/local/sbin/fws-sauvegarde dump >/dev/null
dump="$(find /srv/fidwastafid/sauvegardes/dump -name '*.age' | sort | tail -n 1)"
age -d -i "$cle_age" "$dump" > "$t/export.tar"
: > "$FWS_BASCULE_MAINTENANCE"
sed -i 's/^INGESTION_ACTIVE=.*/INGESTION_ACTIVE=off/' "$APP_ENV"
avant_sha="$(sha "$APP_ENV")"
ok "export simulé fait ; maintenance posée, INGESTION_ACTIVE=off (gel avant l'export final)"

# ── 4. Restauration dans la base du serveur (la base est vidée du deal avant, pour que la restauration travaille) ──────
sql "delete from public.deals where public_id = 'bbbbbbbbbb'; delete from public.ingestion_jetons where nom = 'essai-bascule'" >/dev/null
/usr/local/sbin/fws-base-restaurer production --remplacer < "$t/export.tar" > "$t/restauration.log" 2>&1 || { tail -n 20 "$t/restauration.log"; ko "restauration en échec"; }
[ "$(sql "select count(*) from public.deals where public_id = 'bbbbbbbbbb'")" = "1" ] || ko "deal absent après restauration"
[ "$(sql "select count(*) from public.schema_migrations_serveur")" -ge 1 ] || ko "migrations du serveur non rejouées"
ok "restauration faite, deal et jeton revenus, migrations du serveur appliquées"

# ── 5. « preparer » : vérifie tout, n'écrit rien ──────────────────────────────────────────────────────────────────────
cat > "$t/images.sh" <<SH
#!/usr/bin/env bash
printf 'deals/bbbbbbbbbb.webp\n' > "$t/cles.txt"
FWS_IMAGES_CLES="$t/cles.txt" /usr/local/sbin/fws-images copier production --cles serveur --verifier | awk -F'|' '\$2 == "manquantes" {print \$3}' | cut -d' ' -f1
SH
chmod +x "$t/images.sh"; export FWS_BASCULE_IMAGES_CMD="$t/images.sh"
rm -f "$FWS_BASCULE_MAINTENANCE"
if /usr/local/sbin/fws-bascule preparer > "$t/prep-ko.log" 2>&1; then ko "preparer accepté site hors maintenance"; fi
grep -q 'BASCULE|maintenance|ko' "$t/prep-ko.log" || ko "le défaut de maintenance n'est pas signalé"
# un contrôle en échec n'arrête pas les suivants : tous sont affichés (dont le dernier, etat-actuel), puis sortie en échec
for c in base-demarree donnees-importees migrations migrations-serveur jeton-ingestion cle-signature maintenance ingestion-coupee images reseau-web etat-actuel; do
  grep -q "^BASCULE|$c|" "$t/prep-ko.log" || { cat "$t/prep-ko.log"; ko "contrôle $c absent après un échec de maintenance"; }
done
grep -q 'BASCULE|résultat|ko|' "$t/prep-ko.log" || ko "résultat en échec absent"
# avant l'import : aucun deal, le contrôle des images n'est pas tenté et le dit
cat > "$t/images-interdit.sh" <<SH
#!/usr/bin/env bash
echo appele > "$t/images-appelee"
SH
chmod +x "$t/images-interdit.sh"; rm -f "$t/images-appelee"
if FWS_BASCULE_SQL_DEALS='select 0' FWS_BASCULE_IMAGES_CMD="$t/images-interdit.sh" /usr/local/sbin/fws-bascule preparer > "$t/prep-vide.log" 2>&1; then ko "preparer accepté sans donnée importée"; fi
grep -q "^BASCULE|images|ko|images : non vérifiable avant l'import" "$t/prep-vide.log" || { cat "$t/prep-vide.log"; ko "images : message « non vérifiable avant l'import » absent"; }
grep -q '^BASCULE|etat-actuel|' "$t/prep-vide.log" || ko "les contrôles suivants n'ont pas été faits sans donnée importée"
[ ! -e "$t/images-appelee" ] || ko "le contrôle des images a été tenté sans donnée importée"
ok "preparer : tous les contrôles affichés malgré un échec ; images « non vérifiable avant l'import » sans donnée, contrôle non tenté"
: > "$FWS_BASCULE_MAINTENANCE"
rm -rf "$SECRETS/auth-better-secret"
/usr/local/sbin/fws-bascule preparer > "$t/prep.log" 2>&1 || { cat "$t/prep.log"; ko "preparer en échec alors que tout est prêt"; }
grep -q 'BASCULE|résultat|ok|' "$t/prep.log" || ko "résultat de preparer absent"
[ "$(sha "$APP_ENV")" = "$avant_sha" ] || ko "preparer a modifié app-env"
[ ! -e "$t/etat" ] && [ ! -e "$SECRETS/auth-better-secret" ] || ko "preparer a écrit un état ou un secret"
ok "preparer : tous les contrôles ok, app-env, état et secrets inchangés"

# ── 6. Échec du site pendant la bascule : retour AUTOMATIQUE ─────────────────────────────────────────────────────────
: > "$t/panne"
if /usr/local/sbin/fws-bascule serveur > "$t/serveur-ko.log" 2>&1; then ko "bascule acceptée alors que le site est en panne"; fi
rm -f "$t/panne"
[ "$(sha "$APP_ENV")" = "$avant_sha" ] || ko "retour automatique : app-env différent de l'original"
grep -q 'RETOUR AUTOMATIQUE' "$t/serveur-ko.log" || ko "retour automatique non journalisé"
[ "$(cat "$t/etat/etat" 2>/dev/null || echo rien)" = "rien" ] || ko "état enregistré malgré l'échec"
ok "site en panne : retour automatique, app-env identique à l'original (octet par octet)"

# ── 7. Bascule : DATABASE_URL (fws_web), INGESTION_DATABASE_URL (fws_ingestion), AUTH local, images disque ───────────────
/usr/local/sbin/fws-bascule serveur > "$t/serveur.log" 2>&1 || { cat "$t/serveur.log"; ko "bascule en échec"; }
grep -q '^DATABASE_URL=postgres://fws_web:[^@]*@172.30.21.10:5432/fidwastafid$' "$APP_ENV" || ko "DATABASE_URL attendue"
grep -q '^INGESTION_DATABASE_URL=postgres://fws_ingestion:[^@]*@172.30.21.10:5432/fidwastafid$' "$APP_ENV" || ko "INGESTION_DATABASE_URL attendue"
grep -q '^AUTH_MODE=local$' "$APP_ENV" && grep -q '^BETTER_AUTH_SECRET=.\{20,\}' "$APP_ENV" && grep -q '^RESEND_API_KEY=.' "$APP_ENV" && grep -q '^STOCKAGE_IMAGES=disque$' "$APP_ENV" || ko "variables d'authentification locale ou de stockage"
! grep -E '^(DATABASE_URL|INGESTION_DATABASE_URL)=.*supabase' "$APP_ENV" >/dev/null || ko "une adresse Supabase reste dans DATABASE_URL ou INGESTION_DATABASE_URL"
[ "$(stat -c '%a %U' "$t/etat/app-env-precedent")" = "600 root" ] && [ "$(sha "$t/etat/app-env-precedent")" = "$avant_sha" ] || ko "copie de l'état précédent absente ou altérée"
[ "$(stat -c %a "$APP_ENV")" = "600" ] || ko "droits d'app-env"
for secret in "$(cat "$SECRETS/base-pg-web")" "$(cat "$SECRETS/base-pg-ingestion")" "$(cat "$SECRETS/auth-better-secret")" "$(cat "$SECRETS/resend-api-key")"; do
  ! grep -qF "$secret" "$t/serveur.log" || ko "un secret apparaît dans la sortie de la bascule"
done
curl -s "$FWS_SANTE_URL" | jq -e '.base_utilisee == "serveur" and .auth_mode == "local" and .stockage_images == "disque"' >/dev/null || ko "santé après bascule"
ok "bascule en une opération ; état précédent copié (root 0600, identique) ; aucun secret dans la sortie"

# ── 8. Écriture de l'API d'ingestion : arrive dans la base du serveur (rôle et adresse de app-env) ─────────────────────
url_ing="$(grep -m1 '^INGESTION_DATABASE_URL=' "$APP_ENV" | cut -d= -f2-)"
mdp_ing="$(sed -E 's#^postgres://fws_ingestion:([^@]*)@.*#\1#' <<<"$url_ing")"
docker run --rm --network fws-data -e PGPASSWORD="$mdp_ing" "$image_pg" psql -X -q -h 172.30.21.10 -U fws_ingestion -d fidwastafid -v ON_ERROR_STOP=1 \
  -c "insert into public.pipeline_runs (source, run_id, cause) values ('essai-bascule', 4242, 'ok')" || ko "écriture du rôle d'ingestion refusée"
[ "$(sql "select count(*) from public.pipeline_runs where source = 'essai-bascule' and run_id = 4242")" = "1" ] || ko "écriture absente de la base du serveur"
[ "$(sql "select count(*) from public.ingestion_jetons where actif")" -ge 1 ] || ko "jeton d'ingestion absent de la base du serveur"
ok "écriture par fws_ingestion (adresse et rôle de app-env, réseau fws-data) présente dans la base du serveur ; jeton actif présent"

# ── 8 bis. PREP-BASCULE : compte admin de la production et essai signé (refus compris) ─────────────────────────────────
bash "$ici/prep-bascule-essai.sh" || ko "essais PREP-BASCULE en échec"

# ── 9. Vague publiée PAR pg_cron ─────────────────────────────────────────────────────────────────────────────────────
mkdir -p /var/lib/fidwastafid/taches; : > /var/lib/fidwastafid/taches/active
sql "select public.activer_taches_internes()" >/dev/null
sql "select cron.alter_job(jobid, schedule := '* * * * *') from cron.job where jobname = 'fws-publier-vague-08'" >/dev/null
for _ in $(seq 1 90); do
  [ "$(sql "select statut from public.deals where public_id = 'bbbbbbbbbb'")" != "programme" ] && break
  sleep 2
done
[ "$(sql "select statut from public.deals where public_id = 'bbbbbbbbbb'")" != "programme" ] || { sql "select status, return_message from cron.job_run_details order by start_time desc limit 3" >&2; ko "pg_cron n'a pas publié la vague"; }
[ "$(sql "select count(*) from cron.job_run_details where status = 'succeeded' and command like '%publier_vague%'")" -ge 1 ] || ko "exécution pg_cron non tracée"
sql "select public.desactiver_taches_internes()" >/dev/null; rm -f /var/lib/fidwastafid/taches/active
ok "le deal programmé a été publié par une exécution de pg_cron sur la base du serveur"

# ── 10. Image lue sur disque par le module du site ───────────────────────────────────────────────────────────────────
taille="$(STOCKAGE_IMAGES=disque STOCKAGE_IMAGES_DOSSIER="$t/srv/images" node --input-type=module -e '
  import { creerStockage } from "./packages/ingestion/lib/stockageImages.mjs";
  const b = await creerStockage().lire("deals/bbbbbbbbbb.webp");
  console.log(b === null ? "absent" : b.length);')"
[ "$taille" = "$(stat -c %s "$t/srv/images/bb/bbbbbbbbbb.webp")" ] || ko "lecture sur disque : $taille octets"
ok "image lue sur disque par le module de stockage ($taille octets)"

# ── 11. Sauvegarde du serveur faite ET restaurée (base jetable) ; images sauvegardées et restaurées ──────────────────────
/usr/local/sbin/fws-sauvegarde dump >/dev/null
dump2="$(find /srv/fidwastafid/sauvegardes/dump -name '*.age' | sort | tail -n 1)"
age -d -i "$cle_age" "$dump2" | /usr/local/sbin/fws-base-restaurer essai > "$t/essai-restauration.log" 2>&1 || { tail -n 15 "$t/essai-restauration.log"; ko "restauration d'essai de la sauvegarde du serveur en échec"; }
/usr/local/sbin/fws-images sauvegarde >/dev/null
mapfile -t chaine < <(/usr/local/sbin/fws-images chaine)
mkdir "$t/clair"; arch=()
for a in "${chaine[@]}"; do age -d -i "$cle_age" "$t/depot/$a" > "$t/clair/$(basename "$a").tar"; arch+=("$t/clair/$(basename "$a").tar"); done
/usr/local/sbin/fws-images restaurer "$t/restauration-images" "${arch[@]}" >/dev/null
diff -r "$t/srv/images" "$t/restauration-images" || ko "images restaurées différentes de la source"
ok "sauvegarde du serveur restaurée en base jetable ; sauvegarde d'images restaurée à l'identique"

# ── 12. Retour arrière AVANT la réouverture : libre, même après des écritures de contrôle ───────────────────────────────
/usr/local/sbin/fws-bascule supabase > "$t/retour.log" 2>&1 || { cat "$t/retour.log"; ko "retour arrière avant réouverture refusé"; }
[ "$(sha "$APP_ENV")" = "$avant_sha" ] || ko "retour arrière : app-env différent de l'original"
curl -s "$FWS_SANTE_URL" | jq -e '.base_utilisee == "supabase" and .auth_mode == "supabase" and .stockage_images == "supabase"' >/dev/null || ko "santé après retour"
ok "retour à Supabase avant la réouverture : app-env identique à l'original, /api/sante conforme"

# ── 13. Nouvelle bascule, RÉOUVERTURE, écriture, retour refusé puis accepté avec l'option nommant la perte ────────────────
/usr/local/sbin/fws-bascule serveur >/dev/null 2>&1 || ko "seconde bascule en échec"
/usr/local/sbin/fws-bascule rouvrir > "$t/rouvrir.log" 2>&1 || { cat "$t/rouvrir.log"; ko "réouverture en échec"; }
[ ! -e "$FWS_BASCULE_MAINTENANCE" ] || ko "maintenance non levée par la réouverture"
sql "insert into public.pipeline_runs (source, run_id, cause) values ('essai-apres-reouverture', 1, 'ok')" >/dev/null
code=0; /usr/local/sbin/fws-bascule supabase > "$t/refus.log" 2>&1 || code=$?
[ "$code" = "3" ] || { cat "$t/refus.log"; ko "retour après écritures : code $code au lieu de 3"; }
grep -q 'REFUSÉ' "$t/refus.log" || ko "message de refus absent"
grep -q '^DATABASE_URL=postgres://fws_web' "$APP_ENV" || ko "app-env modifié par un retour refusé"
/usr/local/sbin/fws-bascule supabase --perte-des-ecritures-du-serveur > "$t/retour2.log" 2>&1 || { cat "$t/retour2.log"; ko "retour avec l'option refusé"; }
[ "$(sha "$APP_ENV")" = "$avant_sha" ] || ko "retour avec perte : app-env différent de l'original"
ok "après réouverture : retour REFUSÉ (code 3) tant que des écritures existent ; accepté avec l'option qui nomme la perte"
sql "delete from public.pipeline_runs where source in ('essai-bascule', 'essai-apres-reouverture')" >/dev/null
echo "BASCULE-ESSAI|essai complet réussi"
