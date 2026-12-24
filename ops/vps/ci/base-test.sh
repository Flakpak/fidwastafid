#!/usr/bin/env bash
# Essai de bout en bout de la base du serveur (DATA-4a) sur une machine jetable (runner CI) : mêmes scripts,
# mêmes fichiers et mêmes chemins qu'en production, image PostgreSQL construite sur place, clé age d'essai.
# JAMAIS sur le serveur : il écrit dans /etc/fidwastafid et /srv/fidwastafid.
#   usage (root, depuis la racine du dépôt) : ops/vps/ci/base-test.sh <image PostgreSQL>
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
image="${1:?image}"
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
AGE_VERSION=v1.4.0
AGE_SHA256=63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd

tmp="$(mktemp -d)"
curl -fsSL "https://github.com/FiloSottile/age/releases/download/$AGE_VERSION/age-$AGE_VERSION-linux-amd64.tar.gz" -o "$tmp/age.tar.gz"
echo "$AGE_SHA256  $tmp/age.tar.gz" | sha256sum -c -
tar -xzf "$tmp/age.tar.gz" -C "$tmp"
install -m 0755 "$tmp/age/age" /usr/local/bin/age
install -m 0755 "$tmp/age/age-keygen" /usr/local/bin/age-keygen

ETC=/etc/fidwastafid
install -d -m 0755 "$ETC" /opt/fidwastafid/ops /var/lib/fidwastafid/deployer-home /srv/fidwastafid/audience
install -d -m 0700 "$ETC/secrets"
cp -r ops/. /opt/fidwastafid/ops/
git config --global --add safe.directory '*'
git clone -q --bare . /var/lib/fidwastafid/depot.git
git rev-parse HEAD > /opt/fidwastafid/ops/COMMIT
install -m 0755 ops/vps/bin/fws-github-commun ops/vps/bin/fws-github-askpass ops/vps/bin/fws-base-commun ops/vps/bin/fws-base-image ops/vps/bin/fws-base ops/vps/bin/fws-sauvegarde ops/vps/bin/fws-alerte /usr/local/sbin/
install -m 0644 ops/vps/etc/compose-base.yml ops/vps/etc/pg_hba-base.conf "$ETC/"
printf '%s\n' "$image" > "$ETC/ci-essai"
# clé d'essai du même type (post-quantique) que celle de production
age-keygen -pq -o "$tmp/cle-essai.txt" 2>/dev/null
age-keygen -y "$tmp/cle-essai.txt" > "$ETC/sauvegardes-age.pub"
echo '{"essai":true}' > /srv/fidwastafid/audience/essai.json

echo "== serveur installé avec les rôles du 16/12/2026 (options changées ensuite)"
bash ops/vps/ci/roles-anciens-test.sh "$image"
echo "== démarrage sur une base vierge"
/usr/local/sbin/fws-base demarrer
echo "== second démarrage : rien à rejouer"
/usr/local/sbin/fws-base demarrer
echo "== droits"
bash ops/vps/ci/base-droits-essai.sh
echo "== rotation des mots de passe"
avant="$(sha256sum /etc/fidwastafid/secrets/base-pg-web /etc/fidwastafid/secrets/base-pg-sauvegarde)"
/usr/local/sbin/fws-base rotation-mdp
[ "$avant" != "$(sha256sum /etc/fidwastafid/secrets/base-pg-web /etc/fidwastafid/secrets/base-pg-sauvegarde)" ] || { echo "KO : mots de passe inchangés"; exit 1; }
# les sauvegardes qui suivent se connectent avec le nouveau mot de passe de fws_sauvegarde
echo "== sauvegardes"
/usr/local/sbin/fws-base essai-donnees
/usr/local/sbin/fws-sauvegarde dump
/usr/local/sbin/fws-sauvegarde base
/usr/local/sbin/fws-base essai-donnees
/usr/local/sbin/fws-sauvegarde wal
if /usr/local/sbin/fws-sauvegarde essai-echec; then echo "KO : essai-echec devrait échouer"; exit 1; fi
/usr/local/sbin/fws-base essai-nettoyer

