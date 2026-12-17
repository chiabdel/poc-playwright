# Tutoriel : chaîne CI locale (GitLab + runner) pour les tests Playwright BDD sur DateBook

Ce guide installe sur votre poste un GitLab et un GitLab Runner dans Docker. Il ajoute aussi un pipeline lancé à la main qui exécute vos tests `playwright-bdd` **directement contre la vraie application DateBook (HTTPS)**.

Point de départ : un projet Playwright BDD existant avec `tests/`, `tools/`, `.env`, `package.json` et `playwright.config.js`.

Chaque étape suit le même modèle : **Objectif → Actions → ✅ Vérification**. Ne passez à l'étape suivante que si la vérification est bonne.

```
┌──────────────────────── Docker (réseau poc-net) ────────────────────────┐
│  gitlab (serveur, http://localhost:8929)  ── jobs ──►  gitlab-runner     │
│                                                          │ lance         │
│                                                          ▼               │
│                                  conteneur de job (image Playwright)     │
└──────────────────────────────────────────────────────────┼───────────────┘
                                                           │ HTTPS
                                                           ▼
                                              DateBook (application réelle)
```

> ⚠️ **À lire avant de commencer**
> - Les scénarios **créent des données** dans DateBook (des contrats, par exemple). Visez un environnement de **recette**, jamais la production.
> - Utilisez un **compte de test dédié**, pas votre compte personnel. Son mot de passe sera stocké dans le GitLab local, en variable masquée.
> - Toutes les commandes se lancent dans **Git Bash**, à la racine du projet.

---

## Étape 0 : prérequis

**Objectif :** avoir les outils et la mémoire nécessaires.

| Outil | Vérification |
|---|---|
| Docker Desktop (moteur WSL 2), démarré | `docker version` affiche *Client* **et** *Server* |
| Docker Compose v2 | `docker compose version` |
| Git for Windows (fournit Git Bash) | `git --version` |
| Node.js ≥ 18 | `node --version` |
| Accès à DateBook depuis le poste (VPN si besoin) | l'URL s'ouvre dans le navigateur |

GitLab est gourmand. Il faut **au moins 6 Go de RAM pour Docker** (16 Go sur le poste conseillés). Avec WSL 2, la limite se règle dans `%UserProfile%\.wslconfig` :

```ini
[wsl2]
memory=8GB
```

Ensuite, lancez `wsl --shutdown` dans PowerShell, puis redémarrez Docker Desktop.

**✅ Vérification :** les commandes ci-dessus répondent toutes sans erreur.

---

## Étape 1 : préparer le projet existant

**Objectif :** le provisionnement copie votre projet dans le GitLab local. Il prend tous les fichiers **non ignorés par Git**. Le projet doit donc être un dépôt Git, avec un `.gitignore` correct.

### 1.1 Dépôt Git

```bash
git status || git init -b main
```

Aucun commit n'est nécessaire : le provisionnement prend l'arbre de travail tel quel.

### 1.2 `.gitignore` : indispensable pour ne pas envoyer `.env` dans GitLab

Le fichier `.gitignore` doit contenir au minimum :

```gitignore
node_modules/
.env
test-results/
playwright-report/
blob-report/
.features-gen/
structure-output/
```

### 1.3 `package-lock.json`

Le job lance `npm ci`, qui exige `package-lock.json`. S'il manque :

```bash
npm install
```

Notez la version exacte de Playwright installée, elle servira à l'étape 2 :

```bash
npx playwright --version      # ex. : Version 1.64.1
```

### 1.4 `playwright.config.js` : réglages attendus en CI

GitLab définit la variable `CI`. Votre configuration doit contenir les éléments suivants, à fusionner avec la vôtre :

