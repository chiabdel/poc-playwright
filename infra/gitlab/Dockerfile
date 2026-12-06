# Image GitLab CE du POC : l'image officielle + une configuration allégée
# (poste de développement) + le script de création du jeton d'administration
# utilisé par le provisionnement automatique.
ARG GITLAB_VERSION=latest
FROM gitlab/gitlab-ce:${GITLAB_VERSION}

COPY gitlab.poc.rb create-token.rb /opt/poc/

# Lu par Omnibus à chaque « reconfigure » (démarrage du conteneur).
ENV GITLAB_OMNIBUS_CONFIG="from_file('/opt/poc/gitlab.poc.rb')"
