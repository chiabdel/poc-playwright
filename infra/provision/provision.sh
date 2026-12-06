#!/usr/bin/env bash
# Provisionne le GitLab local du POC. Idempotent : peut être relancé sans risque.
#   1. réglages d'instance (inscriptions fermées, Auto DevOps désactivé)
#   2. projet root/poc-playwright + variable masquée DATEBOOK_PASSWORD
#   3. push du dépôt de tests (fichiers suivis et non ignorés de /src)
#   4. création du runner d'instance et écriture de son config.toml
# Lancé dans le conteneur « provisioner » par infra/poc-up.sh.
set -euo pipefail

: "${GITLAB_URL:?}" "${POC_ADMIN_TOKEN:?}" "${PROJECT_NAME:?}" "${DATEBOOK_PASSWORD:?}"
API="$GITLAB_URL/api/v4"
PROJECT_PATH="root/$PROJECT_NAME"
PROJECT_ENC="root%2F$PROJECT_NAME"
RUNNER_CONFIG=/runner-config/config.toml

log() { printf '\n==> %s\n' "$*"; }

# api MÉTHODE CHEMIN [args curl...] -> corps de la réponse ; échoue si HTTP >= 400
api() {
    local method=$1 path=$2; shift 2
    curl -sS --fail-with-body -X "$method" -H "PRIVATE-TOKEN: $POC_ADMIN_TOKEN" "$API$path" "$@"
}
# api_status MÉTHODE CHEMIN [args...] -> code HTTP uniquement
api_status() {
    local method=$1 path=$2; shift 2
    curl -sS -o /dev/null -w '%{http_code}' -X "$method" -H "PRIVATE-TOKEN: $POC_ADMIN_TOKEN" "$API$path" "$@"
}

log "Attente de l'API GitLab ($GITLAB_URL)"
for _ in $(seq 1 60); do
    [ "$(api_status GET /version)" = 200 ] && break
    sleep 5
done
api GET /version | jq -r '"GitLab \(.version)"'

log "Réglages de l'instance"
api PUT /application/settings \
    --data-urlencode 'signup_enabled=false' \
    --data-urlencode 'auto_devops_enabled=false' > /dev/null
echo "inscriptions fermées, Auto DevOps désactivé"

log "Projet $PROJECT_PATH"
if [ "$(api_status GET "/projects/$PROJECT_ENC")" = 200 ]; then
    echo "déjà présent"
else
    api POST /projects \
        --data-urlencode "name=$PROJECT_NAME" \
        --data-urlencode 'visibility=private' \
        --data-urlencode 'default_branch=main' > /dev/null
    echo "créé"
fi
PROJECT_ID=$(api GET "/projects/$PROJECT_ENC" | jq -r .id)

log "Variable de projet DATEBOOK_PASSWORD (masquée)"
if [ "$(api_status GET "/projects/$PROJECT_ID/variables/DATEBOOK_PASSWORD")" = 200 ]; then
    METHOD=PUT; VAR_PATH="/projects/$PROJECT_ID/variables/DATEBOOK_PASSWORD"
else
    METHOD=POST; VAR_PATH="/projects/$PROJECT_ID/variables"
fi
api "$METHOD" "$VAR_PATH" \
    --data-urlencode 'key=DATEBOOK_PASSWORD' \
    --data-urlencode "value=$DATEBOOK_PASSWORD" \
    --data-urlencode 'masked=true' \
    --data-urlencode 'protected=false' > /dev/null
echo "ok"

log "Push du dépôt de tests"
git config --global --add safe.directory '*'
git config --global user.name 'POC Provisioner'
git config --global user.email 'poc-provisioner@localhost'
git config --global init.defaultBranch main
REMOTE="http://oauth2:${POC_ADMIN_TOKEN}@${GITLAB_URL#http://}/$PROJECT_PATH.git"
WORK=$(mktemp -d)
git clone -q "$REMOTE" "$WORK/repo" 2> /dev/null || git init -q "$WORK/repo"
cd "$WORK/repo"
git checkout -q -B main
# Remplace le contenu par l'arbre de travail courant (hors fichiers ignorés : .env, node_modules...).
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
git -C /src ls-files -z --cached --others --exclude-standard \
    | (cd /src && tar --null -T - -cf - 2> /dev/null) | tar -xf -
git add -A
if git diff --cached --quiet; then
    echo "aucun changement à pousser"
else
    git commit -q -m "Synchronisation depuis le poste ($(date -u +%Y-%m-%dT%H:%M:%SZ))"
    git push -q "$REMOTE" main
    echo "poussé : $(git log -1 --format='%h %s')"
fi
cd / && rm -rf "$WORK"

log "Runner d'instance (executor docker)"
if [ -f "$RUNNER_CONFIG" ] && grep -q 'token = "glrt-' "$RUNNER_CONFIG"; then
    TOKEN=$(sed -n 's/.*token = "\(glrt-[^"]*\)".*/\1/p' "$RUNNER_CONFIG" | head -1)
    if [ "$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$API/runners/verify" --data-urlencode "token=$TOKEN")" = 200 ]; then
        echo "déjà enregistré et valide"
        RUNNER_OK=1
    fi
fi
if [ -z "${RUNNER_OK:-}" ]; then
    TOKEN=$(api POST /user/runners \
        --data-urlencode 'runner_type=instance_type' \
        --data-urlencode 'description=poc-docker-runner' \
        --data-urlencode 'run_untagged=true' | jq -r .token)
    cat > "$RUNNER_CONFIG" <<EOF
concurrent = 2
check_interval = 3

[[runners]]
  name = "poc-docker-runner"
  url = "$GITLAB_URL"
  clone_url = "$GITLAB_URL"
  token = "$TOKEN"
  executor = "docker"
  [runners.docker]
    image = "alpine:3.20"
    # Les conteneurs de job rejoignent le réseau du POC : ils joignent gitlab et datebook par leur nom.
    network_mode = "$DOCKER_NETWORK"
    pull_policy = ["if-not-present"]
    shm_size = 1073741824
    volumes = ["/cache"]
EOF
    echo "runner créé, config écrite (le conteneur gitlab-runner la recharge automatiquement)"
fi

log "Terminé"
cat <<EOF
GitLab        : http://localhost:8929  (root / mot de passe GITLAB_ROOT_PASSWORD)
Projet        : http://localhost:8929/$PROJECT_PATH
Lancer        : Build > Pipelines > « Run pipeline », ou infra/poc-run-pipeline.sh
Maquette      : http://localhost:${DATEBOOK_PORT:-18090}
EOF