```js
module.exports = defineConfig({
  // ...
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  // En CI : rapport JUnit en plus, lu par GitLab (onglet Tests du pipeline).
  reporter: process.env.CI
    ? [['html', { open: 'never' }], ['junit', { outputFile: 'test-results/junit.xml' }], ['line']]
    : 'html',
  use: {
    trace: 'on',
    screenshot: 'on',
    headless: !!process.env.CI,     // pas d'écran dans le conteneur
    ignoreHTTPSErrors: true,        // DateBook en HTTPS avec un certificat interne
  },
  // ...
});
```

### 1.5 Noms des variables d'environnement

Le pipeline fournit aux tests les variables **`DATEBOOK_URL`**, **`DATEBOOK_USER`** et **`DATEBOOK_PASSWORD`**. Vos tests doivent lire ces noms-là, par exemple dans `tests/common/utils/env.js`. Le fichier `.env` n'existe pas dans le conteneur de job, et `dotenv` l'ignore sans erreur.

**✅ Vérification :**

```bash
git check-ignore .env && echo ".env bien ignoré"
npm run bddgen        # aucune étape manquante ni ambiguë
```

---

## Étape 2 : créer les fichiers d'infrastructure

**Objectif :** ajouter les fichiers ci-dessous au projet. Le contenu complet de chaque fichier est donné, il suffit de le copier.

```
votre-projet/
├── .gitattributes
├── .gitlab-ci.yml
├── .env.example
├── docker-compose.yml
└── infra/
    ├── poc-up.sh
    ├── poc-run-pipeline.sh
    ├── gitlab/
    │   ├── Dockerfile
    │   ├── gitlab.poc.rb
    │   └── create-token.rb
    └── provision/
        ├── Dockerfile
        ├── provision.sh
        └── run-pipeline.sh
```

```bash
mkdir -p infra/gitlab infra/provision
```

> ⚠️ **Fins de ligne LF obligatoires.** Ces scripts tournent dans des conteneurs Linux, et un fichier en CRLF provoque des erreurs du type `$'\r': command not found`. Dans VS Code, vérifiez qu'il est écrit **LF** en bas à droite pour chaque fichier, et cliquez dessus pour corriger si besoin.

### 2.1 `.gitattributes`

```gitattributes
# Scripts exécutés dans des conteneurs Linux : fins de ligne LF obligatoires.
*.sh text eol=lf
*.rb text eol=lf
Dockerfile text eol=lf
```

### 2.2 `docker-compose.yml`

```yaml
# Chaîne CI locale : GitLab + runner, tests lancés contre la vraie DateBook.
#   bash infra/poc-up.sh            démarre et provisionne tout
#   bash infra/poc-run-pipeline.sh  lance le pipeline E2E et attend le résultat
# Paramètres dans .env (voir .env.example).
name: poc-playwright

x-provision-env: &provision-env
  GITLAB_URL: http://gitlab:8929
  POC_ADMIN_TOKEN: ${POC_ADMIN_TOKEN:?POC_ADMIN_TOKEN manquant dans .env}
  PROJECT_NAME: poc-playwright
  DOCKER_NETWORK: poc-net
  # Cible par défaut du pipeline, enregistrée en variables de projet GitLab.
  TARGET_URL: ${DATEBOOK_URL:?DATEBOOK_URL manquant dans .env}
  TARGET_USER: ${DATEBOOK_USER:?DATEBOOK_USER manquant dans .env}
  TARGET_PASSWORD: ${DATEBOOK_PASSWORD:?DATEBOOK_PASSWORD manquant dans .env}

services:
  # Serveur GitLab (interface, API, dépôt). N'exécute aucun job.
  gitlab:
    build:
      context: ./infra/gitlab
      args:
        GITLAB_VERSION: ${GITLAB_VERSION:-latest}
    image: poc/gitlab-ce:latest
    hostname: gitlab
    environment:
      GITLAB_ROOT_PASSWORD: ${GITLAB_ROOT_PASSWORD:?GITLAB_ROOT_PASSWORD manquant dans .env}
    ports:
      - "8929:8929"
    shm_size: 256m
    volumes:
      - gitlab-config:/etc/gitlab
      - gitlab-logs:/var/log/gitlab
      - gitlab-data:/var/opt/gitlab
    networks: [poc]
    restart: unless-stopped

  # Runner : récupère les jobs et lance pour chacun un conteneur jetable
  # (image Playwright) via le Docker de l'hôte, sur le réseau poc-net.
  gitlab-runner:
    image: gitlab/gitlab-runner:${RUNNER_VERSION:-latest}
    volumes:
      - runner-config:/etc/gitlab-runner
      - /var/run/docker.sock:/var/run/docker.sock
    depends_on: [gitlab]
    networks: [poc]
    restart: unless-stopped

  # Outil ponctuel (profil « tools ») : provisionnement et lancement de pipeline.
  provisioner:
    build: ./infra/provision
    profiles: [tools]
    environment:
      <<: *provision-env
      # Surcharges ponctuelles passées par poc-run-pipeline.sh --url / --user.
      DATEBOOK_URL: ${DATEBOOK_URL_OVERRIDE:-}
      DATEBOOK_USER: ${DATEBOOK_USER_OVERRIDE:-}
    volumes:
      - .:/src:ro
      - runner-config:/runner-config
    networks: [poc]

networks:
  poc:
    name: poc-net

volumes:
  gitlab-config:
  gitlab-logs:
  gitlab-data:
  runner-config:
```

