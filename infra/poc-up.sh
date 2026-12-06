#!/usr/bin/env bash
# Démarre la chaîne du POC et la provisionne. Idempotent.
# Premier lancement : 5 à 10 min (téléchargement des images, initialisation de GitLab).
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash (Windows) : ne pas réécrire les chemins Linux passés à docker
cd "$(dirname "$0")/.."

# Identifiants du POC : lus dans .env (non versionné), voir .env.example.
[ -f .env ] && { set -a; . ./.env; set +a; }
for var in MOCK_PASSWORD GITLAB_ROOT_PASSWORD POC_ADMIN_TOKEN; do
    [ -n "${!var:-}" ] || { echo "Variable $var manquante : la définir dans .env (voir .env.example)"; exit 1; }
done

echo "==> Construction et démarrage des conteneurs"
docker compose up -d --build datebook gitlab gitlab-runner

# Le healthcheck de l'image GitLab passe avant la fin des migrations au premier démarrage :
# on attend que la page de connexion réponde, ce qui suppose la base prête.
echo "==> Attente de GitLab (page de connexion disponible)"
READY=
for i in $(seq 1 120); do
    if docker compose exec -T gitlab curl -sf -o /dev/null http://localhost:8929/users/sign_in 2> /dev/null; then
        READY=1; break
    fi
    [ $((i % 6)) = 0 ] && echo "  toujours en démarrage... ($((i * 10)) s)"
    sleep 10
done
[ -n "$READY" ] || { echo "GitLab n'est pas prêt après 20 min : docker compose logs gitlab"; exit 1; }

echo "==> Jeton d'administration du provisionnement"
for attempt in 1 2 3 4 5; do
    if docker compose exec -T -e POC_ADMIN_TOKEN="$POC_ADMIN_TOKEN" \
        gitlab gitlab-rails runner /opt/poc/create-token.rb 2> /tmp/poc-token.err; then
        break
    fi
    [ "$attempt" = 5 ] && { tail -20 /tmp/poc-token.err; exit 1; }
    echo "  GitLab pas encore prêt, nouvel essai dans 30 s ($attempt/5)"
    sleep 30
done

echo "==> Provisionnement (projet, variables, push, runner)"
docker compose run --rm --build provisioner /usr/local/bin/provision.sh
