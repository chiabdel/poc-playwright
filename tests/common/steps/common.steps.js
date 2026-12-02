const { Given, When, Then } = require('../fixtures');

// ---------- Authentification (réutilisable par toutes les features) ----------

Given('je suis authentifié', async ({ loginPage }) => {
    await loginPage.login();
});

// ---------- Navigation / actions ----------

When('je clique sur le bouton {string}', async ({ basePage }, nom) => {
    await basePage.clickButton(nom);
});

When('je clique sur le menu {string}', async ({ basePage }, menu) => {
    await basePage.clickMenu(menu);
});

When('je clique sur le sous menu {string}', async ({ basePage }, sousMenu) => {
    await basePage.clickSousMenu(sousMenu);
});

When('je clique sur le lien {string}', async ({ basePage }, nom) => {
    await basePage.clickLink(nom);
});

When('je recherche {string}', async ({ basePage }, text) => {
    await basePage.search(text);
});

When('je renseigne les informations :', async ({ basePage, scenarioData }, dataTable) => {
    for (const row of dataTable.hashes()) {
        scenarioData[row.Champ] = row.Valeur;
    }
    await basePage.fillForm(scenarioData);
});

// ---------- Vérifications ----------

Then('je suis sur la page {string}', async ({ basePage }, titre) => {
    await basePage.verifyPageTitle(titre);
});

Then('le message de succès est affiché {string}', async ({ basePage, scenarioData }, message) => {
    // Remplace {Champ} par la valeur saisie (le libellé est entouré de guillemets)
    let final = message;
    for (const [champ, valeur] of Object.entries(scenarioData)) {
        const v = champ === 'Libellé' ? `"${valeur}"` : valeur;
        final = final.replace(`{${champ}}`, v);
    }
    await basePage.verifySuccessMessage(final);
});

Then("le fil d'ariane contient :", async ({ basePage }, dataTable) => {
    await basePage.verifyBreadcrumb(dataTable.raw().flat());
});

Then('les informations suivantes sont affichées :', async ({ basePage }, dataTable) => {
    await basePage.verifyInformations(dataTable.hashes());
});

Then('les boutons suivants sont affichés :', async ({ basePage }, dataTable) => {
    await basePage.verifyButtons(dataTable.raw().flat());
});

Then('le champ de recherche est affiché', async ({ basePage }) => {
    await basePage.verifySearchFieldDisplayed();
});

Then('les colonnes suivantes sont affichées :', async ({ basePage }, dataTable) => {
    await basePage.verifyTableHeaders(dataTable.raw().flat());
});

Then('la barre de pagination est affichée', async ({ basePage }) => {
    await basePage.verifyPaginationDisplayed();
});