### 2.3 `.gitlab-ci.yml`

Remplacez `v1.64.1` par **votre** version de Playwright (étape 1.3). L'image doit correspondre exactement à la version de `@playwright/test`.

```yaml
# Pipeline E2E DateBook : lancement manuel uniquement.
#   - interface GitLab : Build > Pipelines > « Run pipeline »
#   - ligne de commande : bash infra/poc-run-pipeline.sh [--url ...] [--user ...]
# Un push ne déclenche rien.
# DATEBOOK_URL, DATEBOOK_USER et DATEBOOK_PASSWORD (masquée) sont des variables
# de projet créées par infra/poc-up.sh à partir de .env. Une variable ajoutée dans
# le formulaire « Run pipeline » les remplace pour ce lancement.

workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "web" || $CI_PIPELINE_SOURCE == "api"

stages:
  - test

e2e:playwright:
  stage: test
  # La version de l'image doit suivre celle de @playwright/test (package-lock.json).
  image: mcr.microsoft.com/playwright:v1.64.1-noble
  variables:
    npm_config_cache: "$CI_PROJECT_DIR/.npm"
  cache:
    key:
      files: [package-lock.json]
    paths: [.npm/]
  script:
    - 'echo "Cible : $DATEBOOK_URL (utilisateur $DATEBOOK_USER)"'
    - npm ci --no-audit --no-fund
    - npx bddgen
    - npx playwright test
  artifacts:
    when: always
    expire_in: 7 days
    expose_as: "Rapport Playwright"
    paths:
      - playwright-report/
      - test-results/
    reports:
      junit: test-results/junit.xml
```

### 2.4 `infra/gitlab/Dockerfile`

```dockerfile
# Image GitLab CE du POC : l'image officielle + une configuration allégée
# (poste de développement) + le script de création du jeton d'administration
# utilisé par le provisionnement automatique.
ARG GITLAB_VERSION=latest
FROM gitlab/gitlab-ce:${GITLAB_VERSION}

COPY gitlab.poc.rb create-token.rb /opt/poc/

# Lu par Omnibus à chaque « reconfigure » (démarrage du conteneur).
ENV GITLAB_OMNIBUS_CONFIG="from_file('/opt/poc/gitlab.poc.rb')"
```

### 2.5 `infra/gitlab/gitlab.poc.rb`

