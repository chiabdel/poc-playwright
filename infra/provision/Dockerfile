# Outils de provisionnement du POC (API GitLab, push du dépôt, lancement de pipeline).
FROM alpine:3.20
RUN apk add --no-cache bash curl jq git tar
COPY provision.sh run-pipeline.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/provision.sh /usr/local/bin/run-pipeline.sh
ENTRYPOINT ["bash"]
CMD ["/usr/local/bin/provision.sh"]
