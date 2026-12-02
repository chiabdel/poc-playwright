const { test: base, createBdd } = require('playwright-bdd');

const { BasePage } = require('./pages/BasePage');
const { LoginPage } = require('./pages/LoginPage');
const {
    ConsultationDetailContratPage
} = require('../features/contrat/pages/ConsultationDetailContratPage');

/**
 * Point d'entrée unique des fixtures : chaque page object y est déclaré une fois
 * et injecté dans les steps via la destructuration  async ({ basePage }) => {}.
 * Remplace les `let` globaux + `Before` + `this` de l'ancienne version
 * (non sûrs en exécution parallèle).
 */
const test = base.extend({
    basePage: async ({ page }, use) => use(new BasePage(page)),
    loginPage: async ({ page }, use) => use(new LoginPage(page)),
    consultationDetailContratPage: async ({ page }, use) =>
        use(new ConsultationDetailContratPage(page)),

    // Données partagées entre les steps d'un même scénario
    // (remplace this.formData).
    scenarioData: async ({}, use) => use({}),

    // Traçabilité Jira : chaque tag Gherkin @jira:CLE-123 devient une annotation
    // Playwright {type:'jira', description:'CLE-123'} (rapports HTML/JSON/JUnit).
    jiraAnnotations: [
        async ({ $tags }, use, testInfo) => {
            for (const tag of $tags) {
                const m = /^@jira:(.+)$/.exec(tag);
                if (m) testInfo.annotations.push({ type: 'jira', description: m[1] });
            }
            await use();
        },
        { auto: true },
    ],
});

const { Given, When, Then } = createBdd(test);

module.exports = { test, Given, When, Then };