```ruby
# Configuration Omnibus du GitLab local du POC (non destinée à la production).

# URL vue depuis le poste (navigateur). Le port d'écoute de nginx en découle (8929).
# Depuis le réseau Docker du POC, GitLab est joignable sur http://gitlab:8929.
external_url 'http://localhost:8929'

# Allègement mémoire : un seul processus Puma, Sidekiq réduit, pas de monitoring.
puma['worker_processes'] = 0
sidekiq['concurrency'] = 10
prometheus_monitoring['enable'] = false
gitlab_kas['enable'] = false
gitlab_rails['usage_ping_enabled'] = false
```

### 2.6 `infra/gitlab/create-token.rb`

```ruby
# Crée (si besoin) le jeton d'accès personnel de root utilisé par le provisionnement.
# Lancé par infra/poc-up.sh :  gitlab-rails runner /opt/poc/create-token.rb
# La valeur du jeton vient de la variable d'environnement POC_ADMIN_TOKEN.

value = ENV.fetch('POC_ADMIN_TOKEN')
existing = PersonalAccessToken.find_by_token(value)

if existing&.active?
  puts 'Jeton de provisionnement déjà présent.'
else
  user = User.find_by_username!('root')
  attrs = {
    name: 'poc-provisioning',
    scopes: %w[api create_runner],
    expires_at: 364.days.from_now,
  }
  if PersonalAccessToken.column_names.include?('organization_id') && defined?(Organizations::Organization)
    attrs[:organization_id] = Organizations::Organization.default_organization.id
  end
  token = user.personal_access_tokens.build(attrs)
  token.set_token(value)
  token.save!
  puts 'Jeton de provisionnement créé.'
end
```

### 2.7 `infra/provision/Dockerfile`

```dockerfile
# Outils de provisionnement du POC (API GitLab, push du dépôt, lancement de pipeline).
FROM alpine:3.20
RUN apk add --no-cache bash curl jq git tar
COPY provision.sh run-pipeline.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/provision.sh /usr/local/bin/run-pipeline.sh
ENTRYPOINT ["bash"]
CMD ["/usr/local/bin/provision.sh"]
```

### 2.8 `infra/provision/provision.sh`

```bash
#!/usr/bin/env bash
# Provisionne le GitLab local du POC. Idempotent : peut être relancé sans risque.
#   1. réglages d'instance (inscriptions fermées, Auto DevOps désactivé)
#   2. projet root/poc-playwright + variables DATEBOOK_URL, DATEBOOK_USER, DATEBOOK_PASSWORD (masquée)
#   3. push du dépôt de tests (fichiers suivis et non ignorés de /src)
#   4. création du runner d'instance et écriture de son config.toml
# Lancé dans le conteneur « provisioner » par infra/poc-up.sh.
set -euo pipefail

: "${GITLAB_URL:?}" "${POC_ADMIN_TOKEN:?}" "${PROJECT_NAME:?}" "${TARGET_URL:?}" "${TARGET_USER:?}" "${TARGET_PASSWORD:?}"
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

# set_var CLÉ VALEUR MASQUÉE(true|false) : crée ou met à jour une variable de projet
set_var() {
    local key=$1 value=$2 masked=$3 method path
    if [ "$(api_status GET "/projects/$PROJECT_ID/variables/$key")" = 200 ]; then
        method=PUT; path="/projects/$PROJECT_ID/variables/$key"
    else
        method=POST; path="/projects/$PROJECT_ID/variables"
    fi
    api "$method" "$path" \
        --data-urlencode "key=$key" \
        --data-urlencode "value=$value" \
        --data-urlencode "masked=$masked" \
        --data-urlencode 'protected=false' > /dev/null
    echo "$key ok"
}

log "Variables de projet (cible DateBook)"
set_var DATEBOOK_URL "$TARGET_URL" false
set_var DATEBOOK_USER "$TARGET_USER" false
set_var DATEBOOK_PASSWORD "$TARGET_PASSWORD" true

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
    # Les conteneurs de job rejoignent le réseau du POC : ils joignent gitlab par son nom.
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
Cible         : $TARGET_URL (utilisateur $TARGET_USER)
EOF
```

### 2.9 `infra/provision/run-pipeline.sh`

