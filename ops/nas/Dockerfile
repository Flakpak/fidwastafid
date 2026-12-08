# Image de récupération de la sauvegarde chiffrée par le NAS (lot BACKUP-1).
# Construite localement sur le NAS par lancer.sh ; aucune image publiée.
FROM alpine:3.21

RUN apk add --no-cache bash curl jq gnupg coreutils unzip tzdata

COPY recuperer-sauvegarde.sh /usr/local/bin/recuperer-sauvegarde.sh
RUN chmod 755 /usr/local/bin/recuperer-sauvegarde.sh

ENTRYPOINT ["/usr/local/bin/recuperer-sauvegarde.sh"]
