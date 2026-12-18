# Tests E2E application web PHP (Playwright + playwright-bdd)

Tests de bout en bout de l'application web DateBook (PHP). Les scénarios sont écrits en Gherkin (français) et exécutés par Playwright via `playwright-bdd`.

## Sommaire
1. [Démarrage](#1-démarrage)
2. [Architecture](#2-architecture)
3. [Principes à respecter](#3-principes-à-respecter)
4. [Guide : ajouter un nouveau test](#4-guide--ajouter-un-nouveau-test)
5. [Catalogue des steps communs](#5-catalogue-des-steps-communs)
6. [Méthodes de BasePage](#6-méthodes-de-basepage)
7. [Écrire un step ou un page object spécifique](#7-écrire-un-step-ou-un-page-object-spécifique)
8. [Données de test](#8-données-de-test)
9. [Lancer et déboguer](#9-lancer-et-déboguer)
10. [Checklist avant de pousser](#10-checklist-avant-de-pousser)
11. [Erreurs fréquentes](#11-erreurs-fréquentes)
12. [Chaîne POC : maquette DateBook + GitLab + pipeline](#12-chaîne-poc--maquette-datebook--gitlab--pipeline)

---

## 1. Démarrage

```
npm install
npx playwright install firefox
cp .env.example .env      # puis renseigner les valeurs
npm test                  # bddgen + playwright test
```

Variables du `.env` (jamais commité) :

| Variable | Rôle |
|---|---|
| `DATEBOOK_URL` | URL de l'application testée |
| `DATEBOOK_USER` | identifiant du compte de test |
| `DATEBOOK_PASSWORD` | mot de passe du compte de test |

Scripts : `npm test`, `npm run test:headed`, `npm run test:ui`, `npm run bddgen` (génère les specs sans exécuter), `npm run report`.

## 2. Architecture

```
tests/
  common/                       # socle partagé par TOUTES les features
    fixtures.js                 # déclare les page objects + exporte Given/When/Then
    pages/BasePage.js           # actions/vérifications génériques (menus, tableaux, formulaires…)
    pages/LoginPage.js          # connexion
    steps/common.steps.js       # steps génériques réutilisables
    utils/env.js                # lecture du .env
    utils/dates.js              # jetons ${today}, ${todayPlusOneYear}
  features/
    <feature>/                  # UN dossier par fonctionnalité (auth, contrat, offre…)
      <nom>.feature             # scénarios Gherkin
      pages/                    # page objects propres à la feature
      steps/                    # steps propres à la feature
```

Fonctionnement : `playwright.config.js` découvre automatiquement `tests/features/**/*.feature`, `tests/common/steps/*.js` et `tests/features/**/steps/*.js`. `bddgen` transforme les `.feature` en specs (dossier généré `.features-gen/`, ignoré par git).

Règle de dépendance : une feature peut utiliser `common`, **`common` ne dépend jamais d'une feature** (sauf l'enregistrement des fixtures dans `fixtures.js`). Une feature ne dépend jamais d'une autre feature.

## 3. Principes à respecter

1. **Réutiliser avant d'écrire.** Consulter le [catalogue](#5-catalogue-des-steps-communs) : la plupart des scénarios s'écrivent sans aucun nouveau step.
2. **Le Gherkin décrit le métier, pas l'écran.** Pas de sélecteur CSS, d'id ou de détail technique dans un `.feature`.
3. **Aucun sélecteur dans les steps.** Les locators vivent uniquement dans les page objects.
4. **Un step = une phrase, une action.** Il délègue immédiatement à un page object.
5. **Scénarios indépendants.** Chaque scénario commence par « je suis authentifié » et crée ses propres données ; il ne dépend ni de l'ordre d'exécution ni d'un autre scénario.
6. **Pas de donnée en dur fragile** (n° de contrat, dates figées…). Voir [§8](#8-données-de-test).
7. **Pas de `waitForTimeout` / sleep.** Utiliser les assertions `expect(...)` de Playwright, qui attendent automatiquement.
8. **Aucun secret dans le code ni dans git.** Identifiants uniquement via `.env`.
9. **Pas de `console.log` de debug laissé** dans le code poussé.

Locators, par ordre de préférence : `getByRole` → `getByLabel` → `getByPlaceholder` / `getByText` → attribut `data-test` → CSS en dernier recours. Éviter les chemins CSS longs et les index positionnels.

## 4. Guide : ajouter un nouveau test

### Étape 0 : cadrer
- Identifier la feature (ex. `contrat`, `offre`, `campagne`). Si elle n'existe pas : créer `tests/features/<feature>/` avec les sous-dossiers `pages/` et `steps/`.
- Écrire le scénario en langage métier (état initial, action, résultat attendu) avant de coder.

### Étape 1 : écrire le scénario (`.feature`)
Fichier : `tests/features/<feature>/<nom>.feature`, avec l'en-tête de langue :

```gherkin
# language: fr

Fonctionnalité: Gestion des offres

Scénario: Consultation de la liste des offres

    Étant donné que je suis authentifié
    Quand je clique sur le menu "Données commerciales"
    Et je clique sur le sous menu "Offre"
    Alors je suis sur la page "Liste des offres"
    Et le champ de recherche est affiché
```

Conventions :
- Un fichier par fonctionnalité, un scénario par comportement testé, nom explicite (« Création d'un contrat », pas « Test 1 »).
- Mots-clés : `Étant donné que` (contexte), `Quand` (action), `Alors` (résultat), `Et` (enchaînement).
- Les paramètres textuels sont entre guillemets doubles `"…"`.
- Les libellés doivent être **identiques à l'écran** (casse, accents, apostrophes).
- Pour plusieurs scénarios proches avec des données différentes : `Plan du Scénario` + `Exemples`.

### Étape 2 : vérifier que les steps existent
Lancer :
```
npm run bddgen
```
- Tous les steps sont trouvés → passer à l'étape 5.
- Erreur « Missing step » → l'erreur affiche le squelette du step manquant. Aller à l'étape 3.
- Erreur « ambiguous / multiple step definitions » → deux steps ont la même phrase : voir [§11](#11-erreurs-fréquentes).

Avant de créer un step, vérifier s'il s'exprime autrement avec un step commun (reformuler le scénario est préférable à créer un doublon).

### Étape 3 : ajouter les éléments d'interface (menus, sous-menus)
Les menus sont déclarés dans `BasePage` (`this.menus`, `this.sousMenus`) avec leur attribut `data-test`. Si votre scénario passe par un nouveau menu, l'ajouter :

```js
this.sousMenus = {
    'Contrat': '[data-test="menu-item-contrat-level-1"]',
    'Offre':   '[data-test="menu-item-offre-level-1"]',
    'Mon nouveau sous-menu': '[data-test="menu-item-mon-nouveau-sous-menu-level-1"]',
};
```
La clé est exactement le texte écrit dans le `.feature`.

### Étape 4 : créer le page object et les steps spécifiques (si besoin)
Uniquement pour ce qui n'est pas générique. Voir [§7](#7-écrire-un-step-ou-un-page-object-spécifique).

### Étape 5 : exécuter
```
npm run test:headed            # voir le navigateur
npx playwright test -g "Création d'un contrat"   # un seul scénario
```
Le scénario doit passer **plusieurs fois de suite** (au moins 3) avant d'être poussé, pour détecter les tests instables.

### Étape 6 : relire et pousser
Dérouler la [checklist](#10-checklist-avant-de-pousser), puis commit sur une branche dédiée et demande de relecture.

### Lier un scénario à Jira
Chaque scénario porte **un tag `@jira:CLE-123`** (clé du test Jira), placé juste au-dessus de `Scénario:` :

```gherkin
@jira:PROJ-123
Scénario: Création d'un contrat
```

- Plusieurs tests Jira pour un scénario : plusieurs tags (`@jira:PROJ-123 @jira:PROJ-124`).
- Le tag devient une annotation Playwright `jira` (visible dans le rapport HTML, JSON et JUnit) via la fixture automatique de `tests/common/fixtures.js`.
- Les scénarios existants portent `@jira:PROJ-TODO` : remplacer par la vraie clé. Aucun scénario ne doit être poussé avec `PROJ-TODO`.
- Lancer les tests d'un ticket : `npx playwright test --grep "@jira:PROJ-123"`.

## 5. Catalogue des steps communs

Définis dans `tests/common/steps/common.steps.js`. Respecter la formulation exacte.

**Contexte**
| Step | Effet |
|---|---|
| `je suis authentifié` | ouvre l'appli et se connecte avec le compte du `.env` |

**Actions**
| Step | Effet |
|---|---|
| `je clique sur le menu "{menu}"` | menu de niveau 0 (déclaré dans `BasePage.menus`) |
| `je clique sur le sous menu "{sous-menu}"` | sous-menu (déclaré dans `BasePage.sousMenus`) |
| `je clique sur le bouton "{nom}"` | bouton par son nom accessible |
| `je clique sur le lien "{nom}"` | lien par son nom, sinon par son attribut `title` |
| `je recherche "{texte}"` | saisit dans le champ « Rechercher… » |
| `je renseigne les informations :` + tableau `Champ \| Valeur` | remplit un formulaire par libellé de champ (input, textarea, select) |

**Vérifications**
| Step | Effet |
|---|---|
| `je suis sur la page "{titre}"` | le `h1` contient le titre |
| `le message de succès est affiché "{message}"` | bandeau `.alert-success` ; `{Champ}` est remplacé par la valeur saisie à l'étape « je renseigne… » |
| `le fil d'ariane contient :` + liste | éléments du fil d'ariane, dans l'ordre |
| `les informations suivantes sont affichées :` + tableau `Champ \| Valeur` | paires libellé/valeur d'une page de détail |
| `les boutons suivants sont affichés :` + liste | boutons ou liens visibles |
| `le champ de recherche est affiché` | tableau + champ de recherche présents |
| `les colonnes suivantes sont affichées :` + liste | entêtes de tableau |
| `la barre de pagination est affichée` | pagination, info et sélecteur de taille |

Exemple de formulaire :
```gherkin
Quand je renseigne les informations :
    | Champ         | Valeur              |
    | Libellé       | Contrat Auto        |
    | Date de début | ${today}            |
    | Offre         | Offre (Mariem)      |
Alors le message de succès est affiché "Le contrat {Libellé} a été créé avec succès !"
```
Le champ est trouvé par son **libellé exact** ; pour une liste déroulante, la valeur est le **libellé de l'option**.

## 6. Méthodes de BasePage

Utilisables depuis n'importe quel page object (qui hérite de `BasePage`) : `navigateTo`, `clickButton`, `clickLink`, `clickMenu`, `clickSousMenu`, `fillField`, `fillFieldByLabel`, `selectOption`, `checkCheckbox`, `uncheckCheckbox`, `fillForm`, `search`, `verifyPageTitle`, `verifyBreadcrumb`, `verifyInformation(s)`, `verifyButtons`, `verifyTexts`, `verifyTableHeaders`, `verifySearchFieldDisplayed`, `verifyPaginationDisplayed`, `verifySuccessMessage`.

Si une action est utile à plusieurs features, l'ajouter à `BasePage` (ou à un step commun) plutôt que de la dupliquer.

## 7. Écrire un step ou un page object spécifique

### Page object
`tests/features/<feature>/pages/<Nom>Page.js` : une classe qui hérite de `BasePage`. Les locators sont définis dans le constructeur, les actions et vérifications sont des méthodes.

```js
const { expect } = require('@playwright/test');
const { BasePage } = require('../../../common/pages/BasePage');

class OffreListePage extends BasePage {
    constructor(page) {
        super(page);
        this.lignes = page.locator('table tbody tr');
    }

    async verifyNombreLignesAuMoins(n) {
        await expect(this.lignes).not.toHaveCount(0);
        expect(await this.lignes.count()).toBeGreaterThanOrEqual(n);
    }
}

module.exports = { OffreListePage };
```

### Enregistrer la fixture
Dans `tests/common/fixtures.js`, ajouter l'import et la fixture :

```js
const { OffreListePage } = require('../features/offre/pages/OffreListePage');

const test = base.extend({
    // …existants
    offreListePage: async ({ page }, use) => use(new OffreListePage(page)),
});
```

### Steps
`tests/features/<feature>/steps/<feature>.steps.js`. Toujours importer depuis `fixtures.js` (jamais directement depuis `playwright-bdd`) :

```js
const { Then } = require('../../../common/fixtures');

Then('la liste contient au moins {int} offres', async ({ offreListePage }, n) => {
    await offreListePage.verifyNombreLignesAuMoins(n);
});
```

Règles :
- Premier argument = fixtures (objet destructuré), puis les paramètres du step dans l'ordre. Garder le premier argument même s'il est vide : `async ({}, valeur)`.
- Paramètres : `{string}`, `{int}`, `{float}`. Le step ne contient que l'appel au page object.
- Partager une donnée entre steps d'un même scénario : fixture `scenarioData` (objet vierge à chaque scénario). Ne jamais utiliser de variable globale `let` (les scénarios s'exécutent en parallèle).

## 8. Données de test

- **Jetons de date** utilisables dans les tableaux `je renseigne les informations :` : `${today}` et `${todayPlusOneYear}` (ajouter d'autres jetons dans `common/utils/dates.js`).
- **Données uniques :** pour éviter les collisions entre exécutions, suffixer les libellés créés (ex. un horodatage) plutôt que réutiliser un nom fixe.
- **Données existantes :** éviter de s'appuyer sur un enregistrement précis (« Contrat #57 ») : il peut disparaître ou changer. Préférer créer la donnée dans le scénario, ou convenir d'un jeu de données de référence documenté avec l'équipe.
- **Compte de test :** un seul compte via `.env` ; ne jamais committer d'identifiants réels.

## 9. Lancer et déboguer

| Besoin | Commande |
|---|---|
| Tout lancer | `npm test` |
| Voir le navigateur | `npm run test:headed` |
| Mode interactif | `npm run test:ui` |
| Un scénario | `npx playwright test -g "nom du scénario"` |
| Une feature | `npx playwright test tests/features/contrat` (après `npm run bddgen`) |
| Pas à pas | `npx playwright test --debug` |
| Voir le rapport | `npm run report` |

Le rapport HTML contient trace, capture d'écran et vidéo des étapes ; c'est le premier outil pour comprendre un échec. Après toute modification de `.feature` ou de steps, relancer `npm run bddgen` si on n'utilise pas `npm test`.

## 10. Checklist avant de pousser

- [ ] Le scénario a un nom explicite et vit dans le bon dossier de feature.
- [ ] Le scénario porte un tag `@jira:CLE-123` valide (pas `PROJ-TODO`).
- [ ] Le `.feature` ne contient aucun sélecteur technique ni donnée fragile.
- [ ] Les steps communs existants sont réutilisés ; aucun doublon créé.
- [ ] Locators uniquement dans les page objects, par ordre de préférence (rôle/label avant CSS).
- [ ] Aucun `waitForTimeout`, `console.log` de debug, `test.only`, `.skip` oublié.
- [ ] Aucun identifiant ni URL interne dans le code ; `.env` non commité.
- [ ] `npm run bddgen` passe sans erreur.
- [ ] Le scénario passe 3 fois de suite, seul et avec toute la suite.
- [ ] Le README est à jour si un step commun ou une convention a été ajouté.

## 11. Erreurs fréquentes

| Symptôme | Cause / solution |
|---|---|
| `Missing step` au `bddgen` | phrase du `.feature` différente du step (espaces, accents, apostrophes, guillemets) ; ou fichier de steps hors de `tests/features/**/steps/` ou `tests/common/steps/` |
| Step ambigu (défini deux fois) | deux steps identiques ; supprimer le doublon et garder la version commune |
| `Menu non configuré : …` | menu absent de `BasePage.menus` / `sousMenus` (étape 3), ou libellé différent |
| `Variable d'environnement manquante` | `.env` absent ou incomplet (copier `.env.example`) |
| Step créé mais `fixture not found` | fixture non déclarée dans `common/fixtures.js`, ou nom différent dans la destructuration |
| `createBdd() should use 'test' extended from "playwright-bdd"` | import de `Given/When/Then` ailleurs que depuis `common/fixtures.js` |
| Champ introuvable dans `je renseigne les informations :` | le libellé du tableau doit correspondre exactement au `label` du champ à l'écran |
| Test qui passe seul mais échoue en suite | dépendance à une donnée ou à un autre scénario ; rendre le scénario autonome |
| Test instable | remplacer toute attente fixe par une assertion `expect(...)` ; vérifier qu'on attend bien l'élément final de la page |

## 12. Chaîne POC : maquette DateBook + GitLab + pipeline

Objectif : valider la chaîne complète en local, sans dépendre de la vraie DateBook. Une maquette reproduit les écrans couverts par les tests, un GitLab local héberge ce dépôt, et un pipeline lancé à la main exécute les tests contre la maquette.

Les scripts de `infra/` automatisent ce POC local ; ce n'est pas une configuration de production. Pour faire les mêmes étapes à la main, et pour ce qui reste à faire sur le GitLab de production, suivez [docs/TUTORIAL-CI-LOCALE.md](docs/TUTORIAL-CI-LOCALE.md).

```
┌──────────────────── docker compose (réseau poc-net) ────────────────────┐
│  datebook (maquette)  ◄── tests ──  conteneur de job (image Playwright)  │
│        :18090                               ▲ lancé par                 │
│  gitlab (serveur, :8929)  ──── jobs ───►  gitlab-runner (executor docker)│
└──────────────────────────────────────────────────────────────────────────┘
```

| Élément | Emplacement | Rôle |
|---|---|---|
| Maquette DateBook | `datebook-mock/` (Node/Express, image `poc/datebook-mock`) | reproduit connexion, accueil, menus, liste / création / détail de contrat, avec les mêmes libellés et attributs que DateBook. Données en mémoire, réinitialisées au redémarrage (contrat de référence #57 inclus) |
| GitLab | `infra/gitlab/` (image `poc/gitlab-ce`, basée sur `gitlab/gitlab-ce`) | serveur GitLab allégé pour un poste de dev. N'exécute aucun job |
| Runner | service `gitlab-runner` | conteneur séparé ; lance chaque job dans un conteneur jetable via le Docker de l'hôte, branché sur `poc-net` |
| Provisionnement | `infra/provision/`, `infra/poc-up.sh` | crée le projet `root/poc-playwright`, la variable masquée `DATEBOOK_PASSWORD`, pousse ce dépôt, enregistre le runner |
| Pipeline | `.gitlab-ci.yml` | lancement manuel uniquement ; un push ne déclenche rien |

### Démarrer (Git Bash)

```
bash infra/poc-up.sh          # 1er lancement : 5 à 10 min. Idempotent : relancer pour repousser le code
bash infra/poc-run-pipeline.sh                                  # lance le pipeline et attend le résultat
bash infra/poc-run-pipeline.sh --url https://recette... --user x   # autre cible
```

- GitLab : http://localhost:8929, compte `root`, mot de passe `GITLAB_ROOT_PASSWORD` (défini dans `.env`).
- Maquette : http://localhost:18090, compte `MOCK_USER` / `MOCK_PASSWORD` (définis dans `.env`).
- Lancement depuis l'interface : projet `poc-playwright` > Build > Pipelines > **Run pipeline**. Les champs `DATEBOOK_URL` et `DATEBOOK_USER` sont pré-remplis avec la maquette. Pour une autre cible, ajouter aussi `DATEBOOK_PASSWORD` dans le formulaire.
- Résultats : onglet **Tests** du pipeline (rapport JUnit) et artefacts du job (`playwright-report/index.html`, traces dans `test-results/`).
- `infra/poc-up.sh` pousse l'état courant du poste (fichiers non ignorés, commités ou non) : relancez-le après une modification pour la tester dans le pipeline.

### Paramètres (fichier `.env`, avant `poc-up.sh`)

Les identifiants n'ont pas de valeur par défaut versionnée : copiez `.env.example` en `.env` et renseignez `MOCK_PASSWORD`, `GITLAB_ROOT_PASSWORD` et `POC_ADMIN_TOKEN` avec vos propres valeurs. `poc-up.sh` s'arrête avec un message clair si l'une manque.

| Variable | Défaut | Rôle |
|---|---|---|
| `DATEBOOK_PORT` | `18090` | port de la maquette sur le poste |
| `MOCK_USER` / `MOCK_PASSWORD` | `poc` / *obligatoire* | compte de la maquette (et variable de projet `DATEBOOK_PASSWORD`) |
| `GITLAB_ROOT_PASSWORD` | *obligatoire* | mot de passe root, pris en compte au **premier** démarrage seulement |
| `GITLAB_VERSION` / `RUNNER_VERSION` | `latest` | versions des images GitLab et runner |
| `POC_ADMIN_TOKEN` | *obligatoire* | jeton d'API de root utilisé par le provisionnement ; doit commencer par `glpat-` (ex. `glpat-` suivi de 20 caractères aléatoires) |

Ces identifiants ne servent qu'au POC local. N'utilisez pas les identifiants de la vraie DateBook dans ce GitLab.

### Arrêter / réinitialiser

```
docker compose stop                 # arrêt, données conservées
docker compose down -v              # suppression complète (GitLab repart de zéro)
```

### Points d'attention

- L'image `mcr.microsoft.com/playwright:vX.Y.Z-noble` du pipeline doit suivre la version de `@playwright/test` du `package-lock.json`.
- La maquette ne couvre que les écrans testés. Un nouveau scénario sur un autre écran exige d'étendre `datebook-mock/server.js`, avec les libellés et attributs réels (voir `npm run extract:structure`).
- `GITLAB_ROOT_PASSWORD` doit respecter la politique de GitLab : pas de mot courant (dont « gitlab »). Sinon le compte root n'est pas créé et `poc-up.sh` échoue (`Couldn't find User ... root`) ; corriger puis `docker compose down -v`.
- Le runner a accès au Docker de l'hôte (socket monté) : acceptable en local, pas sur une machine partagée.