```bash
#!/usr/bin/env bash
# Lance le pipeline E2E sur main via l'API (équivalent du bouton « Run pipeline »)
# et attend son résultat. Variables facultatives : DATEBOOK_URL, DATEBOOK_USER.
# Code de sortie 0 si le pipeline réussit.
set -euo pipefail

: "${GITLAB_URL:?}" "${POC_ADMIN_TOKEN:?}" "${PROJECT_NAME:?}"
API="$GITLAB_URL/api/v4"
PROJECT_ENC="root%2F$PROJECT_NAME"
api() { curl -sS --fail-with-body -H "PRIVATE-TOKEN: $POC_ADMIN_TOKEN" "$@"; }

BODY=$(jq -n --arg url "${DATEBOOK_URL:-}" --arg user "${DATEBOOK_USER:-}" '
  {ref: "main", variables: (
    [ (if $url  != "" then {key: "DATEBOOK_URL",  value: $url}  else empty end),
      (if $user != "" then {key: "DATEBOOK_USER", value: $user} else empty end) ])}')

if ! PIPELINE=$(api -X POST -H 'Content-Type: application/json' -d "$BODY" "$API/projects/$PROJECT_ENC/pipeline"); then
    echo "Création du pipeline refusée par GitLab : $PIPELINE"
    exit 1
fi
ID=$(jq -r .id <<< "$PIPELINE")
echo "Pipeline #$ID lancé : $(jq -r .web_url <<< "$PIPELINE")"

while :; do
    STATUS=$(api "$API/projects/$PROJECT_ENC/pipelines/$ID" | jq -r .status)
    case "$STATUS" in
        success|failed|canceled|skipped) break ;;
    esac
    echo "  statut : $STATUS"
    sleep 10
done

echo "Résultat : $STATUS"
api "$API/projects/$PROJECT_ENC/pipelines/$ID/test_report" \
    | jq -r '"Tests : \(.total_count) au total, \(.success_count) réussis, \(.failed_count) en échec, \(.skipped_count) ignorés"' || true
[ "$STATUS" = success ]
```

### 2.10 `infra/poc-up.sh`

```bash
#!/usr/bin/env bash
# Démarre la chaîne du POC et la provisionne. Idempotent.
# Premier lancement : 5 à 10 min (téléchargement des images, initialisation de GitLab).
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash (Windows) : ne pas réécrire les chemins Linux passés à docker
cd "$(dirname "$0")/.."

# Paramètres : lus dans .env (non versionné), voir .env.example.
[ -f .env ] && { set -a; . ./.env; set +a; }
for var in DATEBOOK_URL DATEBOOK_USER DATEBOOK_PASSWORD GITLAB_ROOT_PASSWORD POC_ADMIN_TOKEN; do
    [ -n "${!var:-}" ] || { echo "Variable $var manquante : la définir dans .env (voir .env.example)"; exit 1; }
done

echo "==> Construction et démarrage des conteneurs"
docker compose up -d --build gitlab gitlab-runner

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
```

### 2.11 `infra/poc-run-pipeline.sh`

```bash
#!/usr/bin/env bash
# Lance le pipeline E2E (équivalent de « Run pipeline » dans GitLab) et attend le résultat.
# Options : --url <URL cible>  --user <identifiant>  (par défaut : la cible définie dans .env)
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

while [ $# -gt 0 ]; do
    case "$1" in
        --url)  export DATEBOOK_URL_OVERRIDE="$2"; shift 2 ;;
        --user) export DATEBOOK_USER_OVERRIDE="$2"; shift 2 ;;
        *) echo "Option inconnue : $1"; exit 2 ;;
    esac
done

docker compose run --rm provisioner /usr/local/bin/run-pipeline.sh
```

### 2.12 `.env.example` (versionné, sans aucune valeur secrète)