depot=/srv/fidwastafid/sauvegardes
[ "$(find "$depot" -type f ! -name '*.age' ! -name '*.sha256' ! -name MANIFESTE | wc -l)" = "0" ] || { echo "KO : fichier en clair"; exit 1; }
[ ! -e /run/fws-sauvegarde ] && [ ! -e /srv/fidwastafid/sauvegardes-travail ] || { echo "KO : dossier de travail resté"; exit 1; }
(cd "$depot" && sha256sum -c --quiet MANIFESTE && [ "$(wc -l < MANIFESTE)" -ge 3 ])
echo "== déchiffrement avec la clé d'essai"
for d in dump base wal; do
  f="$(find "$depot/$d" -name '*.age' | sort | tail -n 1)"
  mkdir -p "$tmp/$d"
  age -d -i "$tmp/cle-essai.txt" "$f" | tar -xf - -C "$tmp/$d"
  echo "$d : $(find "$tmp/$d" -type f -printf '%f ' | head -c 200)"
done
[ -s "$tmp/dump/base.dump" ] && [ -s "$tmp/dump/audience/essai.json" ] && [ -s "$tmp/base/base.tar.gz" ]

echo "== rotation"
faux="$tmp/rotation"
mkdir -p "$faux/dump" "$faux/wal" "$faux/base"
vieux="$(date -u -d '20 days ago' +%Y%m%dT%H%M%SZ)"; moyen="$(date -u -d '9 days ago' +%Y%m%dT%H%M%SZ)"; neuf="$(date -u -d '1 day ago' +%Y%m%dT%H%M%SZ)"
touch "$faux/base/base-$vieux.tar.age" "$faux/base/base-$moyen.tar.age" "$faux/wal/wal-$vieux.tar.age" "$faux/wal/wal-$moyen.tar.age" \
  "$faux/dump/dump-$moyen.tar.age" "$faux/dump/dump-$neuf.tar.age"
/usr/local/sbin/fws-sauvegarde rotation "$faux"
# la dernière base (9 jours) reste, avec les WAL qui la suivent ; tout le reste de plus de 7 jours part
reste="$(cd "$faux" && find . -type f | sort | tr '\n' ' ')"
attendu="./base/base-$moyen.tar.age ./dump/dump-$neuf.tar.age ./wal/wal-$moyen.tar.age "
[ "$reste" = "$attendu" ] || { echo "KO rotation : $reste (attendu $attendu)"; exit 1; }
echo "== tâches du serveur (DATA-4b)"
bash ops/vps/ci/taches-test.sh
echo "== activer relancé sur un serveur déjà actif (APRES-BASCULE-1)"
bash ops/vps/ci/taches-deja-actives-test.sh
echo "== images sur disque (DATA-4b)"
bash ops/vps/ci/images-test.sh "$tmp/cle-essai.txt"
echo "== restauration (DATA-4r)"
bash ops/vps/ci/restaurer-test.sh "$tmp/cle-essai.txt"
echo "== essai complet de la bascule (DATA-4b)"
bash ops/vps/ci/bascule-essai-complet.sh "$tmp/cle-essai.txt"
echo "== répétition de la bascule sur la recette (REPET-1)"
bash ops/vps/ci/repetition-essai.sh "$tmp/cle-essai.txt"
echo "== copie de Supabase vers la base du serveur (BASCULE-CHEMIN)"
bash ops/vps/ci/donnees-essai.sh
echo "== changement d'image PostgreSQL avec retour automatique (PG-RETOUR) : en dernier, il repart d'un serveur vide"
# même contenu, autre condensat : c'est le changement qui est essayé (les deux vraies images : voir ops/vps/README.md)
printf 'FROM %s\nLABEL essai=nouvelle\n' "$image" | docker build -q -t fws-postgres-ci-nouvelle - >/dev/null
bash ops/vps/ci/base-image-test.sh "$image" fws-postgres-ci-nouvelle court
rm -rf "${tmp:?}"
echo "BASE|essai complet réussi"
