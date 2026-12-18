# Tutoriel : GitLab + runner en local, puis pipeline des tests Playwright

Ce tutoriel installe **à la main** un GitLab et un GitLab Runner dans Docker, configure le pipeline du projet, puis lance les tests. Aucun script : chaque commande est tapée et comprise.

> **Et en production ?** Le GitLab existe déjà. Seules les étapes 4, 5 et 7 s'appliquent (pousser le code, créer la variable `DATEBOOK_PASSWORD`, lancer le pipeline), plus la vérification d'un runner (voir [En production](#en-production)). Le dossier `infra/` et `docker-compose.yml` ne servent **qu'à automatiser le POC local** : ce n'est pas une configuration de production.

```
┌──────────────────── Docker, réseau gitlab-net ────────────────────┐
│  gitlab (http://localhost:8929) ── jobs ──► gitlab-runner          │
│                                               │ lance               │
│                                               ▼                     │
│                           conteneur de job (image Playwright) ──────┼──► DateBook
└────────────────────────────────────────────────────────────────────┘
```

Toutes les commandes se lancent dans **Git Bash**, à la racine du projet. Commencez chaque session Git Bash par :

```bash
export MSYS_NO_PATHCONV=1   # empêche Git Bash de réécrire les chemins Linux passés à Docker
```

---

## Étape 0 : prérequis

- Docker Desktop démarré : `docker version` affiche *Client* **et** *Server*.
- Au moins **6 Go de RAM pour Docker** (GitLab est gourmand). Avec WSL 2, dans `%UserProfile%\.wslconfig` :
  ```ini
  [wsl2]
  memory=8GB
  ```
  puis `wsl --shutdown` dans PowerShell et redémarrage de Docker Desktop.
- `.env` est bien ignoré par Git : `git check-ignore .env` doit afficher `.env`.

## Étape 1 : créer le réseau Docker

GitLab, le runner et les conteneurs de job doivent se voir par leur nom.

```bash
docker network create gitlab-net
```

## Étape 2 : démarrer GitLab

```bash
docker run -d --name gitlab --hostname gitlab --network gitlab-net \
  -p 8929:8929 --shm-size 256m \
  -e GITLAB_OMNIBUS_CONFIG="external_url 'http://localhost:8929'; puma['worker_processes'] = 0; prometheus_monitoring['enable'] = false" \
  -v gitlab-config:/etc/gitlab -v gitlab-logs:/var/log/gitlab -v gitlab-data:/var/opt/gitlab \
  gitlab/gitlab-ce:latest
```

- `external_url` : adresse de GitLab vue depuis votre navigateur.
- `puma[...]` et `prometheus[...]` : réduisent la mémoire consommée (facultatif).

Le premier démarrage prend **5 à 10 minutes**. Suivez-le avec `docker logs -f gitlab` (Ctrl+C pour quitter le suivi).

**✅ Vérification :** http://localhost:8929 affiche la page de connexion.

Connectez-vous avec `root` et le mot de passe initial :

```bash
docker exec gitlab grep 'Password:' /etc/gitlab/initial_root_password
```

Ce fichier est supprimé au bout de 24 h : changez tout de suite le mot de passe (avatar > **Edit profile** > **Password**).

## Étape 3 : démarrer le runner et l'enregistrer

**3.1 Démarrer le conteneur du runner.** Il reçoit le socket Docker de l'hôte pour lancer un conteneur par job.

```bash
docker run -d --name gitlab-runner --network gitlab-net \
  -v gitlab-runner-config:/etc/gitlab-runner \
  -v /var/run/docker.sock:/var/run/docker.sock \
  gitlab/gitlab-runner:latest
```

**3.2 Créer le runner dans GitLab.** **Admin** (en bas à gauche) > **CI/CD** > **Runners** > **New instance runner**. Cochez **Run untagged jobs**, cliquez **Create runner**, puis copiez le jeton `glrt-...` affiché.

**3.3 Enregistrer le runner** (remplacez `glrt-XXXX`) :

```bash
docker exec gitlab-runner gitlab-runner register --non-interactive \
  --url http://gitlab:8929 \
  --clone-url http://gitlab:8929 \
  --token glrt-XXXX \
  --executor docker \
  --docker-image alpine:3.20 \
  --docker-network-mode gitlab-net \
  --docker-shm-size 1073741824
```

- `--url` / `--clone-url` : le runner et les jobs joignent GitLab par son nom sur le réseau Docker (`localhost` ne marcherait pas depuis un conteneur).
- `--docker-network-mode` : chaque conteneur de job rejoint `gitlab-net`.
- `--docker-shm-size` : 1 Go de mémoire partagée pour que Firefox ne plante pas.

**✅ Vérification :** dans **Admin > CI/CD > Runners**, le runner est *Online* (pastille verte).

## Étape 4 : créer le projet et pousser le code

**4.1** Dans GitLab : **New project** > **Create blank project**. Nom `poc-playwright`, **décochez** *Initialize repository with a README*, puis **Create project**.

**4.2** Depuis le poste (identifiant `root` et son mot de passe quand Git les demande) :

```bash
git remote add gitlab http://localhost:8929/root/poc-playwright.git
git push gitlab HEAD:main
```

Seuls les fichiers commités sont envoyés : `.env` et `node_modules` restent sur le poste.

**✅ Vérification :** le projet affiche vos fichiers, dont `.gitlab-ci.yml`, et **pas** de `.env`.

## Étape 5 : déclarer le mot de passe de test

Le pipeline lit `DATEBOOK_URL`, `DATEBOOK_USER` et `DATEBOOK_PASSWORD`. L'URL et l'identifiant se saisissent au lancement. Le mot de passe est stocké une fois, masqué :

Projet > **Settings** > **CI/CD** > **Variables** > **Add variable** :

| Champ | Valeur |
|---|---|
| Key | `DATEBOOK_PASSWORD` |
| Value | le mot de passe du compte de test |
| Visibility | **Masked** (8 caractères minimum) |
| Protect variable | décoché |

> Utilisez un **compte de test** et un environnement de **recette** : les scénarios créent des données.

## Étape 6 (facultatif) : démarrer la maquette DateBook

Pour tester la chaîne sans la vraie application, lancez la maquette sur le même réseau. Elle répond alors à l'adresse `http://datebook:3000/`, déjà pré-remplie dans le formulaire du pipeline.

```bash
docker build -t datebook-mock ./datebook-mock
docker run -d --name datebook --network gitlab-net \
  -e MOCK_USER=poc -e MOCK_PASSWORD=<mot de passe> datebook-mock
```

`<mot de passe>` doit être la valeur de `DATEBOOK_PASSWORD` saisie à l'étape 5.

## Étape 7 : lancer le pipeline

Un push ne déclenche rien : le lancement est toujours manuel.

Projet > **Build** > **Pipelines** > **Run pipeline**. Le formulaire est pré-rempli :

- `DATEBOOK_URL` : `http://datebook:3000/` (maquette). Pour la vraie DateBook, mettez son URL.
- `DATEBOOK_USER` : `poc` (maquette). Sinon, l'identifiant du compte de test.

Cliquez **Run pipeline**.

**✅ Vérification :** le job `e2e:playwright` passe au vert. Son journal commence par `Cible : ...`.

Résultats :
- onglet **Tests** du pipeline : scénarios réussis ou en échec ;
- artefacts du job (7 jours) : **Browse** > `playwright-report/index.html`, traces dans `test-results/`.

## Au quotidien

```bash
docker start gitlab gitlab-runner     # (et datebook si besoin) ; GitLab met ~2 min à répondre
git push gitlab HEAD:main             # envoyer vos derniers commits
# puis Build > Pipelines > Run pipeline
docker stop gitlab gitlab-runner      # arrêt, données conservées
```

Tout supprimer :

```bash
docker rm -f gitlab gitlab-runner datebook
docker volume rm gitlab-config gitlab-logs gitlab-data gitlab-runner-config
docker network rm gitlab-net
```

---

## En production

Le GitLab de l'entreprise remplace les étapes 1 à 3. Il reste :

1. **Le fichier `.gitlab-ci.yml`** à la racine du dépôt : c'est la seule configuration du pipeline.
2. **Un runner** capable de lancer une image Docker : projet > **Settings > CI/CD > Runners**. S'il n'y en a pas, ou s'il impose des *tags*, voyez avec l'administrateur GitLab (ajoutez alors `tags: [...]` au job).
3. **La variable masquée `DATEBOOK_PASSWORD`** (étape 5).
4. **L'accès réseau** du runner à DateBook et au registre npm.
5. **Le lancement** depuis **Run pipeline** (étape 7), avec l'URL et l'identifiant de la cible.

Rien dans `infra/` ni dans `docker-compose.yml` n'est nécessaire en production.

---

## Dépannage

| Symptôme | Solution |
|---|---|
| http://localhost:8929 ne répond pas après 10 min | mémoire Docker insuffisante (étape 0) ; `docker logs gitlab` |
| Job bloqué en *pending* | runner absent ou hors ligne, ou *Run untagged jobs* non coché (étape 3) |
| Job : `Could not resolve host: localhost` ou échec du clonage | `--clone-url http://gitlab:8929` oublié à l'étape 3.3 : supprimez le runner et ré-enregistrez-le |
| Job : `Executable doesn't exist` | le tag de l'image dans `.gitlab-ci.yml` doit égaler la version de `@playwright/test` |
| Tests : `NS_ERROR_UNKNOWN_HOST` sur `datebook` | maquette non démarrée ou pas sur `gitlab-net` (étape 6) |
| Tests : nom de la vraie DateBook non résolu | ajoutez `extra_hosts = ["datebook.mondomaine.local:10.1.2.3"]` sous `[runners.docker]` dans `config.toml` du runner (`docker exec -it gitlab-runner vi /etc/gitlab-runner/config.toml`) |
| `npm ci` en échec (`ETIMEDOUT`) | proxy d'entreprise : ajoutez `HTTP_PROXY`, `HTTPS_PROXY` et `NO_PROXY: "gitlab,localhost"` dans les `variables` du job |
| Erreur à l'enregistrement de `DATEBOOK_PASSWORD` masquée | moins de 8 caractères ou caractère refusé par GitLab : changez le mot de passe du compte de test |

## Sécurité

- `.env` n'est jamais commité ni poussé.
- Ce GitLab local est en HTTP sur `localhost` : réservé au poste de développement.
- Le runner a accès au Docker de l'hôte : acceptable sur votre poste, pas sur une machine partagée.