```dotenv
# Cible des tests (en local et, via infra/poc-up.sh, dans le pipeline GitLab)
DATEBOOK_URL=https://datebook-recette.mondomaine.local/
DATEBOOK_USER=
DATEBOOK_PASSWORD=

# GitLab local (docker compose, infra/poc-up.sh) : choisir ses propres valeurs
GITLAB_ROOT_PASSWORD=
POC_ADMIN_TOKEN=
# Facultatif : versions des images (défaut : latest)
# GITLAB_VERSION=
# RUNNER_VERSION=
```

**✅ Vérification :** la commande suivante ne doit **rien** afficher. Si elle liste un fichier, il est en CRLF : corrigez-le avec `sed -i 's/\r$//' <fichier>`.

```bash
grep -rl $'\r' infra docker-compose.yml .gitlab-ci.yml .gitattributes
```

---

## Étape 3 : renseigner `.env`

**Objectif :** définir la cible DateBook et les identifiants du GitLab local.

Complétez votre `.env` existant pour qu'il contienne :

```dotenv
DATEBOOK_URL=https://datebook-recette.mondomaine.local/
DATEBOOK_USER=compte.test
DATEBOOK_PASSWORD=********

GITLAB_ROOT_PASSWORD=********
POC_ADMIN_TOKEN=glpat-...
```

- `GITLAB_ROOT_PASSWORD` : mot de passe du compte `root` du GitLab local. Choisissez-en un robuste, **sans mot courant** (ni « gitlab », ni « password »…), sinon GitLab ne crée pas le compte. Il n'est lu **qu'au premier démarrage**.
- `POC_ADMIN_TOKEN` : jeton d'API utilisé par les scripts. Il doit commencer par `glpat-`. Pour le générer :

  ```bash
  echo "glpat-$(openssl rand -hex 10)"
  ```

- `DATEBOOK_PASSWORD` sera enregistré en variable **masquée** dans GitLab. GitLab exige alors **au moins 8 caractères** et refuse certains caractères spéciaux (voir le dépannage).

**✅ Vérification :**

```bash
docker compose config -q && echo "configuration OK"
```

Si une variable manque, le message la nomme, par exemple `DATEBOOK_URL manquant dans .env`.

---

## Étape 4 : vérifier qu'un conteneur joint DateBook

**Objectif :** valider le réseau **avant** d'installer GitLab. C'est le point qui bloque le plus souvent : DNS interne, VPN, proxy. La commande télécharge aussi l'image Playwright du pipeline (environ 2 Go, à remplacer par votre version).

```bash
set -a; . ./.env; set +a
docker run --rm -e URL="$DATEBOOK_URL" mcr.microsoft.com/playwright:v1.64.1-noble \
  node -e 'fetch(process.env.URL).then(r=>console.log("OK HTTP "+r.status)).catch(e=>{console.log("ECHEC "+((e.cause&&e.cause.code)||e.message));process.exit(1)})'
```

**✅ Vérification :** interprétez le résultat ainsi.

| Résultat | Signification | Suite |
|---|---|---|
| `OK HTTP 200` (ou 302, 401…) | DateBook est joignable | étape 5 |
| `ECHEC SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `DEPTH_ZERO_SELF_SIGNED_CERT` | joignable, mais avec un certificat d'entreprise que Node ne reconnaît pas | **sans gravité**, car le navigateur l'accepte grâce à `ignoreHTTPSErrors: true` : étape 5 |
| `ECHEC ENOTFOUND` | le nom de DateBook n'est pas résolu depuis Docker | dépannage « DNS » |
| `ECHEC ETIMEDOUT`, `ECONNREFUSED`, `UND_ERR_CONNECT_TIMEOUT` | réseau inaccessible : VPN, proxy ou pare-feu | dépannage « VPN / proxy » |

---

## Étape 5 : démarrer GitLab, le runner et provisionner

**Objectif :** une seule commande démarre et configure tout. Elle crée le projet `root/poc-playwright` avec les variables `DATEBOOK_URL`, `DATEBOOK_USER` et `DATEBOOK_PASSWORD` (masquée), pousse votre code et enregistre le runner.

```bash
bash infra/poc-up.sh
```

Le premier lancement prend **5 à 10 minutes**, le temps de télécharger les images et d'initialiser GitLab. Le script peut être relancé sans risque.

**✅ Vérification :** la sortie se termine par :

```
==> Terminé
GitLab        : http://localhost:8929  (root / mot de passe GITLAB_ROOT_PASSWORD)
Projet        : http://localhost:8929/root/poc-playwright
...
Cible         : https://datebook-recette... (utilisateur compte.test)
```

Ensuite :
1. Ouvrez http://localhost:8929 et connectez-vous en `root` avec `GITLAB_ROOT_PASSWORD`.
2. Ouvrez le projet **poc-playwright** et vérifiez que vos fichiers y sont, **sans** `.env` ni `node_modules`.
3. Dans **Settings > CI/CD > Variables**, vous devez voir les 3 variables `DATEBOOK_*`.
4. Dans **Admin > CI/CD > Runners**, le runner `poc-docker-runner` doit être affiché *Online* (pastille verte).

---

## Étape 6 : lancer le pipeline

**Objectif :** exécuter les tests dans GitLab. Un push ne déclenche rien, le lancement est toujours manuel.

**En ligne de commande** (lance le pipeline et attend le résultat) :

```bash
bash infra/poc-run-pipeline.sh
# autre cible ponctuelle, sans toucher aux variables du projet :
bash infra/poc-run-pipeline.sh --url https://autre-recette.mondomaine.local/ --user autre.compte
```

**Depuis l'interface :** ouvrez le projet, puis **Build > Pipelines > Run pipeline > Run pipeline**. Pour viser une autre cible le temps d'un lancement, ajoutez dans le formulaire les variables `DATEBOOK_URL`, `DATEBOOK_USER` ou `DATEBOOK_PASSWORD`. Elles priment sur celles du projet.

**✅ Vérification :** la commande affiche `Résultat : success` et le décompte des tests. Dans GitLab, le job `e2e:playwright` est vert, et son journal commence par `Cible : https://...`.

---

## Étape 7 : lire les résultats

- Onglet **Tests** du pipeline : la liste des scénarios réussis ou en échec, issue du rapport JUnit.
- Artefacts du job, conservés 7 jours : bouton **Rapport Playwright** ou **Browse**, puis `playwright-report/index.html`. Pour l'ouvrir en local avec les traces, téléchargez l'archive et lancez `npx playwright show-report <dossier>/playwright-report`.
- `test-results/` contient les traces et les captures de chaque test.

---

## Étape 8 : cycle de travail au quotidien

```bash
# 1. modifier / ajouter des scénarios, vérifier en local
npm test
# 2. repousser l'état du poste dans le GitLab local (fichiers commités ou non)
bash infra/poc-up.sh
# 3. lancer le pipeline
bash infra/poc-run-pipeline.sh
```

Si `DATEBOOK_URL`, `DATEBOOK_USER` ou `DATEBOOK_PASSWORD` change dans `.env`, relancez `bash infra/poc-up.sh` pour mettre à jour les variables du projet.

---

## Étape 9 : arrêter ou réinitialiser

```bash
docker compose stop          # arrêt, données conservées (redémarrage : bash infra/poc-up.sh)
docker compose down -v       # suppression complète : GitLab, projet, runner et mot de passe stocké
```

---

## Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| `Variable ... manquante` ou `... manquant dans .env` | `.env` incomplet | compléter `.env` (étape 3) |
| `$'\r': command not found`, `bad interpreter` | script enregistré en CRLF | `sed -i 's/\r$//' <fichier>`, puis vérifier « LF » dans VS Code |
| `Couldn't find User ... root` | `GITLAB_ROOT_PASSWORD` refusé par la politique de GitLab | choisir un mot de passe plus robuste, puis `docker compose down -v` et `bash infra/poc-up.sh` |
| `GitLab n'est pas prêt après 20 min` | mémoire Docker insuffisante | augmenter la RAM WSL (étape 0) ; voir `docker compose logs gitlab` |
| Erreur 400 sur `DATEBOOK_PASSWORD` (`value is invalid`, `masked`) | mot de passe incompatible avec une variable masquée : moins de 8 caractères ou caractère refusé | utiliser un mot de passe compatible pour le compte de test ; à défaut, remplacer `true` par `false` sur la ligne `set_var DATEBOOK_PASSWORD` de `provision.sh` (le mot de passe apparaîtra alors en clair dans les réglages, pas dans les journaux) |
| Job bloqué en *pending* | runner absent ou hors ligne | `docker compose ps` ; relancer `bash infra/poc-up.sh` |
| Job : `npm ci` en échec (`ETIMEDOUT` vers registry.npmjs.org) | proxy d'entreprise | voir « VPN / proxy » |
| Job : `Executable doesn't exist` ou version de navigateur introuvable | image Playwright différente de la version de `@playwright/test` | aligner le tag de l'image dans `.gitlab-ci.yml` (étape 1.3) |
| Job : `Variable d'environnement manquante : DATEBOOK_...` | variables de projet absentes | vérifier **Settings > CI/CD > Variables**, relancer `bash infra/poc-up.sh` |
| Tests : `NS_ERROR_UNKNOWN_HOST` ou `ENOTFOUND` | DNS (voir ci-dessous) | voir « DNS » |
| Tests verts en local, en échec en CI sur des délais | DateBook plus lent depuis Docker, ou un seul worker | consulter la trace dans les artefacts ; ne jamais ajouter de `waitForTimeout` |

**DNS : le nom de DateBook n'est pas résolu dans les conteneurs.** Récupérez l'IP depuis le poste (`nslookup datebook-recette.mondomaine.local`), puis déclarez-la dans la configuration du runner. Dans `infra/provision/provision.sh`, ajoutez sous `[runners.docker]` :

```toml
    extra_hosts = ["datebook-recette.mondomaine.local:10.1.2.3"]
```

Ensuite, faites recréer le runner :

```bash
docker compose exec gitlab-runner rm /etc/gitlab-runner/config.toml
bash infra/poc-up.sh
```

L'ancien runner reste listé hors ligne dans GitLab. Vous pouvez le supprimer depuis **Admin > CI/CD > Runners**.

**VPN / proxy :**
- VPN : Docker Desktop passe en général par le VPN du poste. Sinon, activez dans Docker Desktop **Settings > Resources > Network** l'option de réseau proposée pour les VPN, si votre version la propose, ou demandez la route à l'équipe réseau.
- Proxy d'entreprise : renseignez-le dans Docker Desktop **Settings > Resources > Proxies** pour le téléchargement des images. Pour les jobs (`npm ci`, accès à DateBook), ajoutez dans `.gitlab-ci.yml`, au niveau du job `e2e:playwright` :

  ```yaml
    variables:
      npm_config_cache: "$CI_PROJECT_DIR/.npm"
      HTTP_PROXY: "http://proxy.mondomaine.local:8080"
      HTTPS_PROXY: "http://proxy.mondomaine.local:8080"
      NO_PROXY: "gitlab,localhost,127.0.0.1,.mondomaine.local"
  ```

  Gardez `gitlab` dans `NO_PROXY`, et ajoutez-y le domaine de DateBook s'il est interne.

---

## Rappels de sécurité

- `.env` n'est jamais versionné ni poussé (étape 1.2). Ne mettez **aucune** valeur dans `.env.example`.
- Le GitLab local écoute sur `localhost:8929`, en HTTP : il est réservé au poste de développement.
- Le runner a accès au Docker de l'hôte (socket monté) : acceptable sur votre poste, pas sur une machine partagée.
- Pour effacer le mot de passe DateBook stocké : `docker compose down -v`.
